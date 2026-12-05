import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { useState } from "react"

import { OpenSchedule } from "@/components/open-schedule"
import { StudentGate } from "@/components/student-gate"
import { STUDENT_LOGIN } from "@/messages.pl"
import { scheduleQuery } from "@/server/schedule"

import { loadSchedule, scheduleHead } from "./-load-schedule"

export const Route = createFileRoute("/z/$examId/")({
  loader: loadSchedule,
  head: scheduleHead,
  component: SchedulePage,
})

function SchedulePage() {
  const { examId } = Route.useParams()
  const { data: view } = useSuspenseQuery(scheduleQuery(examId))
  // Sesja wygasła, gdy strona była już otwarta, a serwer znów żąda logowania — chyba że student
  // sam się wylogował. Ponowne logowanie idzie przez /enter, więc flaga żyje do opuszczenia strony.
  const [hadAccess, setHadAccess] = useState(false)
  const [loggedOut, setLoggedOut] = useState(false)
  if (view?.gate === "open" && !hadAccess) setHadAccess(true)
  if (!view) {
    return (
      <p role="status" className="mx-auto max-w-3xl px-4 pt-6">
        Tego zaliczenia już nie ma — prowadzący je usunął.
      </p>
    )
  }
  if (view.gate !== "open") {
    return (
      <StudentGate
        examId={examId}
        name={view.name}
        unavailable={view.gate === "unavailable"}
        notice={hadAccess && !loggedOut ? STUDENT_LOGIN.sessionExpired : undefined}
      />
    )
  }
  return (
    <OpenSchedule
      examId={examId}
      schedule={view.schedule}
      studentIndex={view.studentIndex}
      onLoggedOut={() => setLoggedOut(true)}
    />
  )
}
