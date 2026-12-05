import { toast } from "sonner"

export const copyWithToast = (text: string, ok: string, fail: string) =>
  navigator.clipboard.writeText(text).then(
    () => toast.success(ok),
    () => toast.error(fail),
  )
