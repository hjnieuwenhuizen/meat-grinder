import { useMemo, useState } from 'react'
import type { DayDoc, Entry, Food, Macros } from '../../types'
import { proteinOptions } from '../../lib/portions'
import { fmtAmount } from '../../lib/units'
import { defaultMealNow } from '../../lib/meals'
import { Plus } from '../ui'

interface Props {
    day: DayDoc
    foods: Food[]
    goal: Macros
    totals: Macros
    onAdd: (entry: Entry, food: Food) => void
}

export function Coach({ day, foods, goal, totals, onAdd }: Props) {
    const [expanded, setExpanded] = useState(false)
    const gap = goal.protein - totals.protein
    const remaining = goal.kcal - totals.kcal
    const options = useMemo(() => proteinOptions(foods, gap, remaining), [foods, gap, remaining])
    const met = gap <= 0
    const readiness = day.garmin?.readiness
    const tired = (day.sleep != null && day.sleep > 0 && day.sleep < 5) || (readiness != null && readiness < 40)
    const lean = goal.fat - totals.fat < 20 && gap > 25
    function guidance(): string {
        if (met) return 'Carbs and fat are flexible.'
        if (remaining <= 0) return 'You’ve reached your calorie target.'
        if (!options.length) return 'Log your next meal to update the gap.'
        return lean ? 'Lean options leave more room for carbs.' : 'Choose a portion from your library.'
    }

    return (
        <section aria-label="Coach" className="overflow-hidden rounded-2xl border border-edge bg-panel">
            <div className="relative isolate overflow-hidden bg-grind p-5 text-ink">
                <svg
                    className="absolute -right-9 -top-6 -z-10 size-44 -rotate-[24deg] opacity-20"
                    viewBox="0 0 144 144"
                    fill="none"
                    stroke="currentColor"
                    aria-hidden="true"
                >
                    {Array.from({ length: 13 }, (_, i) => (
                        <ellipse key={i} cx="72" cy="72" rx={6 + i * 5} ry="66" />
                    ))}
                </svg>
                <div className="eyebrow">Coach</div>
                <h2 className="mt-2 text-[1.65rem] font-bold leading-tight tracking-tight" aria-live="polite">
                    {met ? 'Protein target met' : <>{Math.ceil(gap)} g of protein left</>}
                </h2>
                <p className="mt-1 text-sm font-medium">{guidance()}</p>
            </div>
            {tired && (
                <p className="px-5 py-3 text-sm text-carbs">
                    Prioritise recovery.{' '}
                    {day.sleep && day.sleep < 5 ? 'Sleep was under five hours.' : 'Training readiness is low.'}
                </p>
            )}
            {!tired && day.training && readiness != null && readiness >= 80 && (
                <p className="px-5 pt-3 text-xs text-mist">
                    Training readiness <b className="text-grind">{readiness}/100</b>
                </p>
            )}
            {options.length > 0 && (
                <div className="divide-y divide-edge px-5">
                    {options.slice(0, expanded ? 5 : 2).map(({ food, ...portion }) => (
                        <button
                            key={food.id}
                            type="button"
                            className="group flex w-full items-center justify-between gap-3 py-3 text-left"
                            aria-label={`Add ${fmtAmount(portion)} ${food.name}`}
                            onClick={() => {
                                onAdd(
                                    {
                                        ...portion,
                                        id: crypto.randomUUID(),
                                        name: food.name,
                                        meal: defaultMealNow(),
                                    },
                                    food,
                                )
                                setExpanded(false)
                            }}
                        >
                            <span className="min-w-0 break-words font-semibold">
                                {food.name}
                                <span className="block text-xs font-normal text-mist">
                                    {fmtAmount(portion)} · {Math.round(portion.protein)} g protein ·{' '}
                                    {Math.round(portion.kcal)} kcal
                                </span>
                            </span>
                            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-raise text-grind transition group-hover:bg-grind group-hover:text-ink">
                                <Plus className="size-5" />
                            </span>
                        </button>
                    ))}
                    {options.length > 2 && (
                        <button
                            type="button"
                            className="w-full py-3 text-sm font-semibold text-mist hover:text-grind"
                            aria-expanded={expanded}
                            onClick={() => setExpanded(!expanded)}
                        >
                            {expanded ? 'Show less' : 'More portions'}
                        </button>
                    )}
                </div>
            )}
        </section>
    )
}
