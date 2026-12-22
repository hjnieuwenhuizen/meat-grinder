import { useState } from 'react'
import type { BodyLog } from '../../types'
import { Field, Modal } from '../ui'

export function BodyModal({
    initial,
    onSave,
    onClose,
}: {
    initial?: BodyLog
    onSave: (body: BodyLog | null) => void
    onClose: () => void
}) {
    const [weight, setWeight] = useState(initial?.weightKg ? String(initial.weightKg) : '')
    const [bf, setBf] = useState(initial?.bodyFatPct ? String(initial.bodyFatPct) : '')
    const [muscle, setMuscle] = useState(initial?.muscleKg ? String(initial.muscleKg) : '')
    const w = Number(weight)
    const valid = w >= 30 && w <= 300

    return (
        <Modal title="Weigh-in" onClose={onClose}>
            <form
                onSubmit={(e) => {
                    e.preventDefault()
                    if (!valid) return
                    onSave({
                        weightKg: Math.round(w * 10) / 10,
                        bodyFatPct: Number(bf) > 0 && Number(bf) < 75 ? Math.round(Number(bf) * 10) / 10 : null,
                        muscleKg:
                            Number(muscle) > 0 && Number(muscle) < 100
                                ? Math.round(Number(muscle) * 10) / 10
                                : null,
                    })
                    onClose()
                }}
                className="space-y-3"
            >
                <p className="text-xs text-mist">
                    Same scale, same time of day (morning, before eating) — the trend matters, not the single
                    number.
                </p>
                <div className="grid grid-cols-3 gap-3">
                    <Field
                        label="Weight (kg)"
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        value={weight}
                        onChange={(e) => setWeight(e.target.value)}
                        autoFocus
                    />
                    <Field
                        label="Body fat % (opt.)"
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        value={bf}
                        onChange={(e) => setBf(e.target.value)}
                    />
                    <Field
                        label="Muscle kg (opt.)"
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        value={muscle}
                        onChange={(e) => setMuscle(e.target.value)}
                    />
                </div>
                <div className="flex gap-2">
                    {initial && (
                        <button
                            type="button"
                            onClick={() => {
                                onSave(null)
                                onClose()
                            }}
                            className="rounded-full border border-edge px-4 py-2.5 text-sm font-medium text-mist hover:text-over"
                        >
                            Remove
                        </button>
                    )}
                    <button
                        type="submit"
                        disabled={!valid}
                        className="flex-1 rounded-full bg-grind py-2.5 text-sm font-semibold text-ink transition hover:brightness-110 disabled:opacity-40"
                    >
                        Save
                    </button>
                </div>
            </form>
        </Modal>
    )
}
