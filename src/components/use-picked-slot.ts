import { useEffect, useState } from "react"
import { toast } from "sonner"

import { isFreeTeamSlot } from "@/domain/schedule"
import { formatSlotWhen, type SlotNumbering } from "@/domain/time"
import { PICKED_SLOT_TAKEN } from "@/messages.pl"
import type { Schedule } from "@/server/schedule"

export function usePickedSlot(schedule: Schedule, numbering: SlotNumbering) {
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [seenMode, setSeenMode] = useState(schedule.assignmentMode)
  if (schedule.assignmentMode !== seenMode) {
    setSeenMode(schedule.assignmentMode)
    setPickedId(null)
  }
  const slot = schedule.slots.find((s) => s.id === pickedId)
  const picked =
    slot && isFreeTeamSlot(slot, schedule.now)
      ? { id: slot.id, label: formatSlotWhen(slot.startsAt, numbering) }
      : null
  const taken = (slot?.team.length ?? 0) > 0
  useEffect(() => {
    if (taken) toast.info(PICKED_SLOT_TAKEN)
  }, [taken])
  return [picked, setPickedId] as const
}
