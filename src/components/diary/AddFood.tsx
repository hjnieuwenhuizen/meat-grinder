import { useMemo, useState } from 'react'
import type { CalorieStatus, Entry, MealId, Food, Macros } from '../../types'
import type { FoodsApi } from '../../hooks/useData'
import { basisLabel, scaleFor, unitOf, isPer100 } from '../../lib/units'
import { defaultMealNow } from '../../lib/meals'
import { Field, Modal } from '../ui'
import { MealPicker } from './MealPicker'

interface Preview {
    totals: Macros
    goal: Macros
    calorieStatus: (kcal: number) => CalorieStatus
}

function MacroImpact({ totals, goal, add, calorieStatus }: Preview & { add: Macros }) {
    const after: Macros = {
        kcal: totals.kcal + add.kcal,
        protein: totals.protein + add.protein,
        carbs: totals.carbs + add.carbs,
        fat: totals.fat + add.fat,
    }
    const status = calorieStatus(after.kcal)
    const flexCls = status === 'surplus' && after.kcal > goal.kcal * 1.05 ? 'text-over' : 'text-bone'
    const rows: { label: string; now: number; aft: number; g: number; cls: string }[] = [
        {
            label: 'Calories',
            now: totals.kcal,
            aft: after.kcal,
            g: goal.kcal,
            cls: status === 'inRange' ? 'text-grind' : status === 'surplus' ? 'text-over' : 'text-carbs',
        },
        {
            label: 'Protein',
            now: totals.protein,
            aft: after.protein,
            g: goal.protein,
            cls:
                after.protein >= goal.protein
                    ? 'text-grind'
                    : after.protein >= goal.protein * 0.8
                      ? 'text-carbs'
                      : 'text-bone',
        },
        { label: 'Carbs', now: totals.carbs, aft: after.carbs, g: goal.carbs, cls: flexCls },
        { label: 'Fat', now: totals.fat, aft: after.fat, g: goal.fat, cls: flexCls },
    ]
    return (
        <div className="space-y-1 rounded-lg border border-edge bg-ink p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-mist">After adding</div>
            {rows.map(({ label, now, aft, g, cls }) => (
                <div key={label} className="flex items-center justify-between text-xs">
                    <span className="text-mist">{label}</span>
                    <span className="tabular-nums text-mist">
                        {Math.round(now)} → <b className={cls}>{Math.round(aft)}</b> / {Math.round(g)}
                    </span>
                </div>
            ))}
        </div>
    )
}

interface AddFoodProps {
    foods: Food[]
    addFood: FoodsApi['addFood']
    bumpUsed: (f: Food) => void
    preview: Preview
    onAdd: (entry: Entry) => void
    onClose: () => void
}

export function AddFood({ foods, addFood, bumpUsed, preview, onAdd, onClose }: AddFoodProps) {
    const [mode, setMode] = useState<'library' | 'quick'>('library')
    const [meal, setMeal] = useState<MealId | null>(defaultMealNow())
    const addWithMeal = (entry: Entry) => onAdd({ ...entry, meal })

    const TABS: ['library' | 'quick', string][] = [
        ['library', 'My foods'],
        ['quick', 'Quick add'],
    ]

    return (
        <Modal title="Add food" onClose={onClose}>
            <div className="mb-3 flex gap-1 rounded-full border border-edge bg-ink p-1">
                {TABS.map(([m, label]) => (
                    <button
                        key={m}
                        onClick={() => setMode(m)}
                        className={`flex-1 rounded-full py-1.5 text-sm font-medium transition ${
                            mode === m ? 'bg-raise text-bone' : 'text-mist'
                        }`}
                    >
                        {label}
                    </button>
                ))}
            </div>
            <div className="mb-4">
                <MealPicker meal={meal} setMeal={setMeal} />
            </div>
            {mode === 'library' ? (
                <FromLibrary
                    foods={foods}
                    bumpUsed={bumpUsed}
                    preview={preview}
                    onAdd={addWithMeal}
                    onClose={onClose}
                />
            ) : (
                <QuickAdd addFood={addFood} preview={preview} onAdd={addWithMeal} onClose={onClose} />
            )}
        </Modal>
    )
}

// frecency: usage count decayed by ~3%/day since last use (half-life ≈ 3 weeks)
const frecency = (f: Food): number => {
    if (!f.used) return 0
    const days = f.lastUsed ? (Date.now() - f.lastUsed) / 86400000 : 30
    return f.used * Math.pow(0.97, days)
}

const matchRank = (name: string, q: string): number => {
    const n = name.toLowerCase()
    if (n.startsWith(q)) return 0
    if (n.split(/\s+/).some((w) => w.startsWith(q))) return 1
    return 2
}

function FromLibrary({ foods, bumpUsed, preview, onAdd, onClose }: Omit<AddFoodProps, 'addFood'>) {
    const [search, setSearch] = useState('')
    const [picked, setPicked] = useState<Food | null>(null)
    const [grams, setGrams] = useState('')

    const filtered = useMemo(() => {
        const q = search.toLowerCase().trim()
        return foods
            .filter((f) => f.name.toLowerCase().includes(q))
            .sort((a, b) => {
                if (q) {
                    const r = matchRank(a.name, q) - matchRank(b.name, q)
                    if (r !== 0) return r
                }
                return frecency(b) - frecency(a) || a.name.localeCompare(b.name)
            })
    }, [foods, search])

    const frequent = useMemo(
        () =>
            foods
                .filter((f) => f.used)
                .sort((a, b) => frecency(b) - frecency(a))
                .slice(0, 6),
        [foods],
    )

    const pick = (f: Food) => {
        setPicked(f)
        setGrams(isPer100(f.unit) ? (f.serving ? String(f.serving) : '100') : '1')
    }

    if (picked) {
        const per100 = isPer100(picked.unit)
        const unit = unitOf(picked)
        const amt = Number(grams) || 0
        const scale = scaleFor(picked, amt)
        const add = () => {
            if (amt <= 0) return
            onAdd({
                id: crypto.randomUUID(),
                name: picked.name,
                amount: amt,
                unit,
                alcohol: !!picked.alcohol,
                alcoholG: picked.alcohol && picked.alcoholG ? picked.alcoholG * scale : null,
                kcal: picked.kcal * scale,
                protein: picked.protein * scale,
                carbs: picked.carbs * scale,
                fat: picked.fat * scale,
            })
            bumpUsed(picked)
            onClose()
        }
        return (
            <form
                onSubmit={(e) => {
                    e.preventDefault()
                    add()
                }}
                className="space-y-4"
            >
                <div className="rounded-lg border border-edge bg-ink p-3">
                    <div className="font-medium">{picked.name}</div>
                    <div className="text-xs text-mist">
                        {basisLabel(picked)}: {picked.kcal} kcal · P {picked.protein} · C {picked.carbs} · F{' '}
                        {picked.fat}
                    </div>
                </div>
                <Field
                    label={per100 ? `Amount (${unit})` : `${unit}s`}
                    type="number"
                    inputMode="decimal"
                    autoFocus
                    step={per100 ? '1' : '0.5'}
                    value={grams}
                    onChange={(e) => setGrams(e.target.value)}
                    placeholder={per100 ? (picked.serving ? String(picked.serving) : '100') : '1'}
                />
                <div className="text-sm text-mist">
                    = {Math.round(picked.kcal * scale)} kcal · P {Math.round(picked.protein * scale)} · C{' '}
                    {Math.round(picked.carbs * scale)} · F {Math.round(picked.fat * scale)}
                </div>
                <MacroImpact
                    {...preview}
                    add={{
                        kcal: picked.kcal * scale,
                        protein: picked.protein * scale,
                        carbs: picked.carbs * scale,
                        fat: picked.fat * scale,
                    }}
                />
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={() => setPicked(null)}
                        className="flex-1 rounded-full border border-edge py-2.5 text-sm font-medium text-mist hover:text-bone"
                    >
                        Back
                    </button>
                    <button
                        type="submit"
                        disabled={amt <= 0}
                        className="flex-1 rounded-full bg-grind py-2.5 text-sm font-semibold text-ink transition hover:brightness-110 disabled:opacity-40"
                    >
                        Add
                    </button>
                </div>
            </form>
        )
    }

    return (
        <div className="space-y-3">
            <Field
                label="Search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Chicken breast…"
                autoFocus
            />
            {frequent.length > 0 && !search && (
                <div className="flex flex-wrap gap-1.5">
                    {frequent.map((f) => (
                        <button
                            key={f.id}
                            onClick={() => pick(f)}
                            className={`rounded-full border border-edge bg-raise px-3 py-1 text-xs font-medium transition ${
                                f.alcohol
                                    ? 'text-over hover:border-over/50'
                                    : 'text-mist hover:border-grind/50 hover:text-bone'
                            }`}
                        >
                            {f.alcohol ? '🍺 ' : ''}
                            {f.name}
                        </button>
                    ))}
                </div>
            )}
            <div className="max-h-64 space-y-1 overflow-y-auto">
                {filtered.map((f) => (
                    <button
                        key={f.id}
                        onClick={() => pick(f)}
                        className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left transition hover:bg-raise"
                    >
                        <span className={`font-medium ${f.alcohol ? 'text-over' : ''}`}>
                            {f.alcohol ? '🍺 ' : ''}
                            {f.name}
                        </span>
                        <span className="text-xs text-mist">
                            {f.kcal} kcal {basisLabel(f)}
                        </span>
                    </button>
                ))}
                {filtered.length === 0 && (
                    <p className="py-6 text-center text-sm text-mist">
                        {foods.length === 0
                            ? 'Nothing in your library yet — add staples in the Library tab, or use Quick add.'
                            : 'No match.'}
                    </p>
                )}
            </div>
        </div>
    )
}

function QuickAdd({ addFood, preview, onAdd, onClose }: Omit<AddFoodProps, 'foods' | 'bumpUsed'>) {
    const [f, setF] = useState({ name: '', kcal: '', protein: '', carbs: '', fat: '' })
    const [saveToLibrary, setSaveToLibrary] = useState(false)
    const [alcohol, setAlcohol] = useState(false)
    const [alcoholG, setAlcoholG] = useState('')
    const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
        setF({ ...f, [k]: e.target.value })
    const valid = Boolean(f.name.trim()) && Number(f.kcal) >= 0 && f.kcal !== ''

    const submit = () => {
        if (!valid) return
        const entry: Entry = {
            id: crypto.randomUUID(),
            name: f.name.trim(),
            amount: null,
            unit: null,
            alcohol,
            alcoholG: alcohol ? Number(alcoholG) || 0 : null,
            kcal: Number(f.kcal) || 0,
            protein: Number(f.protein) || 0,
            carbs: Number(f.carbs) || 0,
            fat: Number(f.fat) || 0,
        }
        onAdd(entry)
        if (saveToLibrary) {
            addFood({
                name: entry.name,
                unit: 'g',
                alcohol,
                alcoholG: entry.alcoholG,
                kcal: entry.kcal,
                protein: entry.protein,
                carbs: entry.carbs,
                fat: entry.fat,
                serving: null,
            })
        }
        onClose()
    }

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault()
                submit()
            }}
            className="space-y-3"
        >
            <Field label="Name" value={f.name} onChange={set('name')} placeholder="Ribeye 300g" autoFocus />
            <div className="grid grid-cols-2 gap-3">
                <Field label="Calories" type="number" inputMode="decimal" value={f.kcal} onChange={set('kcal')} />
                <Field
                    label="Protein (g)"
                    type="number"
                    inputMode="decimal"
                    value={f.protein}
                    onChange={set('protein')}
                />
                <Field
                    label="Carbs (g)"
                    type="number"
                    inputMode="decimal"
                    value={f.carbs}
                    onChange={set('carbs')}
                />
                <Field label="Fat (g)" type="number" inputMode="decimal" value={f.fat} onChange={set('fat')} />
            </div>
            {valid && (
                <MacroImpact
                    {...preview}
                    add={{
                        kcal: Number(f.kcal) || 0,
                        protein: Number(f.protein) || 0,
                        carbs: Number(f.carbs) || 0,
                        fat: Number(f.fat) || 0,
                    }}
                />
            )}
            <label className="flex items-center gap-2 text-sm text-mist">
                <input
                    type="checkbox"
                    checked={alcohol}
                    onChange={(e) => setAlcohol(e.target.checked)}
                    className="size-4 accent-(--color-over)"
                />
                🍺 Alcohol <span className="text-xs text-over">(logs in red, no hiding)</span>
            </label>
            {alcohol && (
                <Field
                    label="Alcohol (g)"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    value={alcoholG}
                    onChange={(e) => setAlcoholG(e.target.value)}
                    placeholder="e.g. 28"
                />
            )}
            <label className="flex items-center gap-2 text-sm text-mist">
                <input
                    type="checkbox"
                    checked={saveToLibrary}
                    onChange={(e) => setSaveToLibrary(e.target.checked)}
                    className="size-4 accent-(--color-grind)"
                />
                Also save to my foods (as per-100g values)
            </label>
            <button
                type="submit"
                disabled={!valid}
                className="w-full rounded-full bg-grind py-2.5 text-sm font-semibold text-ink transition hover:brightness-110 disabled:opacity-40"
            >
                Add to log
            </button>
        </form>
    )
}
