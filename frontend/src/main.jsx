// Connecting the all files here
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './workspace.css'
import './modules.css'
import App from './App.jsx'
import { PlatformProvider } from './services/PlatformProvider.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <PlatformProvider><App /></PlatformProvider>
  </StrictMode>,
)
