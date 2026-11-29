import { useEffect, useState } from 'react'

export default function useTheme() {
  const [theme, setTheme] = useState(() => {
    const stored = localStorage.getItem('drishya_theme')
    return ['light', 'dark', 'system'].includes(stored) ? stored : 'system'
  })

  useEffect(() => {
    const preference = window.matchMedia('(prefers-color-scheme: dark)')
    function apply() {
      document.documentElement.dataset.theme = theme === 'system'
        ? (preference.matches ? 'dark' : 'light')
        : theme
    }
    apply()
    localStorage.setItem('drishya_theme', theme)
    if (theme === 'system') preference.addEventListener('change', apply)
    return () => preference.removeEventListener('change', apply)
  }, [theme])

  return { theme, setTheme }
}
