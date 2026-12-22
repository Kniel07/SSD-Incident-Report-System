import { useCallback, useEffect, useRef, useState } from 'react'
import { api, errorText } from './api'

/** Loads a GET endpoint, keeps showing the last good answer while reloading, and can poll. */
export function useApi<T>(path: string | null, pollMs = 0) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(0)

  const reload = useCallback(async () => {
    if (!path) return
    const turn = ++latest.current
    try {
      const result = await api.get<T>(path)
      if (turn === latest.current) {
        setData(result)
        setError(null)
      }
    } catch (e) {
      if (turn === latest.current) setError(errorText(e))
    }
  }, [path])

  useEffect(() => {
    reload()
    if (!pollMs) return () => void latest.current++
    const timer = setInterval(() => document.visibilityState === 'visible' && reload(), pollMs)
    return () => {
      latest.current++
      clearInterval(timer)
    }
  }, [reload, pollMs])

  return { data, error, reload, setData }
}
