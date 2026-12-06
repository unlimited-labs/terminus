import { useSyncExternalStore } from "react"

const QUERY = "(max-width: 767.98px)"

const subscribe = (onChange: () => void) => {
  const list = window.matchMedia(QUERY)
  list.addEventListener("change", onChange)
  return () => list.removeEventListener("change", onChange)
}

/** Ekran węższy niż `md` (telefon); na serwerze i przy hydratacji `false`. */
export const useNarrowScreen = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  )
