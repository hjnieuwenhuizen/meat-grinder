import { itemId } from './ownership.js'
import { FieldValue } from 'firebase-admin/firestore'
import { db } from '../firebase.js'
import * as crypto from 'crypto'
import { DATE_RX, MEAL_IDS, slotForNow, localDateKey } from './dates.js'
import { type Entry, type DayDoc, totalsOf, round, loadSettings, stampGoals, fueledGoal } from './day.js'

export interface LogFoodInput {
    foodId?: string
    amount?: number
    name?: string
    kcal?: number
    protein?: number
    carbs?: number
    fat?: number
    alcohol?: boolean
    alcoholG?: number
    meal?: string
    date?: string
}

export const logFood = async (uid: string, input: LogFoodInput) => {
    const date = input.date && DATE_RX.test(input.date) ? input.date : localDateKey()
    const meal = input.meal && MEAL_IDS.includes(input.meal) ? input.meal : slotForNow()

    let entry: Entry & {
        id: string
        amount: number | null
        unit: string | null
        meal: string
        alcoholG: number | null
    }

    if (input.foodId) {
        itemId(input.foodId)
        let snap = await db.doc(`foods/${input.foodId}`).get()
        if (!snap.exists) snap = await db.doc(`users/${uid}/foods/${input.foodId}`).get()
        if (!snap.exists) throw new Error(`No library food with id ${input.foodId} — use searchFoods first`)
        const food = snap.data() as {
            name: string
            unit?: string
            serving?: number | null
            kcal: number
            protein: number
            carbs: number
            fat: number
            alcohol?: boolean
            alcoholG?: number | null
            used?: number
        }
        const per100 = !food.unit || food.unit === 'g' || food.unit === 'ml'
        const amount = input.amount && input.amount > 0 ? input.amount : per100 ? (food.serving ?? 100) : 1
        const scale = per100 ? amount / 100 : amount
        entry = {
            id: crypto.randomUUID(),
            name: food.name,
            amount,
            unit: food.unit ?? 'g',
            meal,
            alcohol: Boolean(food.alcohol),
            alcoholG: food.alcohol && food.alcoholG ? Math.round(food.alcoholG * scale * 10) / 10 : null,
            kcal: food.kcal * scale,
            protein: food.protein * scale,
            carbs: food.carbs * scale,
            fat: food.fat * scale,
        }
        await snap.ref.update({ used: FieldValue.increment(1), lastUsed: Date.now() })
    } else {
        if (!input.name?.trim()) throw new Error('Provide foodId (library) or name + kcal (one-off)')
        if (input.kcal === undefined) throw new Error('kcal is required for a one-off food')
        entry = {
            id: crypto.randomUUID(),
            name: input.name.trim().slice(0, 100),
            amount: input.amount && input.amount > 0 ? input.amount : null,
            unit: input.amount && input.amount > 0 ? 'g' : null,
            meal,
            alcohol: Boolean(input.alcohol),
            alcoholG: input.alcohol && input.alcoholG ? Math.max(0, input.alcoholG) : null,
            kcal: Math.max(0, Number(input.kcal) || 0),
            protein: Math.max(0, Number(input.protein) || 0),
            carbs: Math.max(0, Number(input.carbs) || 0),
            fat: Math.max(0, Number(input.fat) || 0),
        }
    }

    const dayRef = db.doc(`users/${uid}/days/${date}`)
    const daySnap = await dayRef.get()
    const day: DayDoc = { training: false, entries: [], workouts: [], ...(daySnap.data() as Partial<DayDoc>) }
    day.entries = [...day.entries, entry]
    const settings = await loadSettings(uid)
    stampGoals(day, settings as Record<string, unknown>)
    await dayRef.set(day)

    const goal = fueledGoal(day, settings as Record<string, unknown>).goal ?? undefined
    const totals = round(totalsOf(day.entries))

    return {
        ok: true,
        date,
        logged: { ...entry, ...round(entry) },
        totals,
        goal: goal ?? null,
        remaining: goal
            ? round({
                  kcal: goal.kcal - totals.kcal,
                  protein: goal.protein - totals.protein,
                  carbs: goal.carbs - totals.carbs,
                  fat: goal.fat - totals.fat,
              })
            : null,
    }
}

const budgetAfter = async (uid: string, day: DayDoc) => {
    const settings = await loadSettings(uid)
    const goal = fueledGoal(day, settings as Record<string, unknown>).goal ?? undefined
    const totals = round(totalsOf(day.entries))
    return {
        totals,
        goal: goal ?? null,
        remaining: goal
            ? round({
                  kcal: goal.kcal - totals.kcal,
                  protein: goal.protein - totals.protein,
                  carbs: goal.carbs - totals.carbs,
                  fat: goal.fat - totals.fat,
              })
            : null,
    }
}

export interface EntryChanges {
    name?: string
    amount?: number
    kcal?: number
    protein?: number
    carbs?: number
    fat?: number
    meal?: string
    alcohol?: boolean
    alcoholG?: number
}

export const entryUpdate = async (uid: string, date: string, entryId: string, changes: EntryChanges) => {
    const dayRef = db.doc(`users/${uid}/days/${date}`)
    const snap = await dayRef.get()
    const day: DayDoc = { training: false, entries: [], workouts: [], ...(snap.data() as Partial<DayDoc>) }
    const idx = day.entries.findIndex((e) => (e as { id?: string }).id === entryId)
    if (idx < 0) throw new Error(`No entry ${entryId} on ${date} — check ids via getDay`)

    const e = day.entries[idx] as Entry & { id: string; grams?: number | null }
    const next = { ...e }
    const macroKeys = ['kcal', 'protein', 'carbs', 'fat'] as const
    const hasExplicitMacros = macroKeys.some((k) => changes[k] !== undefined)

    if (changes.name?.trim()) next.name = changes.name.trim().slice(0, 100)
    if (changes.meal && MEAL_IDS.includes(changes.meal)) next.meal = changes.meal

    // amount-only change on a measured entry rescales macros, like the app
    if (changes.amount !== undefined && changes.amount > 0) {
        const a0 = e.amount ?? e.grams
        if (a0 && a0 > 0 && !hasExplicitMacros) {
            const scale = changes.amount / a0
            for (const k of macroKeys) next[k] = (e[k] ?? 0) * scale
            if (e.alcoholG) next.alcoholG = Math.round(e.alcoholG * scale * 10) / 10
        }
        next.amount = changes.amount
        next.grams = null
    }
    for (const k of macroKeys) {
        if (changes[k] !== undefined) next[k] = Math.max(0, Number(changes[k]) || 0)
    }
    if (changes.alcohol !== undefined) next.alcohol = Boolean(changes.alcohol)
    if (changes.alcoholG !== undefined) next.alcoholG = Math.max(0, Number(changes.alcoholG) || 0) || null

    day.entries = day.entries.map((x, i) => (i === idx ? next : x))
    stampGoals(day, await loadSettings(uid))
    await dayRef.set(day)
    return { ok: true, date, entry: { ...next, ...round(next) }, ...(await budgetAfter(uid, day)) }
}

export const entryDelete = async (uid: string, date: string, entryId: string) => {
    const dayRef = db.doc(`users/${uid}/days/${date}`)
    const snap = await dayRef.get()
    const day: DayDoc = { training: false, entries: [], workouts: [], ...(snap.data() as Partial<DayDoc>) }
    const before = day.entries.length
    const removed = day.entries.find((e) => (e as { id?: string }).id === entryId)
    day.entries = day.entries.filter((e) => (e as { id?: string }).id !== entryId)
    if (day.entries.length === before) throw new Error(`No entry ${entryId} on ${date} — check ids via getDay`)
    stampGoals(day, await loadSettings(uid))
    await dayRef.set(day)
    return {
        ok: true,
        date,
        deleted: removed ? { name: removed.name, ...round(removed) } : null,
        ...(await budgetAfter(uid, day)),
    }
}

export const logBody = async (
    uid: string,
    date: string,
    input: { weightKg: number; bodyFatPct?: number | null; muscleKg?: number | null },
) => {
    const w = Number(input.weightKg)
    if (!(w >= 30 && w <= 300)) throw new Error('weightKg must be between 30 and 300')
    const body = {
        weightKg: Math.round(w * 10) / 10,
        bodyFatPct:
            Number(input.bodyFatPct) > 0 && Number(input.bodyFatPct) < 75
                ? Math.round(Number(input.bodyFatPct) * 10) / 10
                : null,
        muscleKg:
            Number(input.muscleKg) > 0 && Number(input.muscleKg) < 100
                ? Math.round(Number(input.muscleKg) * 10) / 10
                : null,
    }
    const dayRef = db.doc(`users/${uid}/days/${date}`)
    const snap = await dayRef.get()
    const day: DayDoc = { training: false, entries: [], workouts: [], ...(snap.data() as Partial<DayDoc>) }
    day.body = body
    const settings = await loadSettings(uid)
    stampGoals(day, settings as Record<string, unknown>)
    await dayRef.set(day)
    const profile = (settings as { profile?: { weightKg?: number } }).profile
    if (profile && Math.abs((profile.weightKg ?? 0) - body.weightKg) > 0.05) {
        await db
            .doc(`users/${uid}/meta/settings`)
            .set({ ...settings, profile: { ...profile, weightKg: body.weightKg } })
    }
    return { ok: true, date, body }
}
