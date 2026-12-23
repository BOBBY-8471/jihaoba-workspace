import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter, useMatch } from 'react-router-dom'
import './style.css'

// Choose the entry before importing the business store or starting its scheduler.
const Workspace = lazy(() => import('./main.tsx'))
const Developer = lazy(() => import('./dev/Developer.tsx'))
const Router = location.protocol === 'file:' ? HashRouter : BrowserRouter

function Entry() {
  const dev = useMatch('/dev/*')
  return (
    <Suspense
      fallback={
        <div className="splash">
          <div className="loadbar" />
        </div>
      }
    >
      {dev ? <Developer /> : <Workspace />}
    </Suspense>
  )
}

createRoot(document.getElementById('root')!).render(
  <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <Entry />
  </Router>,
)
