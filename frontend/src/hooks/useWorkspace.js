
import { useEffect, useState } from 'react'
import { api } from '../services/api'

function useWorkspace(signed, setSigned) {
  const [page, setPage] = useState('dashboard')
  const [session, updateSession] = useState(null)
  const [result, setResult] = useState(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)

  useEffect(() => {
    if (!signed) return
    const id = sessionStorage.getItem('drishya_active_interview')
    if (!id) return
    const controller = new AbortController()
    api('/interviews/' + id + '/state', { signal: controller.signal }).then((state) => {
      if (controller.signal.aborted) return
      const turn = state.turns.at(-1)
      if (state.interview.status === 'in_progress' && turn) {
        updateSession({ interview: state.interview, ...turn, turns: state.turns })
        setPage('interview')
      } else if (state.interview.status === 'completed') {
        setResult({ ...state.interview, turns: state.turns })
        setPage('results')
      } else {
        sessionStorage.removeItem('drishya_active_interview')
      }
    }).catch(() => {
      // The account-scoped list in interview setup remains available on retry.
    })
    return () => controller.abort()
  }, [signed])

  function setSession(value) {
    updateSession(value)
    if (value) sessionStorage.setItem('drishya_active_interview', value.interview.id)
    else sessionStorage.removeItem('drishya_active_interview')
  }

  function navigate(destination) {
    if (destination !== page && !window.dispatchEvent(new Event('drishya:before-navigate', { cancelable: true }))) return
    setPage(destination)
    setSidebarOpen(false)

    if (destination !== 'interview') {
      setSession(null)
    }

    if (destination !== 'results') {
      setResult(null)
    }
  }

  useEffect(() => {
    function expire() {
      localStorage.removeItem('drishya_token')
      sessionStorage.removeItem('drishya_active_interview')
      updateSession(null)
      setResult(null)
      setSidebarOpen(false)
      setPage('dashboard')
      setSigned(false)
    }
    window.addEventListener('drishya:session-expired', expire)
    return () => window.removeEventListener('drishya:session-expired', expire)
  }, [setSigned])

  async function logout() {
    if (!window.dispatchEvent(new Event('drishya:before-navigate', { cancelable: true }))) return
    try {
      await api('/auth/logout', { method: 'POST', signal: AbortSignal.timeout(3500) })
    } catch {
      // Local sign-out is still available during a network outage.
    }
    localStorage.removeItem('drishya_token')
    setSigned(false)
    setPage('dashboard')
    setSession(null)
    setResult(null)
    setSidebarOpen(false)
  }

  return {
    page,
    setPage,
    session,
    setSession,
    result,
    setResult,
    sidebarOpen,
    setSidebarOpen,
    navigate,
    logout,
  }
}

export default useWorkspace
