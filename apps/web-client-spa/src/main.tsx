import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app.tsx'
import { createQueryClient } from './query-client.ts'
import { createAppRouter } from './router.ts'
import './styles.css'

const root = document.getElementById('root')
if (root === null) {
  throw new Error('index.html has no element with the ID `root`.')
}

const queryClient = createQueryClient()
const router = createAppRouter({
  queryClient,
  leavePage: (url) => {
    window.location.assign(url)
  },
})

createRoot(root).render(
  <StrictMode>
    <App queryClient={queryClient} router={router} />
  </StrictMode>,
)
