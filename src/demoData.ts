import type { DayDoc, Food, Settings } from './types'
import { addDays, todayKey } from './lib/dates'
import { snapshotOf } from './lib/diary'

export const sampleSettings: Settings = {
    trainingEnabled: true,
    training: { kcal: 2200, protein: 180, carbs: 220, fat: 67 },
    rest: { kcal: 2050, protein: 180, carbs: 175, fat: 70 },
    profile: {
        sex: 'male',
        birthYear: 1993,
        heightCm: 180,
        weightKg: 80,
        activity: 'light',
        diet: 'balanced',
        goalRate: -0.4,
    },
}

export const sampleFoods: Food[] = [
    { id: 'whey', name: 'Whey isolate', unit: 'scoop', kcal: 120, protein: 28, carbs: 2, fat: 0 },
    { id: 'yoghurt', name: 'Greek yoghurt', unit: 'g', kcal: 60, protein: 10, carbs: 5, fat: 0, serving: 175 },
    {
        id: 'chicken',
        name: 'Grilled chicken breast',
        unit: 'g',
        kcal: 165,
        protein: 31,
        carbs: 0,
        fat: 4,
        serving: 150,
    },
    { id: 'oats', name: 'Rolled oats', unit: 'g', kcal: 380, protein: 13, carbs: 67, fat: 7, serving: 60 },
    { id: 'banana', name: 'Banana', unit: 'unit', kcal: 105, protein: 1, carbs: 25, fat: 0 },
]

export function sampleDays(today = todayKey()): Record<string, DayDoc> {
    const days: Record<string, DayDoc> = {}
    for (let i = 0; i < 14; i++) {
        const training = i % 3 !== 1
        const variation = i % 5
        const key = addDays(today, -i)
        days[key] = {
            training,
            goals: snapshotOf(sampleSettings),
            entries: [
                {
                    id: 'breakfast',
                    meal: 'breakfast',
                    name: 'Oats, berries & yoghurt',
                    kcal: 540,
                    protein: 42,
                    carbs: 57,
                    fat: 16,
                },
                {
                    id: 'lunch',
                    meal: 'lunch',
                    name: 'Chicken rice bowl',
                    kcal: 780,
                    protein: 70,
                    carbs: 80,
                    fat: 20,
                },
                {
                    id: 'snack',
                    meal: 'snack2',
                    name: 'Peanut butter toast & whey',
                    kcal: 420,
                    protein: 40,
                    carbs: 38,
                    fat: 12,
                },
            ],
            workouts: training
                ? [
                      {
                          id: 'run',
                          name: 'Morning run',
                          type: 'run',
                          distance: 5 + variation,
                          duration: 26 + 5 * variation,
                          meal: 'breakfast',
                          when: 'after',
                          avgHr: 148,
                          paceMinKm: (26 + 5 * variation) / (5 + variation),
                          kcal: 460 + 90 * variation,
                      },
                  ]
                : [],
            sleep: (77 - variation * 3) / 10,
            garmin: {
                steps: 8430 + variation * 920,
                restingHr: 54 + variation,
                readiness: 82 - variation * 7,
                sleepScore: 86 - variation * 4,
            },
            body: { weightKg: Math.round((80 + i * 0.04 + variation * 0.08) * 10) / 10 },
        }
        if (i) {
            days[key].entries.push({
                id: 'supper',
                meal: 'supper',
                name: 'Salmon & vegetables',
                kcal: 330 + variation * 60,
                protein: 26 + variation * 4,
                carbs: 16 + variation * 11,
                fat: 18,
            })
        }
    }
    return days
}
