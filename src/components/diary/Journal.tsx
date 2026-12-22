import { useState } from 'react'
import type { DayDoc, Entry, Exercise, Food, Settings, Workout } from '../../types'
import type { FoodsApi } from '../../hooks/useData'
import { todayKey, addDays, fmtShort, fmtLong } from '../../lib/dates'
import { dayReport } from '../../lib/llm'
import { dayActions, goalFor, totalsOf } from '../../lib/diary'
import { applyFuel, calorieStatus } from '../../lib/coach'
import { CopyButton, ChevronLeft, ChevronRight } from '../ui'
import { AddFood } from './AddFood'
import { EditEntry } from './EditEntry'
import { BodyModal } from './BodyModal'
import { WorkoutModal } from './WorkoutModal'
import { DaySummary } from './DaySummary'
import { Coach } from './Coach'
import { Wellness } from './Wellness'
import { Timeline, LogActions } from './Timeline'

export interface JournalProps extends Pick<FoodsApi, 'foods' | 'addFood' | 'updateFood'> {
    date: string
    onDate: (date: string) => void
    day: DayDoc
    settings: Settings
    saveDay: (day: DayDoc) => void
    saveSettings: (next: Settings) => void
    exercises: Exercise[]
    onExercises?: (names: string[]) => void
    syncing?: boolean
}

export function Journal({
    date,
    onDate,
    day,
    settings,
    saveDay,
    saveSettings,
    exercises,
    onExercises,
    foods,
    addFood,
    updateFood,
    syncing,
}: JournalProps) {
    const actions = dayActions(day, saveDay, settings)
    const { addEntry, updateEntry, addWorkout, updateWorkout, setBody } = actions
    const [adding, setAdding] = useState(false)
    const [editing, setEditing] = useState<Entry | null>(null)
    const [editingWorkout, setEditingWorkout] = useState<Workout | 'new' | null>(null)
    const [bodyOpen, setBodyOpen] = useState(false)
    const bumpUsed = (food: Food) => {
        void updateFood(food.id, { used: (food.used ?? 0) + 1, lastUsed: Date.now() }).catch(() => {
            // A failed usage count must never retry the diary entry.
        })
    }
    const { goal, fuel } = applyFuel(goalFor(settings, day), day, settings.profile)
    const totals = totalsOf(day)
    const today = todayKey()

    return (
        <main>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center">
                    <button
                        type="button"
                        aria-label="Previous day"
                        onClick={() => onDate(addDays(date, -1))}
                        className="grid size-11 place-items-center rounded-full text-mist hover:bg-panel"
                    >
                        <ChevronLeft className="size-5" />
                    </button>
                    <button
                        type="button"
                        title="Jump to today"
                        className="min-h-11 min-w-20 text-center font-bold"
                        onClick={() => onDate(today)}
                    >
                        {date === today ? 'Today' : fmtShort(date)}
                    </button>
                    <button
                        type="button"
                        aria-label="Next day"
                        onClick={() => onDate(addDays(date, 1))}
                        className="grid size-11 place-items-center rounded-full text-mist hover:bg-panel"
                    >
                        <ChevronRight className="size-5" />
                    </button>
                </div>
                <div className="flex items-center gap-2">
                    {syncing && (
                        <span role="status" className="text-xs text-mist">
                            Syncing…
                        </span>
                    )}
                    <CopyButton text={() => dayReport(date, day, settings)} />
                </div>
            </div>
            <div className="grid gap-5 lg:grid-cols-[2fr_3fr] lg:items-start lg:gap-8">
                <div className="min-w-0 space-y-5">
                    <div className="flex items-center justify-between gap-2 px-1">
                        <time dateTime={date} className="eyebrow text-mist">
                            {fmtLong(date)}
                        </time>
                        {(day.goals ?? settings).trainingEnabled && (
                            <button
                                type="button"
                                aria-pressed={day.training}
                                onClick={() => actions.setTraining(!day.training)}
                                className="rounded-full border border-edge px-3 py-2 text-xs font-semibold text-mist aria-pressed:border-grind/30 aria-pressed:bg-grind-soft aria-pressed:text-grind"
                            >
                                {day.training ? 'Training day' : 'Rest day'}
                            </button>
                        )}
                    </div>
                    <DaySummary
                        day={day}
                        totals={totals}
                        goal={goal}
                        fuel={fuel}
                        profile={settings.profile}
                        complete={date < today}
                    />
                    <div className="lg:hidden">
                        <LogActions onAdd={() => setAdding(true)} onWorkout={() => setEditingWorkout('new')} />
                    </div>
                    <Coach
                        day={day}
                        totals={totals}
                        goal={goal}
                        foods={foods}
                        onAdd={(entry, food) => {
                            addEntry(entry)
                            bumpUsed(food)
                        }}
                    />
                    <Wellness day={day} onSleep={actions.setSleep} onWeighIn={() => setBodyOpen(true)} />
                </div>
                <Timeline
                    actions={actions}
                    setEditing={setEditing}
                    setEditingWorkout={setEditingWorkout}
                    onAdd={() => setAdding(true)}
                />
            </div>
            {adding && (
                <AddFood
                    foods={foods}
                    addFood={addFood}
                    bumpUsed={bumpUsed}
                    preview={{
                        totals,
                        goal,
                        calorieStatus: (kcal) => calorieStatus(goal.kcal, kcal, day, settings.profile),
                    }}
                    onAdd={addEntry}
                    onClose={() => setAdding(false)}
                />
            )}

            {editingWorkout && (
                <WorkoutModal
                    exercises={exercises}
                    initial={editingWorkout === 'new' ? null : editingWorkout}
                    onSave={(w) => {
                        if (w.sets?.length) onExercises?.(w.sets.map((set) => set.exercise))
                        if (editingWorkout === 'new') {
                            addWorkout(w)
                        } else {
                            updateWorkout(editingWorkout.id, w)
                        }
                    }}
                    onClose={() => setEditingWorkout(null)}
                />
            )}

            {bodyOpen && (
                <BodyModal
                    initial={day.body}
                    onSave={(body) => {
                        setBody(body)

                        if (
                            body &&
                            settings.profile &&
                            Math.abs(settings.profile.weightKg - body.weightKg) > 0.05
                        ) {
                            saveSettings({
                                ...settings,
                                profile: { ...settings.profile, weightKg: body.weightKg },
                            })
                        }
                    }}
                    onClose={() => setBodyOpen(false)}
                />
            )}

            {editing && (
                <EditEntry
                    entry={editing}
                    onSave={(next) => updateEntry(editing.id, next)}
                    onClose={() => setEditing(null)}
                />
            )}
        </main>
    )
}
