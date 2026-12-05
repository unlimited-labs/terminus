import { hasManyRosters } from "@/components/roster-choice"
import type { ExamDetail } from "@/server/exam-state.server"

export function CapacitySummary({ exam }: { exam: ExamDetail }) {
  const many = hasManyRosters(exam.rosters)
  return (
    <ul className="grid gap-1 text-sm">
      {exam.rosters.map((roster) => {
        const people = exam.people.filter((p) => p.rosterId === roster.id).length
        const places = exam.slots.filter((s) => s.rosterId === roster.id).length * exam.maxTeamSize
        return (
          <li key={roster.id} className={places < people ? "text-destructive" : undefined}>
            {many ? `${roster.name}: ` : ""}
            <span className="tabular-nums">
              {exam.enrollmentsPerStudent > 1 ? "zapisy do obsadzenia" : "indeksy"}: {people},
              miejsca w slotach: {places}
            </span>
            {places < people && " — za mało miejsc!"}
          </li>
        )
      })}
    </ul>
  )
}
