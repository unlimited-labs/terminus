import { useState, useTransition } from "react"

/** Kod jednorazowy: `check` zwraca błąd albo `null`; błąd czyści pole, drugie sprawdzenie w trakcie jest pomijane. */
export function useCodeVerify(
  check: (code: string) => Promise<string | null>,
  onOk: () => unknown,
) {
  const [code, setCode] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, startVerify] = useTransition()
  const verify = (value: string) => {
    if (busy || !value) return
    startVerify(async () => {
      const failure = await check(value)
      setError(failure)
      if (failure) setCode("")
      else await onOk()
    })
  }
  return { code, setCode, error, setError, busy, verify }
}
