import { useEffect, useRef, useState } from 'react'
import { ChevronRight, Menu, PanelLeftClose, PanelLeftOpen, Search, UserRound } from 'lucide-react'
import ThemeControl from '../common/ThemeControl'

export default function WorkspaceHeader({ activeLabel, navigation, theme, setTheme, onNavigate, onLogout, openSidebar, collapsed, toggleSidebar }) {
  const search = useRef(null)
  const profile = useRef(null)
  const [query, setQuery] = useState('')
  const pages = navigation.flatMap((group) => group.items)
  const results = pages.filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase()))

  function openSearch() {
    if (!search.current.open) search.current.showModal()
  }

  function choose(page) {
    search.current.close()
    onNavigate(page)
  }

  useEffect(() => {
    function handleShortcut(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
        event.preventDefault()
        openSearch()
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  return <header className="workspace-header">
    <div className="header-context">
      <button type="button" className="icon-btn mobile-menu-button" onClick={openSidebar} aria-label="Open navigation" title="Open navigation"><Menu size={21} /></button>
      <button type="button" className="icon-btn desktop-collapse" onClick={toggleSidebar} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>{collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}</button>
      <nav className="workspace-breadcrumb" aria-label="Breadcrumb">
        <button type="button" onClick={() => onNavigate('dashboard')}>Workspace</button><ChevronRight size={13} aria-hidden="true" /><span aria-current="page">{activeLabel}</span>
      </nav>
    </div>
    <div className="workspace-header-actions">
      <button type="button" className="search-trigger" aria-label="Search workspace" onClick={openSearch}><Search size={17} aria-hidden="true" /><span>Search pages</span><kbd>Ctrl K</kbd></button>
      <ThemeControl theme={theme} setTheme={setTheme} />
      <details className="profile-menu" ref={profile} onKeyDown={(event) => { if (event.key === 'Escape') { profile.current.open = false; profile.current.querySelector('summary').focus() } }}>
        <summary className="icon-btn profile-trigger" aria-label="Account menu" title="Account menu"><UserRound size={18} aria-hidden="true" /></summary>
        <div className="profile-dropdown">
          <button type="button" onClick={() => { profile.current.open = false; onNavigate('settings') }}>Account settings</button>
          <button type="button" onClick={() => { profile.current.open = false; onLogout() }}>Sign out</button>
        </div>
      </details>
    </div>
    <dialog className="search-dialog" aria-labelledby="workspace-search-title" ref={search}
      onClose={() => setQuery('')} onClick={(event) => { if (event.target === event.currentTarget) search.current.close() }}>
      <div className="search-dialog-body">
        <h2 id="workspace-search-title">Search workspace</h2>
        <label className="sr-only" htmlFor="workspace-search">Page name</label>
        <input id="workspace-search" className="field-input" type="search" placeholder="Search pages" value={query} autoFocus onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter' && results.length) choose(results[0].id) }} />
        <ul className="search-results">
          {results.map(({ id, label, icon: Icon }) => <li key={id}><button type="button" className="sidebar-link" onClick={() => choose(id)}><Icon size={16} aria-hidden="true" />{label}</button></li>)}
        </ul>
        {!results.length && <p className="muted" role="status">No pages match that search.</p>}
        <button type="button" className="ghost-btn" onClick={() => search.current.close()}>Close search</button>
      </div>
    </dialog>
  </header>
}
