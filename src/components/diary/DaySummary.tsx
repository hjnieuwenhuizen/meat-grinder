import { energyReadout, calorieStatus } from '../../lib/coach'
import type { DayDoc, Macros, Profile } from '../../types'
import { ZonedKcalBar } from './ZonedKcalBar'

interface SummaryProps {
    day: DayDoc
    profile?: Profile
    goal: Macros
    totals: Macros
    fuel: number
    complete: boolean
}

function progress(value: number, target: number): string {
    return target > 0 ? Math.min(100, Math.max(0, (value / target) * 100)) + '%' : '0%'
}

export function DaySummary({ day, profile, goal, totals, fuel, complete }: SummaryProps) {
    const left = Math.round(goal.kcal - totals.kcal)
    const burn = profile ? energyReadout(profile, day, totals.kcal).maintenance : undefined
    const surplus = burn !== undefined && totals.kcal > burn
    const inRange = calorieStatus(goal.kcal, totals.kcal, day, profile) === 'inRange'
    const color = inRange ? 'text-grind' : surplus ? 'text-over' : 'text-carbs'
    const drinks = day.entries.filter((entry) => entry.alcohol)
    const alcoholG = drinks.reduce((sum, entry) => sum + (entry.alcoholG ?? 0), 0)

    return (
        <section aria-label="Daily targets" className="px-1 pt-1">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <strong className={`display-number tabular-nums ${!inRange && surplus ? 'text-over' : ''}`}>
                    {Math.abs(left).toLocaleString()}
                </strong>
                <div>
                    <h2 className="text-lg font-bold tracking-tight">
                        {left >= 0 ? 'kcal left' : 'kcal above target'}
                    </h2>
                    <p className="text-sm tabular-nums text-mist">
                        {Math.round(totals.kcal).toLocaleString()} of {Math.round(goal.kcal).toLocaleString()}
                    </p>
                </div>
            </div>
            {fuel > 0 && <p className="mt-2 text-sm text-grind">Includes +{fuel} kcal endurance fuel</p>}
            <div className={`energy-rail my-4 ${color}`}>
                <div className="h-full bg-current" style={{ width: progress(totals.kcal, goal.kcal) }} />
            </div>
            {left < 0 && burn !== undefined && (
                <div className={`mb-3 text-sm ${color}`}>
                    {Math.abs(Math.round(totals.kcal - burn))} kcal {surplus ? 'above' : 'below'} estimated burn
                </div>
            )}
            {drinks.length > 0 && (
                <p className="mb-3 font-medium text-over">
                    🍺 {Math.round(drinks.reduce((sum, entry) => sum + entry.kcal, 0))} kcal from alcohol{' '}
                    {alcoholG > 0 && `(${Math.round(alcoholG)} g pure alcohol)`}
                </p>
            )}
            <div className="grid grid-cols-3 gap-3">
                {(['protein', 'carbs', 'fat'] as const).map((macro) => {
                    const value = totals[macro]
                    const target = goal[macro]
                    const flex = macro !== 'protein'
                    const tint = flex
                        ? !inRange && totals.kcal > goal.kcal * 1.05 && surplus
                            ? 'text-over'
                            : 'text-bone'
                        : 'text-grind'
                    return (
                        <div key={macro}>
                            <div className="text-sm capitalize text-mist">{macro}</div>
                            <div className="mt-1 tabular-nums">
                                <b className={`text-lg ${!flex && value >= target ? 'text-grind' : ''}`}>
                                    {Math.round(value)}
                                </b>{' '}
                                <span className="text-xs text-mist">/ {Math.round(target)} g</span>
                            </div>
                            <div className={`mt-2 h-1 overflow-hidden rounded-full bg-edge ${tint}`}>
                                <div className="h-full bg-current" style={{ width: progress(value, target) }} />
                            </div>
                        </div>
                    )
                })}
            </div>
            {profile && (
                <details className="mt-4 text-sm text-mist">
                    <summary className="cursor-pointer py-1 hover:text-bone">
                        Energy balance · ~{burn?.toLocaleString()} kcal burn
                    </summary>
                    <ZonedKcalBar
                        profile={profile}
                        day={day}
                        eaten={totals.kcal}
                        goalKcal={goal.kcal}
                        complete={complete}
                    />
                </details>
            )}
        </section>
    )
}
