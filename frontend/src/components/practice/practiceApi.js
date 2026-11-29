import { useCallback, useEffect, useState } from 'react'
import { api } from '../../services/api'

export function useResource(path) {
  const [value, setValue] = useState(null)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const refresh = useCallback(() => setVersion((current) => current + 1), [])
  useEffect(() => {
    const controller = new AbortController()
    api(path, { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return
      setError('')
      setValue(result)
    }).catch((err) => {
      if (!controller.signal.aborted) setError(err.message)
    })
    return () => controller.abort()
  }, [path, version])
  return { value, error, refresh, setValue }
}

export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(task) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

export const post = (path, body) => api(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })
export const put = (path, body) => api(path, { method: 'PUT', body: JSON.stringify(body) })

export function readable(value) {
  return value.replaceAll('-', ' ').replace(/^./, (letter) => letter.toUpperCase())
}

export function formatDate(value) {
  return value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : ''
}
