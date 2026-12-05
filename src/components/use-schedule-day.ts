import { useState } from "react"

import { isFreeTeamSlot } from "@/domain/schedule"
import { warsawDay } from "@/domain/time"
import type { Schedule } from "@/server/schedule"

/** Filtr listy i wybrany dzień planszy; bez wyboru dzień pierwszego z `mySlotIds` (przy `pulse`) albo pierwszy z wolnym slotem. */
export function useScheduleDay(schedule: Schedule, mySlotIds: string[], pulse: boolean) {
  const [rosterId, setRosterId] = useState<string | null>(null)
  const [chosenDay, setChosenDay] = useState(() => {
    const shown = pulse ? schedule.slots.find((s) => s.id === mySlotIds[0]) : undefined
    return shown ? warsawDay(shown.startsAt) : null
  })
  const visible = schedule.slots.filter((s) => rosterId === null || s.rosterId === rosterId)
  const days = [...Map.groupBy(visible, (s) => warsawDay(s.startsAt))]
  const firstFree = Math.max(
    0,
    days.findIndex(([, slots]) => slots.some((s) => isFreeTeamSlot(s, schedule.now))),
  )
  const [dayKey, day = []] = days.find(([d]) => d === chosenDay) ?? days[firstFree] ?? []
  return { rosterId, setRosterId, days, dayKey, day, setChosenDay }
}
