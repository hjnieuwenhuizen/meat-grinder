import { useCallback, useEffect, useMemo, useState } from 'react'
import { onAuthStateChanged, type User } from 'firebase/auth'
import { auth, logOut, signIn } from './lib/firebase'
import { fetchDays, useSettings, useFoods } from './hooks/useData'
import { useFamily, useScoreBackfill } from './hooks/useFamily'
import { kickSync } from './hooks/useSync'
import type { Settings } from './types'
import { Navigation } from './components/Navigation'
import SignIn from './components/SignIn'
import Today from './components/Today'
import Reports from './components/Reports'
import Foods from './components/Foods'
import Goals from './components/Goals'
import Compete from './components/Compete'
import GoalWizard from './components/GoalWizard'

const TABS = ['Diary', 'Compete', 'Reports', 'Library', 'Settings'] as const
type Tab = (typeof TABS)[number]

const tabFromHash = (): Tab =>
    TABS.find((t) => t.toLowerCase() === location.hash.replace('#', '').toLowerCase()) ?? 'Diary'

export default function App() {
    const [user, setUser] = useState<User | null | undefined>(undefined)
    const [tab, setTabState] = useState<Tab>(tabFromHash)

    useEffect(() => onAuthStateChanged(auth, setUser), [])

    useEffect(() => {
        const onHash = () => setTabState(tabFromHash())
        window.addEventListener('hashchange', onHash)
        return () => window.removeEventListener('hashchange', onHash)
    }, [])

    const setTab = (t: Tab) => {
        location.hash = t.toLowerCase()
    }

    if (user === undefined)
        return (
            <div role="status" className="p-10 text-center text-mist">
                Loading…
            </div>
        )
    if (!user) return <SignIn onSignIn={signIn} />

    return <Shell key={user.uid} user={user} tab={tab} setTab={setTab} />
}

function Shell({ user, tab, setTab }: { user: User; tab: Tab; setTab: (t: Tab) => void }) {
    const { settings, save, isNew, failed } = useSettings(user.uid)
    const [wizardDismissed, setWizardDismissed] = useState(false)
    const loadDays = useCallback((start: string, end: string) => fetchDays(user.uid, start, end), [user.uid])
    const [error, setError] = useState<string | null>(null)
    const saveSettings = (next: Settings): void => {
        void save(next).catch(() => setError('Could not save settings. Please try again.'))
    }
    const foodsApi = useFoods(user.uid)
    const fam = useFamily(user.uid)
    const publish = useMemo(() => ({ code: fam.code ?? null, global: fam.global }), [fam.code, fam.global])
    useScoreBackfill(user.uid, settings, publish)

    // The server throttles Garmin syncs when the app returns to the foreground.
    useEffect(() => {
        kickSync(user.uid)
        const onVis = () => {
            if (document.visibilityState === 'visible') kickSync(user.uid)
        }
        document.addEventListener('visibilitychange', onVis)
        return () => document.removeEventListener('visibilitychange', onVis)
    }, [user.uid])

    if (failed)
        return (
            <div role="alert" className="p-10 text-center">
                Could not load your settings.{' '}
                <button type="button" className="text-grind" onClick={() => location.reload()}>
                    Reload
                </button>
            </div>
        )
    if (!settings) {
        return <div className="flex min-h-dvh items-center justify-center text-mist">Loading…</div>
    }

    return (
        <div className="app-shell">
            <Navigation tabs={TABS} current={tab} onTab={setTab}>
                <button
                    type="button"
                    onClick={() => void logOut().catch(() => setError('Could not sign out. Try again.'))}
                    title={user.email ?? undefined}
                    className="py-2 text-sm text-mist hover:text-bone"
                >
                    Sign out
                </button>
            </Navigation>
            {error && (
                <div role="alert" className="flex justify-between gap-3 py-3 text-over">
                    {error}
                    <button type="button" onClick={() => setError(null)}>
                        Dismiss
                    </button>
                </div>
            )}
            {isNew && !wizardDismissed && (
                <GoalWizard onSave={saveSettings} onClose={() => setWizardDismissed(true)} />
            )}

            {tab === 'Diary' && (
                <Today
                    uid={user.uid}
                    settings={settings}
                    foods={foodsApi.foods}
                    addFood={(food) =>
                        foodsApi.addFood(food).catch(() => setError('Could not save this food to the library.'))
                    }
                    updateFood={foodsApi.updateFood}
                    publish={publish}
                    saveSettings={saveSettings}
                />
            )}
            {tab === 'Compete' && <Compete user={user} fam={fam} />}
            {tab === 'Reports' && <Reports loadDays={loadDays} settings={settings} />}
            {tab === 'Library' && <Foods uid={user.uid} settings={settings} {...foodsApi} />}
            {tab === 'Settings' && <Goals uid={user.uid} settings={settings} save={saveSettings} />}
        </div>
    )
}
