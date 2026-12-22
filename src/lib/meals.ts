import type { DayDoc, MealId } from '../types'

export const MEALS: { id: MealId; label: string }[] = [
    { id: 'breakfast', label: 'Breakfast' },
    { id: 'snack1', label: 'Morning snack' },
    { id: 'lunch', label: 'Lunch' },
    { id: 'snack2', label: 'Afternoon snack' },
    { id: 'supper', label: 'Supper' },
    { id: 'snack3', label: 'Evening snack' },
]

export const mealLabel = (id: MealId | null | undefined): string =>
    MEALS.find((m) => m.id === id)?.label ?? 'Unsorted'

export const defaultMealNow = (): MealId => {
    const h = new Date().getHours() + new Date().getMinutes() / 60
    if (h < 10.5) return 'breakfast'
    if (h < 12) return 'snack1'
    if (h < 14.5) return 'lunch'
    if (h < 17) return 'snack2'
    if (h < 20.5) return 'supper'
    return 'snack3'
}

export function mealGroups(day: DayDoc, showEmpty = false) {
    const known = new Set<string>(MEALS.map((m) => m.id))
    const workouts = day.workouts ?? []
    return [
        ...MEALS.map((m) => ({
            ...m,
            entries: day.entries.filter((e) => e.meal === m.id),
            workouts: workouts.filter((w) => w.meal === m.id),
        })),
        {
            id: null,
            label: 'Unsorted',
            entries: day.entries.filter((e) => !known.has(e.meal ?? '')),
            workouts: workouts.filter((w) => !known.has(w.meal ?? '')),
        },
    ].filter((g) => g.entries.length || g.workouts.length || (showEmpty && g.id))
}
