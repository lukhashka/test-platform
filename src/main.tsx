import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './styles/theme.css'
import { App } from './App'
import { AuthProvider } from './lib/auth'
import { BASENAME, redirectLegacyHash } from './lib/routes'
import { ErrorBoundary } from './app/ErrorBoundary'
import { UpdatePrompt } from './app/UpdatePrompt'

// Old bookmarks from the HashRouter days (…/test-platform/#/practice/hp-level-2)
// become clean paths before the router reads the URL. Auth e-mail hashes are
// left alone: src/lib/supabase.ts consumed them while the imports above loaded.
redirectLegacyHash()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter basename={BASENAME || '/'}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
      <UpdatePrompt />
    </ErrorBoundary>
  </StrictMode>,
)
