import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { itemId, ownedItem } from './ownership.js'
import { db, REGION } from '../firebase.js'
import * as crypto from 'crypto'
import { type Macros, round } from './day.js'
import { type LogFoodInput, logFood } from './diary.js'

interface RecipeIngredient {
    id: string
    name: string
    qty: number
    unit: string
    kcal?: number | null
    protein?: number | null
    carbs?: number | null
    fat?: number | null
    optional?: boolean
}
interface RecipeSection {
    id: string
    title: string
    ingredients: RecipeIngredient[]
    method: string
}

const rnum = (v: unknown): number | null => {
    if (v == null) return null
    const n = Number(v)
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : null
}

// mirror of src/lib/recipes.ts sanitizeRecipe — keep in sync
const sanitizeRecipe = (input: Record<string, unknown>) => {
    const name = String(input.name ?? '')
        .trim()
        .slice(0, 120)
    if (!name) throw new Error('Recipe needs a name')
    const rawSections = Array.isArray(input.sections) ? input.sections : []
    if (!rawSections.length) throw new Error('Recipe needs at least one section')
    const sections: RecipeSection[] = rawSections.slice(0, 12).map((sec) => {
        const so = sec as Record<string, unknown>
        return {
            id: crypto.randomUUID(),
            title:
                String(so.title ?? '')
                    .trim()
                    .slice(0, 120) || 'Recipe',
            method: String(so.method ?? '')
                .trim()
                .slice(0, 8000),
            ingredients: (Array.isArray(so.ingredients) ? so.ingredients : [])
                .slice(0, 60)
                .map((ing) => {
                    const io = ing as Record<string, unknown>
                    return {
                        id: crypto.randomUUID(),
                        name: String(io.name ?? '')
                            .trim()
                            .slice(0, 120),
                        qty: Math.min(100000, Math.max(0, Number(io.qty) || 0)),
                        unit:
                            String(io.unit ?? '')
                                .trim()
                                .slice(0, 20) || 'unit',
                        kcal: rnum(io.kcal),
                        protein: rnum(io.protein),
                        carbs: rnum(io.carbs),
                        fat: rnum(io.fat),
                        ...(io.optional ? { optional: true } : {}),
                    }
                })
                .filter((i) => i.name),
        }
    })
    return {
        name,
        emoji: input.emoji ? String(input.emoji).slice(0, 8) : null,
        portions: Math.min(64, Math.max(1, Math.round(Number(input.portions) || 1))),
        // weighed cooked batch — unlocks logging by grams; estimated from ingredients when absent
        batchGrams: Number(input.batchGrams) > 0 ? Math.min(1000000, Math.round(Number(input.batchGrams))) : null,
        sections,
        notes: input.notes ? String(input.notes).slice(0, 2000) : null,
    }
}

const GRAMS_PER_UNIT: Record<string, number> = {
    g: 1,
    gram: 1,
    grams: 1,
    ml: 1,
    kg: 1000,
    l: 1000,
    litre: 1000,
    liter: 1000,
}
const estimatedBatchGrams = (sections: RecipeSection[]): number =>
    Math.round(
        sections.reduce(
            (g, s) =>
                g +
                s.ingredients.reduce(
                    (x, i) =>
                        x +
                        (GRAMS_PER_UNIT[
                            String(i.unit ?? '')
                                .trim()
                                .toLowerCase()
                        ] ?? 0) *
                            (i.qty ?? 0),
                    0,
                ),
            0,
        ),
    )

const recipeTotals = (sections: RecipeSection[]): Macros =>
    sections.reduce(
        (t, s) => {
            for (const i of s.ingredients) {
                t.kcal += i.kcal ?? 0
                t.protein += i.protein ?? 0
                t.carbs += i.carbs ?? 0
                t.fat += i.fat ?? 0
            }
            return t
        },
        { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    )

export const recipesPayload = async (uid: string, q: string) => {
    const [shared, legacy] = await Promise.all([
        db.collection('recipes').orderBy('name').get(),
        db.collection(`users/${uid}/recipes`).orderBy('name').get(),
    ])
    const seen = new Set(shared.docs.map((d) => d.id))
    const snap = { docs: [...shared.docs, ...legacy.docs.filter((d) => !seen.has(d.id))] }
    return snap.docs
        .map((d) => {
            const r = d.data() as {
                name: string
                emoji?: string | null
                portions: number
                batchGrams?: number | null
                sections: RecipeSection[]
            }
            const totals = round(recipeTotals(r.sections ?? []))
            const est = estimatedBatchGrams(r.sections ?? [])
            const batch = r.batchGrams ?? est
            return {
                id: d.id,
                name: r.name,
                emoji: r.emoji ?? null,
                portions: r.portions,
                batchGrams: batch || null,
                batchGramsSource: r.batchGrams ? 'weighed' : est ? 'estimated from ingredients' : null,
                per100g:
                    batch > 0
                        ? round({
                              kcal: (totals.kcal / batch) * 100,
                              protein: (totals.protein / batch) * 100,
                              carbs: (totals.carbs / batch) * 100,
                              fat: (totals.fat / batch) * 100,
                          })
                        : null,
                wholeDish: totals,
                perPortion: round({
                    kcal: totals.kcal / Math.max(1, r.portions),
                    protein: totals.protein / Math.max(1, r.portions),
                    carbs: totals.carbs / Math.max(1, r.portions),
                    fat: totals.fat / Math.max(1, r.portions),
                }),
                ingredientsMissingMacros: (r.sections ?? []).reduce(
                    (n, sct) => n + sct.ingredients.filter((i) => i.kcal == null).length,
                    0,
                ),
            }
        })
        .filter((r) => r.name.toLowerCase().includes(q.toLowerCase()))
        .slice(0, 30)
}

export const recipeGet = async (uid: string, id: string) => {
    itemId(id)
    let snap = await db.doc(`recipes/${id}`).get()
    if (!snap.exists) snap = await db.doc(`users/${uid}/recipes/${id}`).get()
    if (!snap.exists) throw new Error(`No recipe with id ${id} — use searchRecipes first`)
    return { id: snap.id, ...snap.data() }
}

export const recipeCreate = async (uid: string, input: Record<string, unknown>) => {
    const data = sanitizeRecipe(input)
    const ref = db.collection('recipes').doc()
    await ref.create({ ...data, ownerId: uid, createdAt: Date.now(), updatedAt: Date.now() })
    return { ok: true, id: ref.id, recipe: data }
}

export const recipeUpdate = async (uid: string, id: string, input: Record<string, unknown>) => {
    const snap = await ownedItem(uid, 'recipes', id)
    const data = sanitizeRecipe({ ...snap.data(), ...input })
    await snap.ref.update({ ...data, updatedAt: Date.now() }, { lastUpdateTime: snap.updateTime })
    return { ok: true, id, recipe: data }
}

export const saveRecipe = onCall({ region: REGION }, async (req) => {
    if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
    const uid = req.auth.uid
    const { id, recipe, legacyId } = req.data ?? {}
    if (legacyId !== undefined) {
        const ref = db.collection('recipes').doc(itemId(legacyId))
        await db.runTransaction(async (tx) => {
            if ((await tx.get(ref)).exists) return
            const legacy = await tx.get(db.doc(`users/${uid}/recipes/${ref.id}`))
            if (!legacy.exists) throw new HttpsError('not-found', 'Recipe not found.')
            tx.create(ref, {
                ...sanitizeRecipe(legacy.data() ?? {}),
                ownerId: uid,
                createdAt: legacy.get('createdAt') ?? Date.now(),
                updatedAt: Date.now(),
            })
        })
        return { id: ref.id }
    }
    if (!recipe || typeof recipe !== 'object' || Array.isArray(recipe)) {
        throw new HttpsError('invalid-argument', 'Recipe required.')
    }
    return id === undefined ? recipeCreate(uid, recipe) : recipeUpdate(uid, itemId(id), recipe)
})

/** log a recipe by portions OR grams — macros from the dish totals */
export const logRecipe = async (
    uid: string,
    input: { recipeId: string; portions?: number; grams?: number; date?: string; meal?: string },
) => {
    const r = (await recipeGet(uid, input.recipeId)) as unknown as {
        name: string
        portions: number
        batchGrams?: number | null
        sections: RecipeSection[]
    }
    const totals = recipeTotals(r.sections ?? [])
    if (totals.kcal <= 0)
        throw new Error('Recipe has no ingredient macros yet — fill them in with updateRecipe first')
    let f: number
    let label: string
    let amount: number
    let unit: string
    if (input.grams && input.grams > 0) {
        const batch = r.batchGrams ?? estimatedBatchGrams(r.sections ?? [])
        if (!(batch > 0))
            throw new Error(
                'Recipe has no batch weight and no gram/ml ingredients to estimate one — set batchGrams via updateRecipe',
            )
        f = input.grams / batch
        label = `${Math.round(input.grams)} g`
        amount = Math.round(input.grams)
        unit = 'g'
    } else {
        const p = input.portions && input.portions > 0 ? input.portions : 1
        f = p / Math.max(1, r.portions)
        label = `${p} portion${p === 1 ? '' : 's'}`
        amount = p
        unit = 'unit'
    }
    const res = await logFood(uid, {
        name: `${r.name} (${label})`,
        kcal: Math.round(totals.kcal * f),
        protein: Math.round(totals.protein * f * 10) / 10,
        carbs: Math.round(totals.carbs * f * 10) / 10,
        fat: Math.round(totals.fat * f * 10) / 10,
        meal: input.meal,
        date: input.date,
    } as LogFoodInput)
    return { ...res, logged: { recipe: r.name, label, amount, unit } }
}
