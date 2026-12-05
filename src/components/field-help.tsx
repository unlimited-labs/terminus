import { CircleHelp } from "lucide-react"

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

/** [?] obok etykiety; popover, nie tooltip, bo tooltip nie działa na dotyk. */
export function FieldHelp({ label, children }: { label: string; children: string }) {
  return (
    <Popover>
      <PopoverTrigger
        type="button"
        aria-label={`Pomoc: ${label}`}
        className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <CircleHelp className="size-4" />
      </PopoverTrigger>
      <PopoverContent className="leading-relaxed">{children}</PopoverContent>
    </Popover>
  )
}
