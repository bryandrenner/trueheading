import { QueryClient } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app.tsx'
import { createAppRouter } from './router.ts'
import './styles.css'

const root = document.getElementById('root')
if (root === null) {
  throw new Error('index.html has no element with the ID `root`.')
}

createRoot(root).render(
  <StrictMode>
    <App queryClient={new QueryClient()} router={createAppRouter()} />
  </StrictMode>,
)
