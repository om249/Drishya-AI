import { useEffect, useState } from 'react'
import { api } from './api'

import { PlatformContext } from './platform.js'

export function PlatformProvider({ children }) {
  const [status, setStatus] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    let active = false
    async function check() {
      if (active) return
      active = true
      try { setStatus(await api('/platform/status', { signal: controller.signal })) }
      catch { /* Use the last policy during brief connection failures. */ }
      finally { active = false }
    }
    void check()
    const timer = setInterval(check, 60000)
    return () => { controller.abort(); clearInterval(timer) }
  }, [])
  return <PlatformContext.Provider value={status}>
    {status?.maintenance && <p className="platform-banner" role="status">{status.message} Active interviews and draft editing are available.</p>}
    {children}
  </PlatformContext.Provider>
}
