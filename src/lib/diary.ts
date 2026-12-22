import type { BodyLog, DayDoc, Entry, GoalSnapshot, Macros, Settings, Workout } from '../types.js'

export const snapshotOf = (s: Settings): GoalSnapshot => ({
    trainingEnabled: s.trainingEnabled,
    rest: s.rest,
    training: s.training,
})

export const totalsOf = (day: Pick<DayDoc, 'entries'> | null | undefined): Macros =>
    (day?.entries ?? []).reduce(
        (t, e) => ({
            kcal: t.kcal + e.kcal,
            protein: t.protein + e.protein,
            carbs: t.carbs + e.carbs,
            fat: t.fat + e.fat,
        }),
        { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    )

// Older days have no snapshot, so they still use the current settings.
export const goalFor = (
    settings: Settings,
    day: Pick<DayDoc, 'training' | 'goals'> | null | undefined,
): Macros => {
    const src = day?.goals ?? settings
    return src.trainingEnabled && day?.training ? src.training : src.rest
}

export function dayActions(day: DayDoc, save: (next: DayDoc) => void, settings: Settings) {
    const write = (next: DayDoc) => save(next.goals ? next : { ...next, goals: snapshotOf(settings) })
    const addEntry = (entry: Entry) => write({ ...day, entries: [...day.entries, entry] })

    const removeEntry = (id: string) => write({ ...day, entries: day.entries.filter((e) => e.id !== id) })

    const updateEntry = (id: string, next: Partial<Entry>) =>
        write({ ...day, entries: day.entries.map((e) => (e.id === id ? { ...e, ...next } : e)) })

    const setTraining = (training: boolean) => write({ ...day, training })

    const setSleep = (sleep: number | null) => write({ ...day, sleep })

    const setBody = (body: BodyLog | null) => {
        const { body: _drop, ...rest } = day
        return write(body ? { ...rest, body } : rest)
    }

    const addWorkout = (workout: Workout) =>
        write({
            ...day,
            training: day.training || (day.goals ?? settings).trainingEnabled,
            workouts: [...day.workouts, workout],
        })

    const updateWorkout = (id: string, next: Partial<Workout>) =>
        write({ ...day, workouts: day.workouts.map((w) => (w.id === id ? { ...w, ...next } : w)) })

    const removeWorkout = (id: string) => write({ ...day, workouts: day.workouts.filter((w) => w.id !== id) })

    return {
        day,
        addEntry,
        removeEntry,
        updateEntry,
        setTraining,
        setSleep,
        setBody,
        addWorkout,
        updateWorkout,
        removeWorkout,
    }
}
