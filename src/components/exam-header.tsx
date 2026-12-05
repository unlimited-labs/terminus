import { Link } from "@tanstack/react-router"

import { copyWithToast } from "@/components/copy-with-toast"
import { PageTitle } from "@/components/page-title"
import { Button, buttonVariants } from "@/components/ui/button"
import { examCounts } from "@/domain/schedule"
import { enrolledWords, phaseStatus } from "@/messages.pl"
import type { ExamDetail } from "@/server/exam-state.server"

function ExamLink({ examId }: { examId: string }) {
  const path = `/z/${examId}`
  const copy = () => {
    const url = new URL(path, window.location.origin).href
    return copyWithToast(
      url,
      "Skopiowano link.",
      `Nie udało się skopiować. Link do skopiowania ręcznie: ${url}`,
    )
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
