import { useCallback, useState } from 'react'
import { Navigation } from './components/Navigation'
import { Journal } from './components/diary/Journal'
import Reports from './components/Reports'
import { sampleDays, sampleFoods, sampleSettings } from './demoData'
import { todayKey } from './lib/dates'
import type { DayDoc } from './types'

const tabs = ['Diary', 'Reports'] as const

export default function Demo() {
    const [tab, setTab] = useState<(typeof tabs)[number]>('Diary')
    const [days, setDays] = useState(() => sampleDays())
    const [date, setDate] = useState(todayKey)
    const [settings, setSettings] = useState(sampleSettings)
    const [foods, setFoods] = useState(sampleFoods)
    const [revision, setRevision] = useState(0)
    const day: DayDoc = days[date] ?? { training: false, entries: [], workouts: [] }
    const loadDays = useCallback(async () => days, [days])

    function reset() {
        setDays(sampleDays())
        setDate(todayKey())
        setSettings(sampleSettings)
        setFoods(sampleFoods)
        setRevision((value) => value + 1)
    }

    return (
        <div className="app-shell">
            <Navigation tabs={tabs} current={tab} onTab={setTab}>
                <a href="#diary" className="text-sm font-semibold text-mist hover:text-bone">
                    Exit demo
                </a>
            </Navigation>
            <div className="mb-2 flex items-center justify-between gap-3 rounded-xl bg-grind-soft px-4 py-1 text-xs text-bone">
                <span>
                    <b className="mr-2 text-grind">Demo</b> Sample data resets on reload.
                </span>
                <button type="button" onClick={reset} className="py-2 font-semibold underline underline-offset-4">
                    Reset
                </button>
            </div>
            {tab === 'Diary' ? (
                <Journal
                    key={date + revision}
                    date={date}
                    onDate={setDate}
                    day={day}
                    settings={settings}
                    saveDay={(next) => setDays((previous) => ({ ...previous, [date]: next }))}
                    saveSettings={setSettings}
                    foods={foods}
                    addFood={async (food) => {
                        const id = crypto.randomUUID()
                        setFoods((previous) => [...previous, { ...food, id }])
                    }}
                    updateFood={async (id, patch) =>
                        setFoods((previous) =>
                            previous.map((food) => (food.id === id ? { ...food, ...patch } : food)),
                        )
                    }
                    exercises={[
                        { id: 'bench-press', name: 'Bench press' },
                        { id: 'squat', name: 'Squat' },
                    ]}
                />
            ) : (
                <Reports key={revision} settings={settings} loadDays={loadDays} />
            )}
        </div>
    )
}
