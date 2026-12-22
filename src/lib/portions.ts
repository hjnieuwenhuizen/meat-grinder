import type { Food, Portion } from '../types'
import { isPer100, scaleFor, unitOf } from './units'

export function proteinOptions(foods: Food[], gap: number, remaining: number): Portion[] {
    if (gap <= 0 || remaining <= 0) return []

    const options: Portion[] = []
    for (const food of foods) {
        const bulk = isPer100(food.unit)
        if (food.alcohol || food.protein < (bulk ? 10 : 5) || food.kcal <= 0) continue

        // Round the desired portion up to reach the target, but always round the budget down.
        const step = bulk ? 10 : 0.5
        const scale = scaleFor(food, step)
        const desired = Math.ceil(gap / (food.protein * scale))
        const affordable = Math.floor(remaining / (food.kcal * scale))
        const amount = Math.min(Math.max(desired, bulk ? 3 : 1), affordable, bulk ? 50 : 20) * step
        if (amount < (bulk ? 30 : 0.5)) continue

        const factor = scaleFor(food, amount)
        const protein = food.protein * factor
        const kcal = food.kcal * factor
        if (!(protein >= gap * 0.4 && kcal <= remaining)) continue
        options.push({
            food,
            amount,
            unit: unitOf(food),
            protein,
            kcal,
            carbs: food.carbs * factor,
            fat: food.fat * factor,
        })
    }

    return options
        .sort(
            (a, b) =>
                Number(b.protein >= gap) - Number(a.protein >= gap) || b.protein / b.kcal - a.protein / a.kcal,
        )
        .slice(0, 5)
}
