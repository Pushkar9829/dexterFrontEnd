import { useEffect, useState } from 'react'

/** The current time, refreshed every `ms` (countdowns: 1000; "2h left" texts: 30_000). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}
