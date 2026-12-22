import { fmtLong, fmtDay } from './dates'
import { fmtAmount } from './units'
import { mealGroups } from './meals'
import { workoutTitle, workoutDetails, setsSummary, setsVolume } from './workouts'
import { totalsOf, goalFor } from './diary'
import { scoreDay, stepsOf, MAX_POINTS } from './score'
import { energyReadout, applyFuel } from './coach'
import type { DayDoc, Macros, Settings } from '../types'

const r = (n: number) => Math.round(n * 10) / 10
const line = (t: Macros) => `${Math.round(t.kcal)} kcal | P ${r(t.protein)}g | C ${r(t.carbs)}g | F ${r(t.fat)}g`

export function dayReport(key: string, day: DayDoc, settings: Settings): string {
    const { goal, fuel } = applyFuel(goalFor(settings, day), day, settings.profile)
    const totals = totalsOf(day)
    const tag = settings.trainingEnabled ? (day.training ? ' — Training day' : ' — Rest day') : ''

    const groups = mealGroups(day)
    const entries = groups.length
        ? groups
              .flatMap((g) => [
                  g.entries.length ? `${g.label} — ${line(totalsOf({ entries: g.entries }))}:` : `${g.label}:`,
                  ...g.workouts
                      .filter((w) => w.when !== 'after')
                      .map(
                          (w) =>
                              `- [Training, before ${g.label.toLowerCase()}] ${workoutTitle(w)}${workoutDetails(w) ? ` — ${workoutDetails(w)}` : ''}${w.sets?.length ? ` | sets (${w.sets.length}, ${Math.round(setsVolume(w)).toLocaleString()} kg volume): ${setsSummary(w)}` : ''}`,
                      ),
                  ...g.entries.map(
                      (e) =>
                          `- ${e.alcohol ? '[Alcohol] ' : ''}${e.name}${fmtAmount(e) ? ` (${fmtAmount(e)})` : ''}: ${line(e)}`,
                  ),
                  ...g.workouts
                      .filter((w) => w.when === 'after')
                      .map(
                          (w) =>
                              `- [Training, after ${g.label.toLowerCase()}] ${workoutTitle(w)}${workoutDetails(w) ? ` — ${workoutDetails(w)}` : ''}${w.sets?.length ? ` | sets (${w.sets.length}, ${Math.round(setsVolume(w)).toLocaleString()} kg volume): ${setsSummary(w)}` : ''}`,
                      ),
              ])
              .join('\n')
        : '- nothing logged'

    return [
        `# Meat Grinder — Daily log — ${fmtLong(key)}${tag}`,
        `Goal: ${line(goal)}${fuel > 0 ? ` (incl. +${fuel} kcal endurance fuel — 60% of estimated burn above 400, as carbs; runs estimated at 1 kcal/kg/km)` : ''}`,
        `Eaten: ${line(totals)}`,
        `Remaining: ${line({
            kcal: goal.kcal - totals.kcal,
            protein: goal.protein - totals.protein,
            carbs: goal.carbs - totals.carbs,
            fat: goal.fat - totals.fat,
        })}`,
        ...(() => {
            const extra: string[] = []
            if (settings.profile) {
                const r = energyReadout(settings.profile, day, totals.kcal)
                extra.push(
                    `Energy: ${r.eaten} kcal eaten vs ~${r.maintenance} burned${r.exerciseKcal ? ` (incl. ~${r.exerciseKcal} exercise${r.watchKcal > r.exerciseKcal ? `; watch claimed ${r.watchKcal}` : ''})` : ''} → ${r.delta > 0 ? '+' : ''}${r.delta} kcal · ${r.zone.label}${r.zone.id !== 'maintenance' ? ` ≈ ${r.kgWeek > 0 ? '+' : ''}${r.kgWeek} kg/week at this pace` : ''}`,
                )
            }
            if (day.body?.weightKg) {
                extra.push(
                    `Weight: ${day.body.weightKg} kg${day.body.bodyFatPct ? ` · ${day.body.bodyFatPct}% body fat` : ''}${day.body.muscleKg ? ` · ${day.body.muscleKg} kg skeletal muscle` : ''}`,
                )
            }
            if (day.sleep) extra.push(`Sleep last night: ${day.sleep}h`)
            const steps = stepsOf(day) || null
            if (steps) extra.push(`Steps: ${steps.toLocaleString()}${day.steps ? ' (manual)' : ' (Garmin)'}`)
            if (day.garmin?.restingHr) extra.push(`Resting HR: ${day.garmin.restingHr} bpm (Garmin)`)
            const g = day.garmin
            if (g) {
                const w = [
                    g.sleepScore != null ? `sleep score ${g.sleepScore}/100` : null,
                    g.hrv != null
                        ? `HRV ${g.hrv}ms${g.hrvStatus ? ` (${String(g.hrvStatus).toLowerCase()})` : ''}`
                        : null,
                    g.readiness != null
                        ? `training readiness ${g.readiness}/100${g.readinessLevel ? ` (${String(g.readinessLevel).toLowerCase()})` : ''}`
                        : null,
                    g.bodyBattery != null
                        ? `body battery ${g.bodyBattery}${g.bodyBatteryHigh != null ? ` (range ${g.bodyBatteryLow ?? '?'}–${g.bodyBatteryHigh})` : ''}`
                        : null,
                    g.stress != null
                        ? `stress avg ${g.stress}${g.stressMax != null ? ` (max ${g.stressMax})` : ''}`
                        : null,
                    g.spo2 != null ? `SpO2 ${g.spo2}%` : null,
                    g.respiration != null ? `respiration ${g.respiration}/min` : null,
                    g.intensityMin != null ? `intensity ${g.intensityMin} min` : null,
                    g.floors != null ? `floors ${g.floors}` : null,
                    g.activeKcal != null ? `active ${g.activeKcal} kcal (info only, never eaten back)` : null,
                ].filter(Boolean)
                if (w.length) extra.push(`Garmin wellness: ${w.join(' · ')}`)
            }
            const score = scoreDay(day, settings)
            extra.push(`Leaderboard score: ${score.points}/${MAX_POINTS} pts`)
            const booze = day.entries.filter((e) => e.alcohol)
            const shame = booze.reduce((s, e) => s + e.kcal, 0)
            const grams = booze.reduce((s, e) => s + (e.alcoholG || 0), 0)
            if (shame > 0)
                extra.push(
                    `Alcohol: ${Math.round(shame)} kcal${grams > 0 ? `, ${Math.round(grams)}g pure alcohol` : ''} (included in totals)`,
                )
            return extra
        })(),
        '',
        '## Entries',
        entries,
    ].join('\n')
}

export function rangeReport(
    title: string,
    keys: string[],
    daysByKey: Record<string, DayDoc>,
    settings: Settings,
): string {
    const logged = keys.filter((k) => daysByKey[k]?.entries?.length)

    const rows = keys.flatMap((k) => {
        const day = daysByKey[k]
        if (!day?.entries?.length) return [`- ${fmtDay(k)} (${k}): no entries`]
        const { goal, fuel } = applyFuel(goalFor(settings, day), day, settings.profile)
        const t = totalsOf(day)
        const tag = settings.trainingEnabled && day.training ? ' [training]' : ''
        const trained = day.workouts?.length
            ? ` | trained: ${day.workouts.map((w) => `${workoutTitle(w)}${workoutDetails(w) ? ` (${workoutDetails(w)})` : ''}${w.sets?.length ? ` [${setsSummary(w)}]` : ''}`).join(', ')}`
            : ''
        const sleep = day.sleep ? ` | sleep ${day.sleep}h` : ''
        const body = day.body?.weightKg
            ? ` | weight ${day.body.weightKg}kg${day.body.bodyFatPct ? ` (${day.body.bodyFatPct}% bf)` : ''}`
            : ''
        const steps = stepsOf(day) || null
        const g = day.garmin
        const wellness = [
            steps ? ` | steps ${steps}` : '',
            g?.restingHr ? ` | resting HR ${g.restingHr}` : '',
            g?.sleepScore != null ? ` | sleep score ${g.sleepScore}` : '',
            g?.hrv != null ? ` | HRV ${g.hrv}` : '',
            g?.readiness != null ? ` | readiness ${g.readiness}` : '',
            g?.stress != null ? ` | stress ${g.stress}` : '',
            g?.bodyBattery != null ? ` | body batt ${g.bodyBattery}` : '',
        ].join('')
        const drinks = day.entries.filter((e) => e.alcohol)
        const shame = drinks.reduce((s, e) => s + e.kcal, 0)
        const grams = drinks.reduce((s, e) => s + (e.alcoholG || 0), 0)
        const booze =
            shame > 0 ? ` | alcohol ${Math.round(shame)} kcal${grams > 0 ? ` (${Math.round(grams)}g)` : ''}` : ''
        return [
            `- ${fmtDay(k)} (${k})${tag}: ${line(t)} (goal ${Math.round(goal.kcal)} kcal${fuel > 0 ? ` incl. ${fuel} fuel` : ''})${trained}${sleep}${body}${wellness}${booze}`,
            ...day.entries.map(
                (e) =>
                    `  - ${e.alcohol ? '[Alcohol] ' : ''}${e.name}${fmtAmount(e) ? ` (${fmtAmount(e)})` : ''}: ${line(e)}`,
            ),
        ]
    })

    let avg = 'No days logged.'
    if (logged.length) {
        const sum = logged.reduce(
            (a, k) => {
                const t = totalsOf(daysByKey[k])
                return {
                    kcal: a.kcal + t.kcal,
                    protein: a.protein + t.protein,
                    carbs: a.carbs + t.carbs,
                    fat: a.fat + t.fat,
                }
            },
            { kcal: 0, protein: 0, carbs: 0, fat: 0 },
        )
        const n = logged.length
        avg = `Average over ${n} logged day${n > 1 ? 's' : ''}: ${line({
            kcal: sum.kcal / n,
            protein: sum.protein / n,
            carbs: sum.carbs / n,
            fat: sum.fat / n,
        })}`
    }

    let compliance = ''
    if (logged.length) {
        const hits = logged.map((k) => {
            const g = goalFor(settings, daysByKey[k])
            const t = totalsOf(daysByKey[k])
            return (
                (t.protein >= g.protein * 0.95 ? 1 : 0) +
                (t.kcal >= g.kcal * 0.9 && t.kcal <= g.kcal * 1.1 ? 1 : 0)
            )
        })
        compliance = `Compliance: ${Math.round((hits.reduce((a, b) => a + b, 0) / (logged.length * 2)) * 100)}% (protein ≥95% of goal, kcal within ±10%)`
    }

    let bodyTrend = ''
    const weighs = keys.filter((k) => daysByKey[k]?.body?.weightKg)
    if (weighs.length) {
        const firstW = daysByKey[weighs[0]].body!.weightKg
        const lastW = daysByKey[weighs[weighs.length - 1]].body!.weightKg
        const d = Math.round((lastW - firstW) * 100) / 100
        bodyTrend = `Body: latest ${lastW} kg${weighs.length > 1 ? `, ${d > 0 ? '+' : ''}${d} kg across ${weighs.length} weigh-ins in this range` : ''} — compare against the implied energy-balance change to calibrate maintenance`
    }

    let energy = ''
    if (settings.profile) {
        const counted = logged.map((k) =>
            energyReadout(settings.profile!, daysByKey[k], totalsOf(daysByKey[k]).kcal),
        )
        if (counted.length) {
            const total = counted.reduce((s2, r2) => s2 + r2.delta, 0)
            const kg = Math.round((total / 7700) * 100) / 100
            energy = `Energy balance over ${counted.length} logged days: ${total > 0 ? '+' : ''}${total} kcal vs burn (incl. exercise) → implied weight change ≈ ${kg > 0 ? '+' : ''}${kg} kg (estimates; unlogged days excluded)`
        }
    }

    return [
        `# Meat Grinder — ${title}`,
        `Goals: rest ${line(settings.rest)}${settings.trainingEnabled ? ` | training ${line(settings.training)}` : ''}`,
        ...[avg, compliance, energy, bodyTrend].filter(Boolean),
        '',
        '## Days',
        ...rows,
    ].join('\n')
}
