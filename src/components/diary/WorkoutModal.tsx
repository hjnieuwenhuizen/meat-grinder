import { useState } from 'react'
import type { Exercise, Workout, WorkoutSet, WorkoutTypeId } from '../../types'
import { WORKOUT_TYPES, DISTANCE_TYPES, STRENGTH_TYPES, canonicalName, editedMetrics } from '../../lib/workouts'
import { defaultMealNow } from '../../lib/meals'
import { Field, Modal, Trash } from '../ui'
import { MealPicker } from './MealPicker'

type SetDraft = {
    id: string
    exercise: string
    weightKg: string
    reps: string
    warmup: boolean
    toFailure: boolean
    /** assisted sets edit assistance (help) instead of load */
    assisted: boolean
    perHand: boolean
    drop: boolean
}

function ExerciseInput({
    value,
    onChange,
    exercises,
    autoFocus,
}: {
    value: string
    onChange: (v: string) => void
    exercises: Exercise[]
    autoFocus?: boolean
}) {
    const [open, setOpen] = useState(false)
    const q = value.trim().toLowerCase()
    const matches = (q ? exercises.filter((e) => e.name.toLowerCase().includes(q)) : exercises).slice(0, 8)
    return (
        <div className="relative">
            <input
                value={value}
                onChange={(e) => {
                    onChange(e.target.value)
                    setOpen(true)
                }}
                onFocus={() => setOpen(true)}
                onBlur={() => setTimeout(() => setOpen(false), 150)}
                aria-label="Exercise name"
                placeholder="Bench press"
                autoFocus={autoFocus}
                className="w-full rounded-lg border border-edge bg-ink px-2.5 py-2 text-base text-bone outline-none focus:border-grind/60 sm:text-sm"
            />
            {open && matches.length > 0 && !(matches.length === 1 && matches[0].name === value) && (
                <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-44 overflow-y-auto rounded-lg border border-edge bg-raise shadow-xl">
                    {matches.map((e) => (
                        <button
                            key={e.id}
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => {
                                onChange(e.name)
                                setOpen(false)
                            }}
                            className="block w-full px-3 py-2 text-left text-sm text-bone hover:bg-grind-soft"
                        >
                            {e.name}
                            {e.used ? <span className="ml-1.5 text-[10px] text-mist">×{e.used}</span> : null}
                        </button>
                    ))}
                </div>
            )}
        </div>
    )
}

export function WorkoutModal({
    initial,
    exercises,
    onSave,
    onClose,
}: {
    initial: Workout | null
    exercises: Exercise[]
    onSave: (w: Workout) => void
    onClose: () => void
}) {
    const [w, setW] = useState({
        type: (initial?.type ?? 'push') as WorkoutTypeId,
        duration: initial?.duration ? String(initial.duration) : '',
        kcal: initial?.kcal ? String(initial.kcal) : '',
        distance: initial?.distance ? String(initial.distance) : '',
        when: (initial?.when ?? 'before') as 'before' | 'after',
        meal: initial ? (initial.meal ?? null) : defaultMealNow(),
    })
    const [sets, setSets] = useState<SetDraft[]>(
        (initial?.sets ?? []).map((s) => ({
            id: s.id,
            exercise: s.exercise,
            weightKg:
                s.loadType === 'assistance'
                    ? s.assistanceKg
                        ? String(s.assistanceKg)
                        : ''
                    : s.weightKg
                      ? String(s.weightKg)
                      : '',
            reps: s.reps ? String(s.reps) : '',
            warmup: Boolean(s.warmup) || s.setType === 'warmup',
            toFailure: Boolean(s.toFailure),
            assisted: s.loadType === 'assistance',
            perHand: Boolean(s.loadPerHand),
            drop: s.setType === 'drop',
        })),
    )
    const set = (k: 'duration' | 'kcal' | 'distance') => (e: React.ChangeEvent<HTMLInputElement>) =>
        setW({ ...w, [k]: e.target.value })

    const hasDistance = DISTANCE_TYPES.includes(w.type)
    const lifting = STRENGTH_TYPES.includes(w.type)

    const editSet = (id: string, k: 'exercise' | 'weightKg' | 'reps', v: string) =>
        setSets(sets.map((s) => (s.id === id ? { ...s, [k]: v } : s)))
    const toggleSet = (id: string, k: 'warmup' | 'toFailure') =>
        setSets(sets.map((s) => (s.id === id ? { ...s, [k]: !s[k] } : s)))
    const renameRun = (ids: string[], v: string) =>
        setSets(sets.map((s) => (ids.includes(s.id) ? { ...s, exercise: v } : s)))
    const removeRun = (ids: string[]) => setSets(sets.filter((s) => !ids.includes(s.id)))
    const newDraft = (from?: SetDraft): SetDraft => ({
        id: crypto.randomUUID(),
        exercise: from?.exercise ?? '',
        weightKg: from?.weightKg ?? '',
        reps: from?.reps ?? '',
        warmup: false,
        toFailure: false,
        assisted: from?.assisted ?? false,
        perHand: from?.perHand ?? false,
        drop: false,
    })
    // insert directly after the run so exercise blocks stay contiguous
    const addSetAfter = (afterId: string | null, from?: SetDraft) => {
        const draft = newDraft(from)
        if (!afterId) {
            setSets([...sets, draft])
            return draft.id
        }
        const i = sets.findIndex((s) => s.id === afterId)
        setSets([...sets.slice(0, i + 1), draft, ...sets.slice(i + 1)])
        return draft.id
    }
    const runs: { exercise: string; items: SetDraft[] }[] = []
    for (const d of sets) {
        const last = runs[runs.length - 1]
        if (last && last.exercise === d.exercise) last.items.push(d)
        else runs.push({ exercise: d.exercise, items: [d] })
    }

    const submit = () => {
        // Keep set metadata that this editor does not expose, including tempo and RIR.
        const origById = new Map((initial?.sets ?? []).map((x) => [x.id, x]))
        const cleanSets = sets
            .filter((s) => s.exercise.trim())
            .map((s): WorkoutSet => {
                const original = origById.get(s.id)
                const n = Number(s.weightKg) > 0 ? Number(s.weightKg) : null
                return {
                    ...original,
                    id: s.id,
                    exercise: canonicalName(s.exercise, exercises),
                    weightKg: s.assisted ? null : n,
                    assistanceKg: s.assisted ? n : (original?.assistanceKg ?? null),
                    reps: Math.round(Number(s.reps)) > 0 ? Math.round(Number(s.reps)) : null,
                    warmup: s.warmup || null,
                    setType: s.warmup
                        ? 'warmup'
                        : original?.setType === 'warmup'
                          ? 'working'
                          : (original?.setType ?? null),
                    toFailure: s.toFailure || null,
                }
            })
        const duration = Number(w.duration) || null
        const distance = hasDistance ? Number(w.distance) || null : null
        const changed =
            w.type !== initial?.type ||
            duration !== (initial?.duration ?? null) ||
            distance !== (initial?.distance ?? null)
        onSave({
            ...(initial ?? {}),
            id: initial?.id ?? crypto.randomUUID(),
            type: w.type,
            duration,
            kcal: Number(w.kcal) || null,
            distance,
            ...(changed ? editedMetrics(w.type, duration, distance) : {}),
            when: w.when,
            meal: w.meal,
            sets: lifting ? cleanSets : [],
            // Garmin uses this timestamp to pair the session with a watch activity.
            startedAt: initial?.startedAt ?? Date.now(),
        })
        onClose()
    }

    const WHEN: ['before' | 'after', string][] = [
        ['before', 'Before'],
        ['after', 'After'],
    ]

    return (
        <Modal title={initial ? 'Edit workout' : 'Log workout'} onClose={onClose} size="lg">
            <form
                onSubmit={(e) => {
                    e.preventDefault()
                    submit()
                }}
                className="space-y-3"
            >
                <div className="flex flex-wrap gap-1.5">
                    {WORKOUT_TYPES.map((t) => (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => setW({ ...w, type: t.id })}
                            className={`rounded-full border px-4 py-1.5 text-sm font-medium transition ${
                                w.type === t.id
                                    ? 'border-grind/60 bg-grind-soft text-grind'
                                    : 'border-edge bg-ink text-mist hover:text-bone'
                            }`}
                        >
                            {t.icon} {t.label}
                        </button>
                    ))}
                </div>
                {lifting && (
                    <div>
                        <div className="mb-1.5 flex items-center justify-between">
                            <span className="text-xs font-medium uppercase tracking-wider text-mist">Sets</span>
                            <span className="text-[10px] text-mist/70">
                                your watch's session merges onto this card when it syncs
                            </span>
                        </div>
                        <div className="space-y-2">
                            {runs.map((run, ri) => (
                                <div key={run.items[0].id} className="rounded-xl border border-edge bg-ink/40 p-2">
                                    <div className="mb-1.5 flex items-center gap-1.5">
                                        <div className="flex-1">
                                            <ExerciseInput
                                                value={run.exercise}
                                                onChange={(v) =>
                                                    renameRun(
                                                        run.items.map((x) => x.id),
                                                        v,
                                                    )
                                                }
                                                exercises={exercises}
                                                autoFocus={ri === runs.length - 1 && !run.exercise}
                                            />
                                        </div>
                                        {run.items.some((x) => x.perHand) && (
                                            <span
                                                className="rounded-md bg-raise px-1.5 py-0.5 text-[9px] font-semibold uppercase text-mist"
                                                title="Weight is per hand — volume counts both"
                                            >
                                                /hand
                                            </span>
                                        )}
                                        {run.items.some((x) => x.assisted) && (
                                            <span
                                                className="rounded-md bg-raise px-1.5 py-0.5 text-[9px] font-semibold uppercase text-mist"
                                                title="Assisted — the number is help in kg, never volume"
                                            >
                                                asst
                                            </span>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => removeRun(run.items.map((x) => x.id))}
                                            className="p-1 text-mist hover:text-over"
                                            title="Remove exercise"
                                        >
                                            <Trash className="size-3.5" />
                                        </button>
                                    </div>
                                    <div className="space-y-1">
                                        {run.items.map((s, si) => (
                                            <div
                                                key={s.id}
                                                className="grid grid-cols-[24px_1fr_1fr_auto_26px] items-center gap-1.5"
                                            >
                                                <span className="text-center text-[10px] tabular-nums text-mist/60">
                                                    {si + 1}
                                                </span>
                                                <input
                                                    aria-label={
                                                        s.assisted
                                                            ? 'Assistance in kilograms'
                                                            : 'Weight in kilograms'
                                                    }
                                                    value={s.weightKg}
                                                    onChange={(e) => editSet(s.id, 'weightKg', e.target.value)}
                                                    type="number"
                                                    inputMode="decimal"
                                                    step="0.5"
                                                    placeholder={s.assisted ? 'asst kg' : 'kg'}
                                                    className="w-full rounded-lg border border-edge bg-ink px-2 py-2 text-center text-base text-bone outline-none focus:border-grind/60 sm:text-sm"
                                                />
                                                <input
                                                    aria-label="Repetitions"
                                                    value={s.reps}
                                                    onChange={(e) => editSet(s.id, 'reps', e.target.value)}
                                                    type="number"
                                                    inputMode="numeric"
                                                    placeholder="reps"
                                                    className="w-full rounded-lg border border-edge bg-ink px-2 py-2 text-center text-base text-bone outline-none focus:border-grind/60 sm:text-sm"
                                                />
                                                <div className="flex gap-0.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleSet(s.id, 'warmup')}
                                                        title="Warm-up set — excluded from working volume"
                                                        className={`rounded-md border px-1.5 py-1 text-[10px] font-bold transition ${
                                                            s.warmup
                                                                ? 'border-carbs/60 bg-carbs/20 text-carbs'
                                                                : 'border-edge text-mist/60 hover:text-bone'
                                                        }`}
                                                    >
                                                        W
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleSet(s.id, 'toFailure')}
                                                        title="Taken to failure"
                                                        className={`rounded-md border px-1.5 py-1 text-[10px] font-bold transition ${
                                                            s.toFailure
                                                                ? 'border-over/60 bg-over/20 text-over'
                                                                : 'border-edge text-mist/60 hover:text-bone'
                                                        }`}
                                                    >
                                                        F
                                                    </button>
                                                    {s.drop && (
                                                        <span
                                                            className="rounded-md border border-edge px-1.5 py-1 text-[10px] font-bold text-carbs"
                                                            title="Drop set"
                                                        >
                                                            D
                                                        </span>
                                                    )}
                                                </div>
                                                <button
                                                    aria-label="Remove set"
                                                    type="button"
                                                    onClick={() => setSets(sets.filter((x) => x.id !== s.id))}
                                                    className="p-1 text-mist hover:text-over"
                                                >
                                                    <Trash className="size-3.5" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            addSetAfter(
                                                run.items[run.items.length - 1].id,
                                                run.items[run.items.length - 1],
                                            )
                                        }
                                        className="mt-1.5 rounded-full border border-grind/40 px-3 py-1 text-[11px] font-semibold text-grind hover:bg-grind-soft"
                                    >
                                        ↻ Add set
                                    </button>
                                </div>
                            ))}
                        </div>
                        <div className="mt-2 flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => addSetAfter(null)}
                                className="rounded-full border border-edge px-3 py-1.5 text-xs font-medium text-mist hover:text-bone"
                            >
                                + Exercise
                            </button>
                            {sets.some((s) => s.exercise.trim()) && (
                                <span className="ml-auto text-[11px] tabular-nums text-mist">
                                    {sets.filter((x) => x.exercise.trim() && !x.warmup).length} working ·{' '}
                                    {Math.round(
                                        sets.reduce(
                                            (v, x) =>
                                                v +
                                                (x.warmup || x.assisted
                                                    ? 0
                                                    : (Number(x.weightKg) || 0) *
                                                      (Number(x.reps) || 0) *
                                                      (x.perHand ? 2 : 1)),
                                            0,
                                        ),
                                    ).toLocaleString()}{' '}
                                    kg
                                </span>
                            )}
                        </div>
                    </div>
                )}
                <div className={`grid gap-3 ${hasDistance ? 'grid-cols-3' : 'grid-cols-2'}`}>
                    <Field
                        label="Minutes"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={w.duration}
                        onChange={set('duration')}
                        placeholder="45"
                    />
                    <Field
                        label="Kcal burned"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        value={w.kcal}
                        onChange={set('kcal')}
                        placeholder="320"
                    />
                    {hasDistance && (
                        <Field
                            label="Distance (km)"
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            value={w.distance}
                            onChange={set('distance')}
                            placeholder="5.2"
                        />
                    )}
                </div>
                <p className="text-xs text-mist">
                    {lifting
                        ? 'Minutes and calories are optional. Connected watches can fill them in later.'
                        : 'Only eligible endurance fuel raises your calorie target.'}
                </p>
                <div>
                    <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-mist">
                        When
                    </span>
                    <div className="mb-2 flex gap-1 rounded-full border border-edge bg-ink p-1">
                        {WHEN.map(([v, label]) => (
                            <button
                                key={v}
                                type="button"
                                onClick={() => setW({ ...w, when: v })}
                                className={`flex-1 rounded-full py-1.5 text-sm font-medium transition ${
                                    w.when === v ? 'bg-raise text-bone' : 'text-mist'
                                }`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                    <MealPicker meal={w.meal} setMeal={(m) => setW({ ...w, meal: m })} />
                </div>
                <button
                    type="submit"
                    className="w-full rounded-full bg-grind py-2.5 text-sm font-semibold text-ink transition hover:brightness-110"
                >
                    Save
                </button>
            </form>
        </Modal>
    )
}
