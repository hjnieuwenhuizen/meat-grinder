import { ownedItem } from './ownership.js'
import { editedMetrics } from '../workoutMetrics.js'
import { db } from '../firebase.js'
import * as crypto from 'crypto'
import { DATE_RX, MEAL_IDS, slotForNow, localDateKey } from './dates.js'
import { FieldValue, FieldPath } from 'firebase-admin/firestore'
import { pickGarminShell, mergedName, type MergeWorkout } from '../merge.js'
import { type DayDoc, loadSettings, stampGoals } from './day.js'

interface SetInput {
    exercise: string
    weightKg?: number
    reps?: number
    warmup?: boolean
    toFailure?: boolean
    setType?: string
    parentSetId?: string
    loadType?: string
    assistanceKg?: number
    equipment?: string
    loadPerHand?: boolean
    groupId?: string
    groupType?: string
    round?: number
    rir?: number
    rpe?: number
    tempo?: string
    note?: string
}

const SET_TYPES = ['warmup', 'working', 'drop', 'backoff']
const LOAD_TYPES = ['external', 'bodyweight', 'assistance']
const EQUIPMENT = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'other']
const GROUP_TYPES = ['superset', 'tri-set', 'giant-set', 'circuit']

type CleanSet = ReturnType<typeof sanitizeSets>[number]

// external load moved in one set — warm-ups and bodyweight/assisted sets
// contribute 0 tonnage (assistance is help, not load); per-hand counts both
const setLoadKg = (s: {
    warmup?: boolean | null
    setType?: string | null
    loadType?: string | null
    weightKg?: number | null
    loadPerHand?: boolean | null
    reps?: number | null
}): number => {
    if (s.warmup || s.setType === 'warmup') return 0
    if (s.loadType === 'bodyweight' || s.loadType === 'assistance') return 0
    return (s.weightKg ?? 0) * (s.loadPerHand ? 2 : 1) * (s.reps ?? 0)
}

const setLabel = (s: {
    loadType?: string | null
    assistanceKg?: number | null
    weightKg?: number | null
    loadPerHand?: boolean | null
    reps?: number | null
}): string =>
    s.loadType === 'assistance'
        ? `asst ${s.assistanceKg ?? '?'}kg×${s.reps ?? '?'}`
        : s.loadType === 'bodyweight' || (!s.weightKg && !s.assistanceKg)
          ? `bw×${s.reps ?? '?'}`
          : `${s.weightKg}kg${s.loadPerHand ? '/hand' : ''}×${s.reps ?? '?'}`
export interface LogSetsInput {
    date?: string
    type?: string
    sets: SetInput[]
}

const sanitizeSets = (sets: SetInput[]) =>
    (sets ?? [])
        .filter((x) => String(x.exercise ?? '').trim())
        .slice(0, 80)
        .map((x) => {
            const setType = SET_TYPES.includes(x.setType ?? '') ? x.setType! : null
            return {
                id: crypto.randomUUID(),
                exercise: String(x.exercise).trim().slice(0, 60),
                weightKg: Number(x.weightKg) > 0 ? Number(x.weightKg) : null,
                reps: Math.round(Number(x.reps)) > 0 ? Math.round(Number(x.reps)) : null,
                // warmup flag and setType stay in lockstep so old clients keep working
                warmup: x.warmup || setType === 'warmup' ? true : null,
                toFailure: x.toFailure ? true : null,
                setType: setType ?? (x.warmup ? 'warmup' : null),
                parentSetId: x.parentSetId ? String(x.parentSetId).slice(0, 40) : null,
                loadType: LOAD_TYPES.includes(x.loadType ?? '') ? x.loadType! : null,
                assistanceKg: Number(x.assistanceKg) > 0 ? Number(x.assistanceKg) : null,
                equipment: EQUIPMENT.includes(x.equipment ?? '') ? x.equipment! : null,
                loadPerHand: x.loadPerHand ? true : null,
                groupId: x.groupId ? String(x.groupId).slice(0, 40) : null,
                groupType: GROUP_TYPES.includes(x.groupType ?? '') ? x.groupType! : null,
                round: Math.round(Number(x.round)) > 0 ? Math.round(Number(x.round)) : null,
                rir: x.rir != null && Number(x.rir) >= 0 && Number(x.rir) <= 10 ? Number(x.rir) : null,
                rpe: x.rpe != null && Number(x.rpe) >= 1 && Number(x.rpe) <= 10 ? Number(x.rpe) : null,
                tempo: x.tempo ? String(x.tempo).slice(0, 30) : null,
                note: x.note ? String(x.note).slice(0, 200) : null,
            }
        })

const exerciseSlug = (name: string): string =>
    name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
        .slice(0, 60)

// self-building shared exercise library — mirrors the client's bumpExercises.
// First spelling becomes canonical; later saves only bump frecency.
const bumpExercises = async (uid: string, names: string[]) => {
    const unique = [...new Set(names.map((n) => n.trim()).filter(Boolean))]
    await Promise.all(
        unique.map(async (name) => {
            const id = exerciseSlug(name)
            if (!id) return
            const ref = db.collection('exercises').doc(id)
            await db.runTransaction(async (tx) => {
                if ((await tx.get(ref)).exists) {
                    tx.update(ref, { used: FieldValue.increment(1), lastUsed: Date.now() })
                } else {
                    tx.create(ref, { name: name.slice(0, 120), ownerId: uid, used: 1, lastUsed: Date.now() })
                }
            })
        }),
    )
}

// converge typed names on the library's spelling (names AND aliases) so
// history groups cleanly — and report how each name resolved
interface ExerciseResolution {
    input: string
    resolved: string
    status: 'matched' | 'alias' | 'created'
}
const canonicalizeSets = async <T extends { exercise: string }>(
    sets: T[],
): Promise<{ sets: T[]; resolutions: ExerciseResolution[] }> => {
    const snap = await db.collection('exercises').get()
    const byName = new Map<string, string>()
    const byAlias = new Map<string, string>()
    snap.docs.forEach((d) => {
        const data = d.data() as { name?: string; aliases?: string[] }
        if (data.name) byName.set(d.id, data.name)
        for (const a of data.aliases ?? []) if (data.name) byAlias.set(exerciseSlug(a), data.name)
    })
    const resolutions = new Map<string, ExerciseResolution>()
    const out = sets.map((x) => {
        const slug = exerciseSlug(x.exercise)
        const named = byName.get(slug)
        const aliased = byAlias.get(slug)
        const resolved = named ?? aliased ?? x.exercise.trim()
        resolutions.set(x.exercise, {
            input: x.exercise,
            resolved,
            status: named ? 'matched' : aliased ? 'alias' : 'created',
        })
        return { ...x, exercise: resolved }
    })
    return { sets: out, resolutions: [...resolutions.values()] }
}

export const exercisesPayload = async (query: string) => {
    const snap = await db.collection('exercises').get()
    const q = query.toLowerCase()
    return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as { name?: string; used?: number; lastUsed?: number }) }))
        .filter((e) =>
            String(e.name ?? '')
                .toLowerCase()
                .includes(q),
        )
        .sort((a, b) => (b.used ?? 0) - (a.used ?? 0))
        .slice(0, 100)
}

type StoredSet = {
    exercise?: string
    weightKg?: number | null
    reps?: number | null
    warmup?: boolean | null
    setType?: string | null
    loadType?: string | null
    assistanceKg?: number | null
    loadPerHand?: boolean | null
    rir?: number | null
    rpe?: number | null
}

const bestSetOf = (sets: StoredSet[]): StoredSet | null => {
    let best: StoredSet | null = null
    for (const x of sets) {
        if (x.warmup || x.setType === 'warmup') continue
        if (!best) {
            best = x
            continue
        }
        if (x.loadType === 'assistance') {
            // less assistance = stronger; tie-break on reps
            const b = best.assistanceKg ?? Infinity
            const c = x.assistanceKg ?? Infinity
            if (c < b || (c === b && (x.reps ?? 0) > (best.reps ?? 0))) best = x
        } else {
            const b = (best.weightKg ?? 0) * (best.loadPerHand ? 2 : 1)
            const c = (x.weightKg ?? 0) * (x.loadPerHand ? 2 : 1)
            if (c > b || (c === b && (x.reps ?? 0) > (best.reps ?? 0))) best = x
        }
    }
    return best
}

/** most recent earlier session per exercise: date, best set, working volume */
const previousPerformance = async (uid: string, beforeDate: string, exercises: string[]) => {
    if (!exercises.length) return []
    // ascending range on document ids (yyyy-mm-dd) uses Firestore's built-in
    // index — orderBy(__name__, 'desc') would demand a custom one
    const sinceDate = new Date(`${beforeDate}T12:00:00`)
    sinceDate.setDate(sinceDate.getDate() - 90)
    const since = `${sinceDate.getFullYear()}-${String(sinceDate.getMonth() + 1).padStart(2, '0')}-${String(sinceDate.getDate()).padStart(2, '0')}`
    const snap = await db
        .collection(`users/${uid}/days`)
        .where(FieldPath.documentId(), '>=', since)
        .where(FieldPath.documentId(), '<', beforeDate)
        .get()
    const docs = [...snap.docs].sort((a, b) => b.id.localeCompare(a.id))
    const out: Record<string, unknown>[] = []
    const wanted = new Set(exercises)
    for (const d of docs) {
        if (!wanted.size) break
        const workouts = ((d.data() as Partial<DayDoc>).workouts ?? []) as { sets?: StoredSet[] }[]
        for (const ex of [...wanted]) {
            const sets = workouts.flatMap((w) => (w.sets ?? []).filter((x) => x.exercise === ex))
            if (!sets.length) continue
            const best = bestSetOf(sets)
            out.push({
                exercise: ex,
                date: d.id,
                bestSet: best ? setLabel(best) : null,
                workingSets: sets.filter((x) => !x.warmup && x.setType !== 'warmup').length,
                volumeKg: Math.round(sets.reduce((v, x) => v + setLoadKg(x), 0)),
            })
            wanted.delete(ex)
        }
    }
    return out
}

export const logSets = async (uid: string, input: LogSetsInput) => {
    const key = input.date && DATE_RX.test(input.date) ? input.date : localDateKey()
    const type = ['push', 'legs', 'pull', 'strength'].includes(input.type ?? '')
        ? (input.type as string)
        : 'strength'
    const { sets: clean, resolutions } = await canonicalizeSets(sanitizeSets(input.sets))
    if (!clean.length) throw new Error('sets[] with at least one exercise is required')
    await bumpExercises(
        uid,
        clean.map((x) => x.exercise),
    )

    const ref = db.doc(`users/${uid}/days/${key}`)
    const day: DayDoc = {
        training: false,
        entries: [],
        workouts: [],
        ...((await ref.get()).data() as Partial<DayDoc>),
    }
    const settings = await loadSettings(uid)
    // append to today's live strength card if one is open; if the watch synced
    // FIRST, adopt its Garmin-only shell instead of creating a second card
    const open = ((day.workouts ?? []).find(
        (w) => ['push', 'legs', 'pull', 'strength'].includes(w.type) && !(w as { garminId?: number }).garminId,
    ) ??
        pickGarminShell(day.workouts as unknown as MergeWorkout[], Date.now()) ??
        undefined) as unknown as (Record<string, unknown> & { sets?: unknown[] }) | undefined
    let workout: Record<string, unknown>
    if (open) {
        open.sets = [...((open.sets as unknown[]) ?? []), ...clean]
        if (open.garminId && !((open.sets as unknown[]).length - clean.length)) {
            // adopting a shell: the user's split type wins over Garmin's generic label
            open.type = type
            open.name = mergedName(type, (open.name as string | null) ?? null, null)
            if (open.startedAt == null) open.startedAt = Date.now()
        }
        workout = open
    } else {
        workout = {
            id: crypto.randomUUID(),
            type,
            name: null,
            duration: null,
            kcal: null,
            distance: null,
            when: 'before',
            meal: slotForNow(),
            sets: clean,
            startedAt: Date.now(),
        }
        day.workouts = [...(day.workouts ?? []), workout as never]
    }
    day.training = true
    stampGoals(day, settings)
    await ref.set(day)
    const sets = (workout.sets as StoredSet[]) ?? []
    const loggedExercises = [...new Set(clean.map((x) => x.exercise))]
    const exerciseSummary = loggedExercises.map((ex) => {
        const exSets = sets.filter((x) => x.exercise === ex)
        const best = bestSetOf(exSets)
        return {
            exercise: ex,
            sets: exSets.length,
            workingSets: exSets.filter((x) => !x.warmup && x.setType !== 'warmup').length,
            reps: exSets.reduce((r, x) => r + (x.reps ?? 0), 0),
            volumeKg: Math.round(exSets.reduce((v, x) => v + setLoadKg(x), 0)),
            bestSet: best ? setLabel(best) : null,
        }
    })
    return {
        ok: true,
        date: key,
        workoutId: workout.id,
        workoutType: workout.type,
        exerciseResolution: resolutions,
        exerciseSummary,
        workoutSummary: {
            totalSets: sets.length,
            workingSets: sets.filter((x) => !x.warmup && x.setType !== 'warmup').length,
            volumeKg: Math.round(sets.reduce((v, x) => v + setLoadKg(x), 0)),
            note: 'volumeKg counts external load only — per-hand doubled, warm-ups and bodyweight/assisted sets excluded',
        },
        previousPerformance: await previousPerformance(uid, key, loggedExercises),
        note: 'Sets saved. When the watch syncs its strength activity, it merges onto this same card (duration/kcal/HR attach; no duplicate).',
    }
}

export const workoutSummaryPayload = async (uid: string, date: string, workoutId?: string) => {
    const day: DayDoc = {
        training: false,
        entries: [],
        workouts: [],
        ...((await db.doc(`users/${uid}/days/${date}`).get()).data() as Partial<DayDoc>),
    }
    const candidates = (day.workouts ?? []).filter((w) => (w as { sets?: unknown[] }).sets?.length)
    const w = (
        workoutId
            ? (day.workouts ?? []).find((x) => (x as { id?: string }).id === workoutId)
            : candidates[candidates.length - 1]
    ) as (Record<string, unknown> & { sets?: StoredSet[] }) | undefined
    if (!w)
        throw new Error(
            workoutId ? `No workout with id ${workoutId} on ${date}` : `No workout with sets on ${date}`,
        )
    const sets = w.sets ?? []
    const byEx = new Map<string, StoredSet[]>()
    sets.forEach((x) => {
        const arr = byEx.get(x.exercise ?? '?') ?? []
        arr.push(x)
        byEx.set(x.exercise ?? '?', arr)
    })
    const avg = (xs: number[]) =>
        xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null
    const perExercise = [...byEx.entries()].map(([ex, exSets]) => {
        const best = bestSetOf(exSets)
        return {
            exercise: ex,
            sets: exSets.length,
            workingSets: exSets.filter((x) => !x.warmup && x.setType !== 'warmup').length,
            dropSets: exSets.filter((x) => x.setType === 'drop').length,
            reps: exSets.reduce((r, x) => r + (x.reps ?? 0), 0),
            volumeKg: Math.round(exSets.reduce((v, x) => v + setLoadKg(x), 0)),
            bestSet: best ? setLabel(best) : null,
            avgRir: avg(exSets.map((x) => x.rir).filter((x): x is number => x != null)),
            avgRpe: avg(exSets.map((x) => x.rpe).filter((x): x is number => x != null)),
        }
    })
    return {
        date,
        workoutId: (w as { id?: string }).id,
        type: w.type,
        durationMin: w.duration ?? null,
        kcal: w.kcal ?? null,
        avgHr: (w as { avgHr?: number | null }).avgHr ?? null,
        exercises: byEx.size,
        totalSets: sets.length,
        warmupSets: sets.filter((x) => x.warmup || x.setType === 'warmup').length,
        workingSets: sets.filter((x) => !x.warmup && x.setType !== 'warmup').length,
        dropSets: sets.filter((x) => x.setType === 'drop').length,
        totalReps: sets.reduce((r, x) => r + (x.reps ?? 0), 0),
        externalVolumeKg: Math.round(sets.reduce((v, x) => v + setLoadKg(x), 0)),
        bodyweightAssistedSets: sets.filter((x) => x.loadType === 'bodyweight' || x.loadType === 'assistance')
            .length,
        volumeNote:
            'External load only: per-hand loads doubled; warm-ups, bodyweight and assisted sets excluded (assistance is help, not load — less assistance over time = progress).',
        perExercise,
        previousPerformance: await previousPerformance(uid, date, [...byEx.keys()]),
    }
}

export const exerciseUpdate = async (
    uid: string,
    id: string,
    changes: { name?: string; addAliases?: string[] },
) => {
    const snap = await ownedItem(uid, 'exercises', id)
    const data = snap.data() as { aliases?: string[] }
    const patch: Record<string, unknown> = {}
    if (changes.name) patch.name = String(changes.name).trim().slice(0, 60)
    if (changes.addAliases?.length) {
        patch.aliases = [
            ...new Set([
                ...(data.aliases ?? []),
                ...changes.addAliases.map((a) => String(a).trim().slice(0, 60)).filter(Boolean),
            ]),
        ].slice(0, 20)
    }
    if (!Object.keys(patch).length) throw new Error('Provide name and/or addAliases')
    await snap.ref.update(patch, { lastUpdateTime: snap.updateTime })
    return { ok: true, id, ...patch }
}

export interface WorkoutChanges {
    type?: string
    name?: string
    minutes?: number
    kcal?: number
    distanceKm?: number
    when?: string
    meal?: string
    sets?: SetInput[]
}

const WORKOUT_TYPE_IDS = [
    'push',
    'legs',
    'pull',
    'strength',
    'run',
    'walk',
    'ride',
    'swim',
    'hike',
    'stairs',
    'cardio',
    'other',
]

export const workoutUpdate = async (uid: string, date: string, workoutId: string, changes: WorkoutChanges) => {
    const ref = db.doc(`users/${uid}/days/${date}`)
    const day: DayDoc = {
        training: false,
        entries: [],
        workouts: [],
        ...((await ref.get()).data() as Partial<DayDoc>),
    }
    const w = (day.workouts ?? []).find((x) => (x as { id?: string }).id === workoutId) as
        | Record<string, unknown>
        | undefined
    if (!w) throw new Error(`No workout with id ${workoutId} on ${date} — get ids from getDay`)
    const { type, duration, distance } = w
    if (changes.type && WORKOUT_TYPE_IDS.includes(changes.type)) w.type = changes.type
    if (changes.name !== undefined) w.name = String(changes.name).slice(0, 80) || null
    if (changes.minutes !== undefined)
        w.duration = Number(changes.minutes) > 0 ? Math.round(Number(changes.minutes)) : null
    if (changes.kcal !== undefined) w.kcal = Number(changes.kcal) > 0 ? Math.round(Number(changes.kcal)) : null
    if (changes.distanceKm !== undefined)
        w.distance = Number(changes.distanceKm) > 0 ? Number(changes.distanceKm) : null
    if (type !== w.type || duration !== w.duration || distance !== w.distance) {
        Object.assign(w, editedMetrics(String(w.type), Number(w.duration) || null, Number(w.distance) || null))
    }
    if (changes.when === 'before' || changes.when === 'after') w.when = changes.when
    if (changes.meal && MEAL_IDS.includes(changes.meal)) w.meal = changes.meal
    if (changes.sets !== undefined) {
        const { sets: cleaned } = await canonicalizeSets(sanitizeSets(changes.sets))
        w.sets = cleaned
        await bumpExercises(
            uid,
            cleaned.map((x) => x.exercise),
        )
    }
    const settings = await loadSettings(uid)
    stampGoals(day, settings)
    await ref.set(day)
    return { ok: true, date, workout: w }
}

export const workoutDelete = async (uid: string, date: string, workoutId: string) => {
    const ref = db.doc(`users/${uid}/days/${date}`)
    const day: DayDoc = {
        training: false,
        entries: [],
        workouts: [],
        ...((await ref.get()).data() as Partial<DayDoc>),
    }
    const before = day.workouts?.length ?? 0
    day.workouts = (day.workouts ?? []).filter((x) => (x as { id?: string }).id !== workoutId)
    if (day.workouts.length === before) throw new Error(`No workout with id ${workoutId} on ${date}`)
    await ref.set(day)
    return { ok: true, date, workoutsRemaining: day.workouts.length }
}
