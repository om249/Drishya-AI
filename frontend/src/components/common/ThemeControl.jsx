import { Monitor, Moon, Sun } from 'lucide-react'

const themes = [
  { id: 'light', name: 'Light', Icon: Sun },
  { id: 'dark', name: 'Dark', Icon: Moon },
  { id: 'system', name: 'System', Icon: Monitor },
]

export default function ThemeControl({ theme, setTheme }) {
  const { Icon, name } = themes.find((item) => item.id === theme) || themes[2]

  return <label className="theme-control" title={'Appearance: ' + name}>
    <Icon size={17} aria-hidden="true" />
    <select value={theme} onChange={(event) => setTheme(event.target.value)} aria-label="Appearance">
      {themes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
  </label>
}
