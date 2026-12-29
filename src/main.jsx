import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

import { clearPrivateData, watchAccountChanges } from './utils/privateData'

watchAccountChanges()
window.addEventListener('rentox-session-ended', () => {
  clearPrivateData()
  window.location.replace('/profile')
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
