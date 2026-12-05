import { Link, useRouter } from "@tanstack/react-router"
import { toast } from "sonner"

import { DuplicateButton, ExportButton } from "@/components/exam-actions"
import { ExamForm } from "@/components/exam-form"
import { examFormValues } from "@/components/exam-form-values"
import { Button, buttonVariants } from "@/components/ui/button"
import { PageTitle } from "@/components/page-title"
import { SectionCard } from "@/components/section-card"
import { DeleteExamButton } from "@/components/delete-exam-button"
import { useLeaveExam } from "@/components/use-leave-exam"
import { useExamMutation } from "@/components/use-result-mutation"
import { examCounts } from "@/domain/schedule"
import { enrolledWords, phaseStatus } from "@/messages.pl"
import type { ExamDetail } from "@/server/exam-state.server"
import { deleteExam, examsQuery, updateExam } from "@/server/exams"

function ExamLink({ examId }: { examId: string }) {
  const path = `/z/${examId}`
  const copy = async () => {
    const url = new URL(path, window.location.origin).href
    try {
      await navigator.clipboard.writeText(url)
      toast.success("Skopiowano link.")
    } catch {
      toast.error(`Nie udało się skopiować. Link do skopiowania ręcznie: ${url}`)
    }
  }
  return (
    <Button data-tour="student-link" variant="secondary" onClick={copy} title={path}>
      Kopiuj link dla studentów
    </Button>
  )
}

export function ExamHeader({ exam }: { exam: ExamDetail }) {
  const { enrolled, freeSlots } = examCounts(exam, exam.now)
  return (
    <header className="flex flex-wrap items-start gap-4 rounded-2xl bg-primary p-6 text-primary-foreground">
      <div className="grid gap-1">
        <p className="text-sm opacity-80">{phaseStatus(exam.phase, exam.enrollmentOpensAt)}</p>
        <PageTitle>{exam.name}</PageTitle>
        <p className="opacity-90 tabular-nums">
          {exam.people.length
            ? `${enrolled} z ${exam.people.length} ${enrolledWords(exam.enrollmentsPerStudent).of}, wolnych slotów ${freeSlots}`
            : "Brak listy indeksów"}
        </p>
        {exam.description && (
          <p className="max-w-prose whitespace-pre-line text-sm opacity-80">{exam.description}</p>
        )}
      </div>
      <div className="ml-auto flex flex-wrap gap-2">
        <Link
          to="/zaliczenia/$examId/tablica"
          params={{ examId: exam.id }}
          data-tour="board"
          className={buttonVariants({ variant: "secondary" })}
        >
          Tablica zapisów
        </Link>
        <ExamLink examId={exam.id} />
      </div>
    </header>
  )
}

export function ExamActions({ exam }: { exam: ExamDetail }) {
  const leaveExam = useLeaveExam(exam.id)
  return (
    <div data-tour="exam-actions" className="flex flex-wrap gap-2">
      <ExportButton examId={exam.id} />
      <DuplicateButton examId={exam.id} />
      <DeleteExamButton
        exam={exam}
        deleteFn={deleteExam}
        invalidate={[examsQuery().queryKey]}
        onDeleted={leaveExam}
      />
    </div>
  )
}

export function ExamSettingsForm({ exam }: { exam: ExamDetail }) {
  const router = useRouter()
  const update = useExamMutation(updateExam, exam.id, () => {
    toast.success("Zapisano zmiany.")
    void router.invalidate() // tytuł karty z loadera
  })
  return (
    <SectionCard title="Ustawienia">
      <ExamForm
        defaultValues={examFormValues(exam)}
        submitLabel="Zapisz"
        emailLoginAvailable={exam.emailLoginAvailable}
        onSubmit={(values) => update.mutateAsync({ examId: exam.id, ...values })}
        resetOnOk
      />
    </SectionCard>
  )
}
