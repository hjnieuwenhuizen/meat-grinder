import type { MealId } from '../../types'
import { MEALS } from '../../lib/meals'

export function MealPicker({ meal, setMeal }: { meal: MealId | null; setMeal: (m: MealId | null) => void }) {
    return (
        <div className="flex flex-wrap gap-1.5">
            {MEALS.map((m) => (
                <button
                    key={m.id}
                    type="button"
                    onClick={() => setMeal(meal === m.id ? null : m.id)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        meal === m.id
                            ? 'border-grind/60 bg-grind-soft text-grind'
                            : 'border-edge bg-ink text-mist hover:text-bone'
                    }`}
                >
                    {m.label}
                </button>
            ))}
        </div>
    )
}
