import { useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"

import { useExamChanges } from "@/components/use-exam-changes"
import { msUntilOpen } from "@/domain/schedule"
import { scheduleQuery, type Schedule } from "@/server/schedule"

/** Harmonogram na żywo: kanał zmian i pobranie w chwili otwarcia zapisów wg zegara serwera; każde pobranie (nowe `now`) ustawia licznik od nowa. */
export function useLiveSchedule(examId: string, { opensAt, now }: Schedule) {
  const queryClient = useQueryClient()
  useExamChanges(examId)
  useEffect(() => {
    const { queryKey } = scheduleQuery(examId)
    const ms = msUntilOpen(opensAt, now)
    if (ms === null) return
    const timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey }), ms)
    return () => clearTimeout(timer)
  }, [queryClient, examId, opensAt, now])
}
