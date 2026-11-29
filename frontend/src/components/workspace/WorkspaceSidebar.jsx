import { useEffect, useRef } from 'react'
import { LogOut, Settings, X } from 'lucide-react'
import { Brand } from '../common/Brand'

function SidebarContents({ navigation, page, navigate, logout, close }) {
  const activePage = page === 'interview' || page === 'results' ? 'setup' : page
  return <>
    <div className="sidebar-brand-row">
      <Brand onClick={() => navigate('dashboard')} />
      {close && <button type="button" className="icon-btn" onClick={close} aria-label="Close navigation"><X size={20} /></button>}
    </div>
    <nav className="sidebar-navigation" aria-label="Workspace">
      {navigation.map((group) => <section className="sidebar-group" key={group.label} aria-label={group.label}>
        <p className="sidebar-group-label">{group.label}</p>
        {group.items.map(({ id, label, icon: Icon }) => <button type="button"
          className="sidebar-link" aria-current={activePage === id ? 'page' : undefined}
          key={id} onClick={() => navigate(id)} title={label}>
          <Icon size={18} strokeWidth={1.8} aria-hidden="true" /><span>{label}</span>
        </button>)}
      </section>)}
    </nav>
    <div className="sidebar-bottom">
      <button type="button" className="sidebar-link" aria-current={page === 'settings' ? 'page' : undefined} title="Account settings" onClick={() => navigate('settings')}><Settings size={18} aria-hidden="true" /><span>Settings</span></button>
      <button type="button" className="sidebar-link" title="Sign out" onClick={logout}><LogOut size={18} aria-hidden="true" /><span>Sign out</span></button>
    </div>
  </>
}

function Drawer({ close, ...props }) {
  const dialog = useRef(null)
  useEffect(() => {
    const current = dialog.current
    current.showModal()
    const desktop = window.matchMedia('(min-width: 901px)')
    desktop.addEventListener('change', close)
    return () => {
      desktop.removeEventListener('change', close)
      current.close()
    }
  }, [close])

  return <dialog ref={dialog} className="sidebar-drawer" aria-label="Workspace navigation"
    onCancel={(event) => { event.preventDefault(); close() }}
    onClick={(event) => { if (event.target === event.currentTarget) close() }}>
    <div className="sidebar-drawer-body"><SidebarContents {...props} close={close} /></div>
  </dialog>
}

export default function WorkspaceSidebar({ sidebarOpen, close, ...props }) {
  return <>
    <aside className="workspace-sidebar"><SidebarContents {...props} /></aside>
    {sidebarOpen && <Drawer {...props} close={close} />}
  </>
}
