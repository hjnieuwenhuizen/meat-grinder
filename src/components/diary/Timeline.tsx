import { useState, type DragEvent } from 'react'
import type { Entry, Workout, MealId } from '../../types'
import { totalsOf, type dayActions } from '../../lib/diary'
import { mealGroups } from '../../lib/meals'
import { fmtAmount } from '../../lib/units'
import { workoutTitle, workoutDetails, setsByExercise, workingSets, setsVolume } from '../../lib/workouts'
import { Trash, Plus, Pulse } from '../ui'

type Drag = { id: string; kind: 'entry' | 'workout' }
interface Props {
    actions: ReturnType<typeof dayActions>
    setEditing: (entry: Entry) => void
    setEditingWorkout: (workout: Workout | 'new') => void
    onAdd: () => void
}

export function Timeline({ actions, setEditing, setEditingWorkout, onAdd }: Props) {
    const { day, removeEntry, removeWorkout, updateEntry, updateWorkout } = actions
    const [drag, setDrag] = useState<Drag | null>(null)
    const [dragOver, setDragOver] = useState<MealId | null | undefined>()
    const groups = mealGroups(day, Boolean(drag))
    const workoutRow = (w: Workout) => {
        const details = workoutDetails(w)
        const count = workingSets(w)
        const volume = Math.round(setsVolume(w))
        return (
            <div
                key={w.id}
                draggable
                onDragStart={() => setDrag({ id: w.id, kind: 'workout' })}
                onDragEnd={() => {
                    setDrag(null)
                    setDragOver(undefined)
                }}
                className={`group mx-4 my-2 flex cursor-grab items-center justify-between rounded-xl border border-grind/30 bg-grind-soft/30 px-3 py-2.5 active:cursor-grabbing ${drag?.id === w.id ? 'opacity-40' : ''}`}
            >
                <button
                    onClick={() => setEditingWorkout(w)}
                    className="min-w-0 flex-1 break-words text-left"
                    title="Edit workout"
                >
                    <div className="font-medium text-grind">
                        <Pulse className="mr-1 inline size-4" /> {workoutTitle(w)}
                    </div>
                    {details && <div className="mt-0.5 text-xs text-mist">{details}</div>}
                    {w.sets?.length ? (
                        <div className="mt-1 text-xs">
                            <div className="mb-0.5 font-medium text-grind">
                                {count} working set{count === 1 ? '' : 's'}
                                {volume > 0 ? ` · ${volume.toLocaleString()} kg` : ''}
                            </div>
                            <div className="space-y-px">
                                {setsByExercise(w).map((g, gi) => (
                                    <div key={gi} className="flex items-baseline justify-between gap-3">
                                        <span className="truncate text-bone/90">
                                            {g.groupType ? (
                                                <span
                                                    className="mr-1 text-[9px] uppercase text-carbs"
                                                    title={g.groupType}
                                                >
                                                    ⟳
                                                </span>
                                            ) : null}
                                            {g.exercise}
                                        </span>
                                        <span className="min-w-0 text-right tabular-nums text-mist">
                                            {g.labels.join(', ')}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : null}
                </button>
                <button
                    aria-label={`Remove ${workoutTitle(w)}`}
                    onClick={() => removeWorkout(w.id)}
                    className="grid size-10 shrink-0 place-items-center text-mist transition hover:text-over"
                >
                    <Trash className="size-4" />
                </button>
            </div>
        )
    }
    const entryRow = (e: Entry) => (
        <div
            key={e.id}
            draggable
            onDragStart={() => setDrag({ id: e.id, kind: 'entry' })}
            onDragEnd={() => {
                setDrag(null)
                setDragOver(undefined)
            }}
            className={`group flex cursor-grab items-center justify-between px-4 py-3 active:cursor-grabbing ${drag?.id === e.id ? 'opacity-40' : ''}`}
        >
            <button
                onClick={() => setEditing(e)}
                className="min-w-0 flex-1 break-words text-left"
                title="Edit entry"
            >
                <div className={`font-medium ${e.alcohol ? 'text-over' : ''}`}>
                    {e.alcohol ? '🍺 ' : ''}
                    {e.name}{' '}
                    <span className={`text-sm ${e.alcohol ? 'text-over/60' : 'text-mist'}`}>{fmtAmount(e)}</span>
                </div>
                <div className="mt-0.5 text-xs text-mist">
                    P {Math.round(e.protein)} · C {Math.round(e.carbs)} · F {Math.round(e.fat)}
                </div>
            </button>
            <div className="flex items-center gap-3">
                <span className={`font-semibold tabular-nums ${e.alcohol ? 'text-over' : ''}`}>
                    {Math.round(e.kcal)} <span className="text-xs font-normal">kcal</span>
                </span>
                <button
                    aria-label={`Remove ${e.name}`}
                    onClick={() => removeEntry(e.id)}
                    className="grid size-10 shrink-0 place-items-center text-mist transition hover:text-over"
                >
                    <Trash className="size-4" />
                </button>
            </div>
        </div>
    )

    return (
        <section className="min-w-0 rounded-2xl border border-edge bg-panel">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-edge p-4 sm:p-5">
                <h2 className="text-xl font-bold tracking-tight">Journal</h2>
                <div className="hidden lg:block">
                    <LogActions onAdd={onAdd} onWorkout={() => setEditingWorkout('new')} />
                </div>
            </div>
            {groups.length === 0 && (
                <p className="px-5 py-12 text-center text-sm text-mist">
                    Add a meal or workout to start this day.
                </p>
            )}
            <div className="ml-5 border-l border-edge">
                {groups.map((g) => {
                    const total = totalsOf({ entries: g.entries })
                    return (
                        <div
                            key={g.id ?? 'unsorted'}
                            onDragOver={(ev: DragEvent) => {
                                if (drag) {
                                    ev.preventDefault()
                                    setDragOver(g.id)
                                }
                            }}
                            onDragLeave={() => setDragOver((d) => (d === g.id ? undefined : d))}
                            onDrop={() => {
                                if (drag) {
                                    if (drag.kind === 'workout') updateWorkout(drag.id, { meal: g.id })
                                    else updateEntry(drag.id, { meal: g.id })
                                }
                                setDrag(null)
                                setDragOver(undefined)
                            }}
                            className={`relative border-b border-edge py-2 last:border-none ${drag && dragOver === g.id ? 'bg-grind-soft' : ''}`}
                        >
                            <div className="absolute -left-[5px] top-6 size-[9px] rounded-full bg-grind ring-4 ring-panel" />
                            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-1 pt-3">
                                <h3 className="eyebrow text-grind">{g.label}</h3>
                                <span className="text-xs tabular-nums text-mist">
                                    {g.entries.length === 1
                                        ? null
                                        : g.entries.length
                                          ? `${Math.round(total.kcal)} kcal · P ${Math.round(total.protein)} · C ${Math.round(total.carbs)} · F ${Math.round(total.fat)}`
                                          : drag
                                            ? 'Drop here'
                                            : ''}
                                </span>
                            </div>
                            {g.workouts.filter((w) => w.when !== 'after').map(workoutRow)}
                            {g.entries.map(entryRow)}
                            {g.workouts.filter((w) => w.when === 'after').map(workoutRow)}
                        </div>
                    )
                })}
            </div>
        </section>
    )
}

export function LogActions({ onAdd, onWorkout }: { onAdd: () => void; onWorkout: () => void }) {
    return (
        <div className="flex gap-2">
            <button
                type="button"
                onClick={onWorkout}
                className="flex flex-1 justify-center lg:flex-none min-h-11 items-center gap-1.5 rounded-xl border border-edge px-3 text-sm font-semibold hover:border-grind"
            >
                <Pulse className="size-4 text-grind" />
                Workout
            </button>
            <button
                type="button"
                onClick={onAdd}
                className="flex flex-1 justify-center lg:flex-none min-h-11 items-center gap-1 rounded-xl bg-grind px-3 text-sm font-bold text-ink hover:brightness-110"
            >
                <Plus className="size-4" />
                Add food
            </button>
        </div>
    )
}
