import { useRouter } from "@tanstack/react-router"
import { toast } from "sonner"

import { ExamForm } from "@/components/exam-form"
import { examFormValues } from "@/components/exam-form-values"
import { useExamMutation } from "@/components/use-result-mutation"
import type { ExamDetail } from "@/server/exam-state.server"
import { updateExam } from "@/server/exams"

export function ExamSettingsForm({ exam }: { exam: ExamDetail }) {
  const router = useRouter()
  const update = useExamMutation(updateExam, exam.id, () => {
    toast.success("Zapisano zmiany.")
    void router.invalidate() // tytuł karty z loadera
  })
  return (
    <ExamForm
      defaultValues={examFormValues(exam)}
      submitLabel="Zapisz"
      emailLoginAvailable={exam.emailLoginAvailable}
      onSubmit={(values) => update.mutateAsync({ examId: exam.id, ...values })}
      resetOnOk
    />
  )
}
