import type { DayDoc, Profile } from '../../types'
import { energyReadout, heroBands, kgPerWeek } from '../../lib/coach'

export function ZonedKcalBar({
    profile,
    day,
    eaten,
    goalKcal,
    complete,
}: {
    profile: Profile
    day: DayDoc
    eaten: number
    goalKcal: number
    complete: boolean
}) {
    const r = energyReadout(profile, day, eaten)
    const plannedDelta = Math.round(goalKcal - r.maintenance)
    const bands = heroBands(r.maintenance)
    // scale grows with intake so the caret never pins to the edge
    const scaleMax = Math.max(goalKcal, r.maintenance + 400, eaten + 150)
    const pct = (v: number) => Math.min(100, Math.max(0, (v / scaleMax) * 100))

    const cuts = [
        0,
        Math.max(0, r.maintenance - 1000),
        Math.max(0, r.maintenance - 250),
        r.maintenance + 150,
        scaleMax,
    ]
    const segs = bands.map((b, i) => ({ ...b, from: cuts[i], to: Math.min(cuts[i + 1], scaleMax) }))
    const active = segs.find((s) => eaten >= s.from && eaten < s.to) ?? segs[segs.length - 1]
    // An unfinished day can still move out of a deficit.
    const settled = active.id === 'maintain' || active.id === 'gain'
    const verdict = complete || settled
    const balanceColor = verdict ? active.color : 'var(--color-grind)'

    return (
        <div className="mt-4">
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-mist">
                Estimated energy balance
            </div>
            <div className="relative h-3 overflow-hidden rounded-full bg-edge">
                <div className="absolute inset-0 flex">
                    {segs.map((s) => (
                        <div
                            key={s.id}
                            style={{ width: `${pct(s.to) - pct(s.from)}%`, background: s.color, opacity: 0.22 }}
                        />
                    ))}
                </div>

                <div
                    className="absolute inset-y-0 left-0 rounded-full transition-all duration-500"
                    style={{
                        width: `${pct(eaten)}%`,
                        background: balanceColor,
                        opacity: complete ? 0.9 : settled ? 0.75 : 0.6,
                    }}
                />

                {cuts.slice(1, -1).map((c) => (
                    <div key={c} className="absolute inset-y-0 w-px bg-ink/70" style={{ left: `${pct(c)}%` }} />
                ))}

                <div
                    className="absolute inset-y-0 w-0.5 bg-bone"
                    style={{ left: `${pct(goalKcal)}%` }}
                    title={`Your goal: ${Math.round(goalKcal)} kcal`}
                />
            </div>

            <div className="relative h-3">
                <div
                    className="absolute flex -translate-x-1/2 items-center gap-0.5 text-[11px] leading-3 transition-all duration-500"
                    style={{ left: `${pct(eaten)}%`, color: balanceColor }}
                >
                    ▲{!complete && <span>now</span>}
                </div>
            </div>

            <div className="flex text-[11px] leading-tight">
                {segs.map((s) => (
                    <div
                        key={s.id}
                        className={`truncate text-center ${verdict && s.id === active.id ? 'font-semibold' : 'text-mist'}`}
                        style={{
                            width: `${pct(s.to) - pct(s.from)}%`,
                            ...(verdict && s.id === active.id ? { color: s.color } : {}),
                        }}
                    >
                        {s.label}
                    </div>
                ))}
            </div>
            {complete ? (
                <div className="mt-1.5 text-xs text-mist">
                    burn ≈ <b className="text-bone">{r.maintenance.toLocaleString()}</b> kcal
                    {r.exerciseKcal ? (
                        <>
                            {' '}
                            (incl. ~{r.exerciseKcal.toLocaleString()} exercise
                            {r.watchKcal > r.exerciseKcal ? ` — watch said ${r.watchKcal.toLocaleString()}` : ''})
                        </>
                    ) : null}
                    {' · '}finished{' '}
                    <b className="text-bone">
                        {Math.abs(r.delta).toLocaleString()} {r.delta <= 0 ? 'below' : 'above'}
                    </b>{' '}
                    burn
                    {' = '}
                    <b style={{ color: r.zone.color }}>{r.zone.label}</b>
                    {r.zone.id !== 'maintenance'
                        ? ` ≈ ${r.kgWeek > 0 ? '+' : ''}${r.kgWeek} kg/week if repeated`
                        : ''}
                    <span className="text-mist"> · estimated</span>
                </div>
            ) : (
                <div className="mt-1.5 text-xs text-mist">
                    today's target sits{' '}
                    <b className="text-bone">
                        {Math.abs(plannedDelta).toLocaleString()} kcal {plannedDelta <= 0 ? 'below' : 'above'}
                    </b>{' '}
                    today's burn ≈ <b className="text-bone">{r.maintenance.toLocaleString()}</b>
                    {plannedDelta < 0 ? <> · planned pace ≈ {kgPerWeek(plannedDelta)} kg/week</> : null}
                </div>
            )}
        </div>
    )
}
