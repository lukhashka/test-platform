import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './styles/theme.css'
import { App } from './App'
import { AuthProvider } from './lib/auth'
import { ErrorBoundary } from './app/ErrorBoundary'
import { UpdatePrompt } from './app/UpdatePrompt'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <HashRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </HashRouter>
      <UpdatePrompt />
    </ErrorBoundary>
  </StrictMode>,
)
