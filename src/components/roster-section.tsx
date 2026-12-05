import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"

import { ConfirmButton } from "@/components/confirm-button"
import { RosterImport } from "@/components/roster-import"
import { parseOrToast, schemaSubmit, useAppForm } from "@/components/form"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { SectionCard } from "@/components/section-card"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { currentRosterId, hasManyRosters, rosterNames } from "@/components/roster-choice"
import { useExamMutation, useResultMutation } from "@/components/use-result-mutation"
import { rosterPeople } from "@/domain/schedule"
import { addEntrySchema, entryEmail } from "@/schemas/roster"
import type { ExamDetail } from "@/server/exam-state.server"
import {
  addRosterEntry,
  deleteRoster,
  changeEntryEmail,
  deleteRosterEntry,
  entryEmailsQuery,
} from "@/server/rosters"

export function RosterSection({ exam }: { exam: ExamDetail }) {
  const multi = hasManyRosters(exam.rosters)
  const rosterName = rosterNames(exam.rosters)
  const removeEntry = useExamMutation(deleteRosterEntry, exam.id)
  const removeRoster = useExamMutation(deleteRoster, exam.id)
  const emails = useQuery(entryEmailsQuery(exam.id)).data
  const people = rosterPeople(exam.people)

  return (
    <SectionCard
      title={
        <>
          {multi ? "Listy indeksów" : "Lista indeksów"}{" "}
          <span className="font-normal text-muted-foreground tabular-nums">({people.length})</span>
        </>
      }
      contentClassName="grid gap-6"
    >
      <RosterImport exam={exam} />
      <AddEntryForm exam={exam} />
      {multi && (
        <ul className="flex flex-wrap gap-2">
          {exam.rosters.map((r) => (
            <li
              key={r.id}
              className="flex items-center gap-1 rounded-lg bg-muted px-2 py-1 text-sm"
            >
              {r.name}
              <ConfirmButton
                title={`Usunąć listę ${r.name}?`}
                description="Znikną jej osoby i sloty. Jeśli ktoś z tej listy ma zapis, lista zostanie — najpierw przenieś albo usuń zapisy."
                confirmLabel="Usuń listę"
                onConfirm={() => removeRoster.mutateAsync({ examId: exam.id, rosterId: r.id })}
              >
                Usuń listę
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
      {people.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Indeks</TableHead>
              <TableHead>Nazwisko i imię</TableHead>
              <TableHead>Adres e-mail</TableHead>
              {multi && <TableHead>Lista</TableHead>}
              <TableHead>Zapis</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {people.map((p) => (
              <TableRow key={p.studentNumber}>
                <TableCell className="tabular-nums">{p.studentNumber}</TableCell>
                <TableCell>
                  {p.lastName} {p.firstName}
                </TableCell>
                <TableCell>
                  {emails?.[p.studentNumber] !== undefined && (
                    <EmailCell
                      examId={exam.id}
                      studentNumber={p.studentNumber}
                      email={emails[p.studentNumber]!}
                    />
                  )}
                </TableCell>
                {multi && <TableCell>{rosterName.get(p.rosterId)}</TableCell>}
                <TableCell>
                  {p.enrolled > 0 && (
                    <Badge>
                      {exam.enrollmentsPerStudent > 1
                        ? `zapisy ${p.enrolled}/${exam.enrollmentsPerStudent}`
                        : "zapisany"}
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    variant="ghost"
                    size="xs"
                    disabled={p.enrolled > 0}
                    title={p.enrolled > 0 ? "Najpierw przenieś albo usuń zapis" : undefined}
                    onClick={() =>
                      removeEntry.mutate({ examId: exam.id, studentNumber: p.studentNumber })
                    }
                  >
                    Usuń
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </SectionCard>
  )
}

function AddEntryForm({ exam }: { exam: ExamDetail }) {
  const add = useExamMutation(addRosterEntry, exam.id, () =>
    toast.success("Dodano osobę do listy."),
  )
  const form = useAppForm({
    defaultValues: {
      examId: exam.id,
      rosterId: exam.rosters[0]?.id ?? "",
      studentNumber: "",
      firstName: "",
      lastName: "",
      email: "",
    },
    ...schemaSubmit(addEntrySchema, add.mutateAsync, {
      prepare: (v) => ({ ...v, rosterId: currentRosterId(exam.rosters, v.rosterId) }),
      resetOnOk: true,
    }),
  })
  return (
    <form.AppForm>
      <form.Form className="grid items-start gap-3 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
        <form.AppField name="studentNumber">{(f) => <f.TextField label="Indeks" />}</form.AppField>
        <form.AppField name="firstName">{(f) => <f.TextField label="Imię" />}</form.AppField>
        <form.AppField name="lastName">{(f) => <f.TextField label="Nazwisko" />}</form.AppField>
        <form.AppField name="email">
          {(f) => <f.TextField label="Adres e-mail (opcjonalnie)" type="email" />}
        </form.AppField>
        <form.AppField name="rosterId">
          {(f) => <f.RosterField rosters={exam.rosters} />}
        </form.AppField>
        <form.SubmitButton className="self-end justify-self-start">Dodaj osobę</form.SubmitButton>
      </form.Form>
    </form.AppForm>
  )
}

/** Adres zapisuje się po opuszczeniu pola; pusty wraca do domyślnego. */
function EmailCell({
  examId,
  studentNumber,
  email,
}: {
  examId: string
  studentNumber: string
  email: string
}) {
  // Zmienia tylko adresy: bez przeładowania całego zaliczenia.
  const change = useResultMutation(changeEntryEmail, [entryEmailsQuery(examId).queryKey])
  return (
    <Input
      key={email}
      type="email"
      aria-label={`Adres e-mail, indeks ${studentNumber}`}
      defaultValue={email}
      className="h-8 min-w-56"
      onBlur={(e) => {
        const next = parseOrToast(entryEmail, e.target.value)
        if (next === null) {
          e.target.value = email
          return
        }
        if (next !== email) change.mutate({ examId, studentNumber, email: next })
      }}
    />
  )
}
