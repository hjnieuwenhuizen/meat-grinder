import { StrictMode, Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import ErrorBoundary from './components/ErrorBoundary'

const Demo = lazy(() => import('./Demo'))
const App = lazy(() => import('./App'))
const SignIn = lazy(() => import('./components/SignIn'))

// Direct demo links work without a Firebase project or an auth session.
function Root() {
    const [demo, setDemo] = useState(location.hash === '#demo')
    useEffect(() => {
        const changed = () => setDemo(location.hash === '#demo')
        window.addEventListener('hashchange', changed)
        return () => window.removeEventListener('hashchange', changed)
    }, [])
    if (demo) return <Demo />
    return import.meta.env.VITE_FIREBASE_API_KEY ? <App /> : <SignIn />
}

registerSW({
    onRegisteredSW(_url, reg) {
        if (!reg) return
        setInterval(() => reg.update(), 30 * 60 * 1000)
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') reg.update()
        })
    },
})

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <ErrorBoundary>
            <Suspense
                fallback={
                    <div role="status" className="p-10 text-center text-mist">
                        Loading…
                    </div>
                }
            >
                <Root />
            </Suspense>
        </ErrorBoundary>
    </StrictMode>,
)
