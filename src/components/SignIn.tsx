import { useState } from 'react'
import { sampleDays, sampleSettings } from '../demoData'
import { todayKey } from '../lib/dates'
import { totalsOf } from '../lib/diary'
import { DaySummary } from './diary/DaySummary'
import { Brand } from './Navigation'
import { Pulse } from './ui'

export default function SignIn({ onSignIn }: { onSignIn?: () => Promise<unknown> }) {
    const [pending, setPending] = useState(false)
    const [failed, setFailed] = useState(false)
    const [day] = useState(() => {
        const date = todayKey()
        return sampleDays(date)[date]
    })
    const totals = totalsOf(day)

    async function connect() {
        if (!onSignIn) return
        setPending(true)
        setFailed(false)
        try {
            await onSignIn()
        } catch {
            setFailed(true)
        } finally {
            setPending(false)
        }
    }

    return (
        <main className="mx-auto grid min-h-dvh max-w-5xl content-center items-center gap-10 px-6 py-[max(3rem,env(safe-area-inset-top))] md:grid-cols-2 md:gap-16">
            <div>
                <Brand />
                <h1 className="display-number my-7 uppercase">
                    Fuel your
                    <br />
                    <span className="text-grind">training.</span>
                </h1>
                <p className="max-w-sm text-lg text-mist">
                    Log meals and workouts together. See where your protein stands and what fits your day.
                </p>
                <div className="mt-8 flex max-w-sm flex-col gap-3">
                    {onSignIn && (
                        <button
                            className="rounded-xl bg-grind py-3.5 font-bold text-ink hover:brightness-110 disabled:opacity-60"
                            onClick={connect}
                            disabled={pending}
                            type="button"
                        >
                            {pending ? 'Signing in…' : 'Continue with Google'}
                        </button>
                    )}
                    <a
                        className="rounded-xl border border-edge bg-panel py-3.5 text-center font-semibold hover:border-grind"
                        href="#demo"
                    >
                        Try the demo <span className="text-grind">↗</span>
                    </a>
                    {failed && (
                        <p role="alert" className="text-sm text-over">
                            Google sign-in didn’t finish. Check pop-up permissions and try again.
                        </p>
                    )}
                </div>
            </div>
            <div className="overflow-hidden rounded-3xl border border-edge bg-panel p-5 shadow-2xl sm:p-8">
                <div className="eyebrow mb-5 flex justify-between text-mist">
                    Sample journal <span className="text-grind">Training day</span>
                </div>
                <DaySummary day={day} goal={sampleSettings.training} totals={totals} fuel={0} complete={false} />
                <div className="my-6 flex items-center gap-3 border-t border-edge pt-5">
                    <Pulse className="size-5 text-grind" /> Morning run{' '}
                    <span className="ml-auto text-mist">5 km</span>
                </div>
                <div className="rounded-xl bg-grind px-5 py-4 text-ink">
                    <span className="eyebrow">Coach</span>
                    <p className="mt-1 text-2xl font-bold tracking-tight">
                        {sampleSettings.training.protein - totals.protein} g of protein left
                    </p>
                </div>
            </div>
        </main>
    )
}
