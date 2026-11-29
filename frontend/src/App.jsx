import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import Landing from './components/Landing'
import { LoadingState } from './components/common/Feedback'
import { navigation } from './data/navigation'
import WorkspaceSidebar from './components/workspace/WorkspaceSidebar'
import WorkspaceHeader from './components/workspace/WorkspaceHeader'
import WorkspaceContent from './components/workspace/WorkspaceContent'
import useTheme from './hooks/useTheme'
import useWorkspace from './hooks/useWorkspace'

const Auth = lazy(() => import('./components/auth/Auth'))
const pageLabels = { settings: 'Account settings', interview: 'Interview room', results: 'Interview results' }

export default function App() {
  const [signed, setSigned] = useState(() => Boolean(localStorage.getItem('drishya_token')))
  const [authView, setAuthView] = useState(null)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('drishya_sidebar') === 'collapsed')
  const { theme, setTheme } = useTheme()
  const {
    page, setPage, session, setSession, result, setResult, sidebarOpen, setSidebarOpen, navigate, logout,
  } = useWorkspace(signed, setSigned)
  const closeSidebar = useCallback(() => setSidebarOpen(false), [setSidebarOpen])
  const previousPage = useRef(null)

  useEffect(() => {
    const screen = signed ? page : authView
    if (previousPage.current !== screen) {
      window.scrollTo(0, 0)
      if (signed && previousPage.current !== null) document.getElementById('workspace-content')?.focus({ preventScroll: true })
      previousPage.current = screen
    }
  }, [signed, page, authView])

  if (!signed) {
    if (!authView) return <Landing theme={theme} setTheme={setTheme} onSignIn={() => setAuthView('login')} onRegister={() => setAuthView('register')} />
    return <Suspense fallback={<LoadingState />}><Auth key={authView} initialRegister={authView === 'register'} theme={theme} setTheme={setTheme}
      onHome={() => setAuthView(null)} done={() => { setSigned(true); setAuthView(null) }} /></Suspense>
  }

  const activeLabel = pageLabels[page] || navigation.flatMap((group) => group.items).find((item) => item.id === page)?.label
  function toggleSidebar() {
    setCollapsed(!collapsed)
    localStorage.setItem('drishya_sidebar', collapsed ? 'expanded' : 'collapsed')
  }

  return <div className="workspace-shell" data-collapsed={collapsed}>
    <a className="skip-link" href="#workspace-content">Skip to content</a>
    <WorkspaceSidebar navigation={navigation} page={page} sidebarOpen={sidebarOpen} navigate={navigate} logout={logout} close={closeSidebar} />
    <div className="workspace-main">
      <WorkspaceHeader activeLabel={activeLabel} navigation={navigation} theme={theme} setTheme={setTheme} onNavigate={navigate}
        onLogout={logout} openSidebar={() => setSidebarOpen(true)} collapsed={collapsed} toggleSidebar={toggleSidebar} />
      <WorkspaceContent page={page} navigate={navigate} session={session} setSession={setSession} result={result} setResult={setResult}
        setPage={setPage} theme={theme} setTheme={setTheme} logout={logout} />
    </div>
  </div>
}
