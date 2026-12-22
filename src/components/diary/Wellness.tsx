import { stepsOf } from '../../lib/score'
import type { DayDoc } from '../../types'

interface Props {
    day: DayDoc
    onSleep: (hours: number | null) => void
    onWeighIn: () => void
}

export function Wellness({ day, onSleep, onWeighIn }: Props) {
    const watch = day.garmin
    const source = watch?.steps != null ? 'Garmin' : day.health?.steps != null ? 'Health Connect' : null
    const metrics = [
        ['Resting HR', watch?.restingHr, 'bpm'],
        ['Sleep score', watch?.sleepScore, '/ 100'],
        ['Readiness', watch?.readiness, watch?.readinessLevel],
        [
            'Body battery',
            watch?.bodyBattery,
            watch?.bodyBatteryHigh != null ? `(${watch.bodyBatteryLow ?? '–'}–${watch.bodyBatteryHigh})` : '',
        ],
        ['Stress', watch?.stress, watch?.stressMax != null ? `(max ${watch.stressMax})` : ''],
        ['HRV', watch?.hrv, `ms ${watch?.hrvStatus ?? ''}`],
        ['Body fat', day.body?.bodyFatPct, '%'],
        ['Muscle', day.body?.muscleKg, 'kg'],
    ].filter(([, value]) => value != null)
    return (
        <section className="rounded-2xl border border-edge bg-panel px-4 py-3" aria-label="Health">
            <div className="grid grid-cols-3 divide-x divide-edge text-center text-xs text-mist">
                <label>
                    Sleep (h)
                    <input
                        type="number"
                        key={day.sleep}
                        inputMode="decimal"
                        min="0"
                        max="16"
                        step="any"
                        defaultValue={day.sleep ?? ''}
                        placeholder="–"
                        className="mt-1 block w-full bg-transparent text-center text-base font-semibold text-bone"
                        onKeyDown={(event) => {
                            if (event.key === 'Enter') event.currentTarget.blur()
                        }}
                        onBlur={(event) => {
                            const input = event.currentTarget
                            if (!input.validity.valid) {
                                input.value = String(day.sleep ?? '')
                                return
                            }
                            const hours = Number(input.value) || null
                            if (hours !== (day.sleep ?? null)) onSleep(hours)
                        }}
                    />
                </label>
                <div title={source ?? 'Steps'}>
                    Steps
                    <b className="mt-1 block text-base text-bone">
                        {source || day.steps != null ? stepsOf(day).toLocaleString() : '–'}
                    </b>
                </div>
                <button type="button" onClick={onWeighIn}>
                    Weight (kg)<b className="mt-1 block text-base text-grind">{day.body?.weightKg ?? '+ Log'}</b>
                </button>
            </div>
            {metrics.length > 0 && (
                <details className="mt-3 border-t border-edge pt-3 text-sm">
                    <summary className="cursor-pointer text-mist hover:text-bone">
                        {watch ? 'Garmin & recovery' : 'Body composition'}
                    </summary>
                    <dl className="mt-2">
                        {metrics.map(([label, value, unit]) => (
                            <div key={label} className="flex justify-between gap-2 py-1">
                                <dt className="text-mist">{label}</dt>
                                <dd>
                                    {value} {unit}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </details>
            )}
        </section>
    )
}
