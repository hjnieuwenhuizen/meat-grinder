import { db } from '../firebase.js'

export const foodsPayload = async (uid: string, query: string) => {
    // shared library first; legacy personal foods merged in for accounts that
    // haven't opened the app since the library went global
    const [shared, legacy] = await Promise.all([
        db.collection('foods').orderBy('name').get(),
        db.collection(`users/${uid}/foods`).orderBy('name').get(),
    ])
    const seen = new Set(shared.docs.map((d) => d.id))
    const snap = { docs: [...shared.docs, ...legacy.docs.filter((d) => !seen.has(d.id))] }
    const q = query.toLowerCase()
    return snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((f) =>
            String((f as { name?: unknown }).name ?? '')
                .toLowerCase()
                .includes(q),
        )
        .slice(0, 30)
}

const UNITS = ['g', 'ml', 'scoop', 'unit']

// whitelist + coerce; `partial` skips fields that weren't provided
const sanitizeFood = (input: Record<string, unknown>, partial = false) => {
    const out: Record<string, unknown> = {}
    const has = (k: string) => input[k] !== undefined
    if (has('name')) out.name = String(input.name).trim().slice(0, 100)
    if (has('unit')) out.unit = UNITS.includes(String(input.unit)) ? String(input.unit) : 'g'
    for (const k of ['kcal', 'protein', 'carbs', 'fat'] as const) {
        if (has(k)) out[k] = Math.max(0, Number(input[k]) || 0)
    }
    if (has('serving')) out.serving = Number(input.serving) > 0 ? Number(input.serving) : null
    if (has('alcohol')) out.alcohol = Boolean(input.alcohol)
    if (has('alcoholG')) out.alcoholG = Number(input.alcoholG) > 0 ? Number(input.alcoholG) : null
    if (!partial) {
        if (!out.name) throw new Error('name is required')
        if (out.kcal === undefined) throw new Error('kcal is required')
        out.unit = out.unit ?? 'g'
        out.protein = out.protein ?? 0
        out.carbs = out.carbs ?? 0
        out.fat = out.fat ?? 0
        out.serving = out.serving ?? null
        out.alcohol = out.alcohol ?? false
        out.alcoholG = out.alcoholG ?? null
    }
    return out
}

export const foodCreate = async (uid: string, input: Record<string, unknown>) => {
    const food = sanitizeFood(input)
    const ref = db.collection('foods').doc()
    await ref.set(food)
    return { ok: true, id: ref.id, food }
}

export const foodUpdate = async (uid: string, id: string, input: Record<string, unknown>) => {
    let ref = db.doc(`foods/${id}`)
    if (!(await ref.get()).exists && (await db.doc(`users/${uid}/foods/${id}`).get()).exists)
        ref = db.doc(`users/${uid}/foods/${id}`)
    if (!(await ref.get()).exists) throw new Error(`No food with id ${id}`)
    const changes = sanitizeFood(input, true)
    if (!Object.keys(changes).length) throw new Error('No valid fields to update')
    await ref.update(changes)
    return { ok: true, id, changes }
}

interface LibFood {
    id: string
    name?: string
    unit?: string
    kcal?: number
    protein?: number
    carbs?: number
    fat?: number
    alcohol?: boolean
    alcoholG?: number | null
    serving?: number | null
    used?: number
    lastUsed?: number
}

const allFoods = async (uid: string): Promise<LibFood[]> => {
    const [shared, legacy] = await Promise.all([
        db.collection('foods').get(),
        db.collection(`users/${uid}/foods`).get(),
    ])
    const seen = new Set(shared.docs.map((d) => d.id))
    return [...shared.docs, ...legacy.docs.filter((d) => !seen.has(d.id))].map((d) => ({
        id: d.id,
        ...(d.data() as Omit<LibFood, 'id'>),
    }))
}

const normName = (s: string) =>
    s
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()

export const libraryAudit = async (uid: string) => {
    const foods = await allFoods(uid)
    const rows = foods.map((f) => {
        const expected = Math.round(
            4 * (f.protein ?? 0) + 4 * (f.carbs ?? 0) + 9 * (f.fat ?? 0) + 7 * (f.alcoholG ?? 0),
        )
        const kcal = f.kcal ?? 0
        const drift = kcal - expected
        return {
            ...f,
            basis: ['scoop', 'unit'].includes(f.unit ?? 'g') ? `per 1 ${f.unit}` : `per 100${f.unit ?? 'g'}`,
            kcalFromMacros: expected,
            kcalDrift: drift,
            flags: [
                Math.abs(drift) > Math.max(25, kcal * 0.15) ? 'MACRO_MISMATCH' : null,
                kcal <= 0 ? 'ZERO_KCAL' : null,
                (f.protein ?? 0) + (f.carbs ?? 0) + (f.fat ?? 0) === 0 && kcal > 0 && !f.alcohol
                    ? 'NO_MACROS'
                    : null,
            ].filter(Boolean),
        }
    })
    // duplicate candidates: identical normalized names, or one containing the other
    const groups: string[][] = []
    const grouped = new Set<string>()
    for (let i = 0; i < rows.length; i++) {
        if (grouped.has(rows[i].id)) continue
        const a = normName(String(rows[i].name ?? ''))
        const g = [rows[i].id]
        for (let j = i + 1; j < rows.length; j++) {
            const b = normName(String(rows[j].name ?? ''))
            if (a && b && (a === b || (a.length > 4 && b.length > 4 && (a.includes(b) || b.includes(a))))) {
                g.push(rows[j].id)
                grouped.add(rows[j].id)
            }
        }
        if (g.length > 1) groups.push(g)
    }
    const recipes = (await db.collection('recipes').get()).docs.map((d) => {
        const r = d.data() as {
            name?: string
            portions?: number
            sections?: { ingredients?: { kcal?: number | null }[] }[]
        }
        const ings = (r.sections ?? []).flatMap((x) => x.ingredients ?? [])
        return {
            id: d.id,
            name: r.name,
            portions: r.portions,
            ingredients: ings.length,
            ingredientsMissingMacros: ings.filter((x) => x.kcal == null).length,
        }
    })
    return {
        guidance:
            'Verify branded items against label knowledge and flag anything implausible. Present the full cleanup plan (macro corrections, duplicate merges, deletes) to the USER and only call libraryApply after they explicitly confirm. Merges/deletes never touch diaries. retrofitDiaries=true additionally rewrites diary entries logged from a corrected food (exact name match, rescaled by amount) across ALL users — say so when confirming.',
        foods: rows,
        duplicateGroups: groups,
        recipes,
    }
}

export interface LibraryApplyBody {
    updates?: ({ id: string } & Record<string, unknown>)[]
    merges?: { keepId: string; removeIds: string[] }[]
    deletes?: string[]
    retrofitDiaries?: boolean
}

export const libraryApply = async (uid: string, body: LibraryApplyBody) => {
    const foods = await allFoods(uid)
    const byId = new Map(foods.map((f) => [f.id, f]))
    // an edited/removed food may still live only in a legacy personal lane
    const resolveRef = async (id: string) => {
        const shared = db.doc(`foods/${id}`)
        if ((await shared.get()).exists) return shared
        const legacy = db.doc(`users/${uid}/foods/${id}`)
        if ((await legacy.get()).exists) return legacy
        return null
    }

    const corrections: { oldName: string; food: LibFood }[] = []
    let updated = 0
    for (const u of body.updates ?? []) {
        const before = byId.get(u.id)
        const ref = before ? await resolveRef(u.id) : null
        if (!before || !ref) continue
        const changes = sanitizeFood(u, true)
        if (!Object.keys(changes).length) continue
        await ref.update(changes)
        updated++
        const macroChanged = ['kcal', 'protein', 'carbs', 'fat', 'alcoholG'].some((k) => k in changes)
        if (body.retrofitDiaries && macroChanged) {
            corrections.push({ oldName: String(before.name ?? ''), food: { ...before, ...changes } })
        }
    }

    let deleted = 0
    const removeIds = [
        ...(body.deletes ?? []),
        ...(body.merges ?? []).flatMap((m) => m.removeIds.filter((r) => r !== m.keepId)),
    ]
    for (const id of removeIds) {
        const ref = await resolveRef(id)
        if (ref) {
            await ref.delete()
            deleted++
        }
    }

    // retro-correct diary entries logged from corrected foods — matched by the
    // food's exact name, rescaled from the logged amount. Goal snapshots,
    // workouts and everything else on each day stay untouched.
    let entriesRewritten = 0
    const daysTouched = new Set<string>()
    const usersTouched = new Set<string>()
    if (corrections.length) {
        const daySnaps = await db.collectionGroup('days').get()
        for (const d of daySnaps.docs) {
            const data = d.data() as { entries?: Record<string, unknown>[] }
            if (!data.entries?.length) continue
            let changed = false
            const entries = data.entries.map((e) => {
                const c = corrections.find((x) => x.oldName && x.oldName === e.name)
                if (!c) return e
                const f = c.food
                const per1 = ['scoop', 'unit'].includes(f.unit ?? 'g')
                const qty = Number(e.amount ?? e.grams ?? (per1 ? 1 : NaN))
                if (!Number.isFinite(qty) || qty <= 0) return e
                const factor = per1 ? qty : qty / 100
                changed = true
                entriesRewritten++
                return {
                    ...e,
                    ...(f.name && f.name !== e.name ? { name: f.name } : {}),
                    kcal: Math.round((f.kcal ?? 0) * factor),
                    protein: Math.round((f.protein ?? 0) * factor * 10) / 10,
                    carbs: Math.round((f.carbs ?? 0) * factor * 10) / 10,
                    fat: Math.round((f.fat ?? 0) * factor * 10) / 10,
                    ...(f.alcoholG != null ? { alcoholG: Math.round(f.alcoholG * factor * 10) / 10 } : {}),
                }
            })
            if (changed) {
                await d.ref.update({ entries })
                daysTouched.add(d.ref.path)
                usersTouched.add(d.ref.path.split('/')[1])
            }
        }
    }

    return {
        ok: true,
        updated,
        deleted,
        entriesRewritten,
        daysTouched: daysTouched.size,
        usersTouched: usersTouched.size,
        note:
            corrections.length && !entriesRewritten
                ? 'No diary entries matched the corrected food names — nothing retro-corrected.'
                : undefined,
    }
}
