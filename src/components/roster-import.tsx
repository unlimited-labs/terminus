import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useRosterImport, type ImportInput, type PreviewOk } from "@/components/use-roster-import"
import { formatDayTime } from "@/domain/time"
import { errorMessage, GRADE, GRADING, INVALID_ROW } from "@/messages.pl"
import type { ExamDetail } from "@/server/exam-state.server"

export function RosterImport({ exam }: { exam: ExamDetail }) {
  const importer = useRosterImport(exam.id)
  const { input, result } = importer
  return (
    <div data-tour="roster-import" className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="roster-csv">
          Import listy z pliku CSV (eksport z USOS) — wybierz plik albo przeciągnij go na pole
        </Label>
        <Input
          id="roster-csv"
          type="file"
          accept=".csv,text/csv"
          className="h-20 border-2 border-dashed"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void importer.load(file)
            e.target.value = ""
          }}
        />
      </div>
      {result && !result.ok && <p className="text-sm text-destructive">{errorMessage(result)}</p>}
      {input && result?.ok && <ImportPreview importer={importer} input={input} result={result} />}
    </div>
  )
}

function ImportPreview({
  importer,
  input,
  result,
}: {
  importer: ReturnType<typeof useRosterImport>
  input: ImportInput
  result: PreviewOk
}) {
  return (
    <div className="grid gap-3 rounded-xl border p-4 text-sm">
      <div className="grid max-w-xs gap-1.5">
        <Label htmlFor="roster-name">Nazwa listy</Label>
        <Input
          id="roster-name"
          value={input.rosterName}
          onChange={(e) => importer.setInput({ ...input, rosterName: e.target.value })}
        />
      </div>
      <p>
        {result.rosterId ? "Ponowny import do istniejącej listy." : "Nowa lista."} Osoby w pliku:{" "}
        {result.people} (nowe {result.add.length}, zmienione nazwiska {result.update.length}, bez
        zmian {result.unchanged}). W pliku skreśleni lub z rezygnacją: {result.withdrawn}.
        {result.badEmails > 0 && ` Zastąpionych niepoprawnych adresów e-mail: ${result.badEmails}.`}
      </p>
      <PreviewList title="Błędne — nie zostaną zaimportowane">
        {[
          ...result.invalid.map(
            (r) => `wiersz ${r.line}: ${r.studentNumber || "(pusty)"} — ${INVALID_ROW[r.reason]}`,
          ),
          ...result.otherRoster.map(
            (r) => `wiersz ${r.line}: ${r.studentNumber} — ${INVALID_ROW.OTHER_ROSTER}`,
          ),
        ]}
      </PreviewList>
      <PreviewList title="Znikną z listy (skreśleni, bez zapisu)">
        {result.remove.filter((e) => !e.slotStartsAt).map(entryLine)}
      </PreviewList>
      <PreviewList title="Skreśleni z zapisem — znikną z listy, a ich zapis zostanie usunięty">
        {result.withdrawnEnrolled.map(
          (e) =>
            `${entryLine(e)} — slot ${formatDayTime(e.slotStartsAt)}${e.grade ? GRADING.previewGrade(GRADE[e.grade].name) : ""}`,
        )}
      </PreviewList>
      <PreviewList title="Na liście, ale nie ma ich w pliku — zostają">
        {result.notInFile.map(entryLine)}
      </PreviewList>
      <div className="flex gap-2">
        <Button disabled={importer.saveDisabled} onClick={importer.apply}>
          Zapisz listę
        </Button>
        <Button variant="outline" onClick={importer.cancel}>
          Anuluj
        </Button>
      </div>
    </div>
  )
}

function PreviewList({ title, children }: { title: string; children: string[] }) {
  if (children.length === 0) return null
  return (
    <div>
      <p className="font-semibold">
        {title} ({children.length})
      </p>
      <ul className="list-inside list-disc text-muted-foreground">
        {children.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  )
}

const entryLine = (e: { studentNumber: string; lastName: string; firstName: string }) =>
  `${e.studentNumber} ${e.lastName} ${e.firstName}`
