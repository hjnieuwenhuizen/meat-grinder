import { useState } from 'react'
import type { Entry, MealId } from '../../types'
import { amountOf, unitOf, isPer100 } from '../../lib/units'
import { Field, Modal } from '../ui'
import { MealPicker } from './MealPicker'

export function EditEntry({
    entry,
    onSave,
    onClose,
}: {
    entry: Entry
    onSave: (next: Partial<Entry>) => void
    onClose: () => void
}) {
    const a0 = amountOf(entry)
    const hasAmount = a0 != null && a0 > 0
    const unit = unitOf(entry)
    const r1 = (n: number) => String(Math.round(n * 10) / 10)

    const [name, setName] = useState(entry.name)
    const [meal, setMeal] = useState<MealId | null>(entry.meal ?? null)
    const [amt, setAmt] = useState(hasAmount ? String(a0) : '')
    const [m, setM] = useState({
        kcal: r1(entry.kcal),
        protein: r1(entry.protein),
        carbs: r1(entry.carbs),
        fat: r1(entry.fat),
    })
    const setMacro = (k: keyof typeof m) => (e: React.ChangeEvent<HTMLInputElement>) =>
        setM({ ...m, [k]: e.target.value })

    const scale = hasAmount ? (Number(amt) || 0) / (a0 as number) : 1
    const valid = Boolean(name.trim()) && (hasAmount ? Number(amt) > 0 : m.kcal !== '')

    const submit = () => {
        if (!valid) return
        onSave(
            hasAmount
                ? {
                      name: name.trim(),
                      meal,
                      amount: Number(amt),
                      unit,
                      grams: null,
                      alcoholG: entry.alcoholG ? entry.alcoholG * scale : (entry.alcoholG ?? null),
                      kcal: entry.kcal * scale,
                      protein: entry.protein * scale,
                      carbs: entry.carbs * scale,
                      fat: entry.fat * scale,
                  }
                : {
                      name: name.trim(),
                      meal,
                      kcal: Number(m.kcal) || 0,
                      protein: Number(m.protein) || 0,
                      carbs: Number(m.carbs) || 0,
                      fat: Number(m.fat) || 0,
                  },
        )
        onClose()
    }

    return (
        <Modal title="Edit entry" onClose={onClose}>
            <form
                onSubmit={(e) => {
                    e.preventDefault()
                    submit()
                }}
                className="space-y-3"
            >
                <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} />
                <MealPicker meal={meal} setMeal={setMeal} />
                {hasAmount ? (
                    <>
                        <Field
                            label={isPer100(unit) ? `Amount (${unit})` : `${unit}s`}
                            type="number"
                            inputMode="decimal"
                            autoFocus
                            step={isPer100(unit) ? '1' : '0.5'}
                            value={amt}
                            onChange={(e) => setAmt(e.target.value)}
                        />
                        <div className="text-sm text-mist">
                            = {Math.round(entry.kcal * scale)} kcal · P {Math.round(entry.protein * scale)} · C{' '}
                            {Math.round(entry.carbs * scale)} · F {Math.round(entry.fat * scale)}
                        </div>
                    </>
                ) : (
                    <div className="grid grid-cols-2 gap-3">
                        <Field
                            label="Calories"
                            type="number"
                            inputMode="decimal"
                            value={m.kcal}
                            onChange={setMacro('kcal')}
                            autoFocus
                        />
                        <Field
                            label="Protein (g)"
                            type="number"
                            inputMode="decimal"
                            value={m.protein}
                            onChange={setMacro('protein')}
                        />
                        <Field
                            label="Carbs (g)"
                            type="number"
                            inputMode="decimal"
                            value={m.carbs}
                            onChange={setMacro('carbs')}
                        />
                        <Field
                            label="Fat (g)"
                            type="number"
                            inputMode="decimal"
                            value={m.fat}
                            onChange={setMacro('fat')}
                        />
                    </div>
                )}
                <button
                    type="submit"
                    disabled={!valid}
                    className="w-full rounded-full bg-grind py-2.5 text-sm font-semibold text-ink transition hover:brightness-110 disabled:opacity-40"
                >
                    Save
                </button>
            </form>
        </Modal>
    )
}
