(() => {
  let preference
  try {
    preference = localStorage.getItem('drishya_theme')
  } catch {
    preference = 'system'
  }
  const systemTheme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  document.documentElement.dataset.theme = preference === 'light' || preference === 'dark' ? preference : systemTheme
})()
