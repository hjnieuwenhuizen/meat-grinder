import { db } from '../firebase.js'

export interface Macros {
    kcal: number
    protein: number
    carbs: number
    fat: number
}

export interface Entry extends Macros {
    name: string
    amount?: number | null
    unit?: string | null
    grams?: number | null
    meal?: string | null
    alcohol?: boolean
    alcoholG?: number | null
}

interface Workout {
    type: string
    name?: string | null
    duration?: number | null
    kcal?: number | null
    distance?: number | null
    meal?: string | null
    when?: string
}

export interface DayDoc {
    training: boolean
    entries: Entry[]
    workouts: Workout[]
    sleep?: number | null
    /** legacy manually typed steps — fallback only */
    steps?: number | null
    garmin?: { steps?: number | null; restingHr?: number | null }
    /** phone Health Connect steps */
    health?: { steps?: number | null }
    /** goals frozen when the day was first written — later Settings edits never rewrite history */
    goals?: { trainingEnabled: boolean; rest: Macros; training: Macros }
    /** morning weigh-in */
    body?: { weightKg: number; bodyFatPct?: number | null; muscleKg?: number | null }
}

export const totalsOf = (entries: Entry[]): Macros =>
    entries.reduce(
        (t, e) => ({
            kcal: t.kcal + e.kcal,
            protein: t.protein + e.protein,
            carbs: t.carbs + e.carbs,
            fat: t.fat + e.fat,
        }),
        { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    )

export const round = (m: Macros): Macros => ({
    kcal: Math.round(m.kcal),
    protein: Math.round(m.protein * 10) / 10,
    carbs: Math.round(m.carbs * 10) / 10,
    fat: Math.round(m.fat * 10) / 10,
})

const loadDay = async (uid: string, date: string): Promise<DayDoc> => {
    const snap = await db.doc(`users/${uid}/days/${date}`).get()
    return { training: false, entries: [], workouts: [], ...(snap.data() as Partial<DayDoc> | undefined) }
}

export const loadSettings = async (uid: string) =>
    (await db.doc(`users/${uid}/meta/settings`).get()).data() ?? {
        trainingEnabled: false,
        rest: { kcal: 2200, protein: 180, carbs: 200, fat: 70 },
    }

// the day's frozen snapshot wins; live settings only cover legacy days
const resolveGoal = (day: DayDoc, settings: Record<string, unknown>): Macros | null => {
    const src = (day.goals ?? settings) as { trainingEnabled?: boolean; rest?: Macros; training?: Macros }
    const g = src.trainingEnabled && day.training ? src.training : src.rest
    return g ?? null
}

// freeze current goals onto a day the first time the server writes it
export const stampGoals = (day: DayDoc, settings: Record<string, unknown>) => {
    const rest = settings.rest as Macros | undefined
    if (!day.goals && rest) {
        day.goals = {
            trainingEnabled: Boolean(settings.trainingEnabled),
            rest,
            training: (settings.training as Macros | undefined) ?? rest,
        }
    }
}

const ACTIVITY_FACTORS: Record<string, number> = {
    sedentary: 1.2,
    light: 1.35,
    moderate: 1.5,
    active: 1.65,
    athlete: 1.8,
}

// Energy balance is informational. Only endurance fuel changes the goal.
const energyOf = (settings: Record<string, unknown>, day: DayDoc, eatenKcal: number) => {
    const p = settings.profile as
        | { sex: string; birthYear: number; heightCm: number; weightKg: number; activity: string }
        | undefined
    if (!p) return null
    const age = Math.max(14, new Date().getFullYear() - p.birthYear)
    const bmr = 10 * p.weightKg + 6.25 * p.heightCm - 5 * age + (p.sex === 'male' ? 5 : -161)
    const exerciseKcal = Math.round((day.workouts ?? []).reduce((s, w) => s + estWorkoutBurn(w, p.weightKg), 0))
    const maintenance = Math.round(bmr * (ACTIVITY_FACTORS[p.activity] ?? 1.35) + exerciseKcal)
    const delta = Math.round(eatenKcal - maintenance)
    const zone =
        delta <= -1000
            ? 'extreme cut'
            : delta <= -600
              ? 'aggressive cut'
              : delta <= -300
                ? 'moderate cut'
                : delta <= -100
                  ? 'mild cut'
                  : delta <= 150
                    ? 'maintenance'
                    : 'surplus (gaining)'
    return {
        maintenanceKcalToday: maintenance,
        exerciseKcal,
        deltaVsBurn: delta,
        zone,
        estKgPerWeek: Math.round(((delta * 7) / 7700) * 100) / 100,
    }
}

// Mirror the run estimate and lifting cap in src/lib/coach.ts.
const STRENGTH_BURN_TYPES = ['push', 'legs', 'pull', 'strength']
const estWorkoutBurn = (
    w: { type?: string; kcal?: number | null; distance?: number | null; duration?: number | null },
    weightKg?: number,
): number => {
    if (w.type === 'run' && weightKg && w.distance) return weightKg * w.distance
    if (STRENGTH_BURN_TYPES.includes(w.type ?? '')) {
        const watch = w.kcal ?? 0
        return w.duration ? Math.min(watch, w.duration * 5.5) : watch * 0.6
    }
    return w.kcal ?? 0
}

const fuelOf = (day: DayDoc, settings: Record<string, unknown>): number => {
    const p = settings.profile as { weightKg?: number } | undefined
    if (!p) return 0
    const ex = (day.workouts ?? []).reduce((s, w) => s + estWorkoutBurn(w, p.weightKg), 0)
    return Math.min(1000, Math.max(0, Math.round((0.6 * (ex - 400)) / 10) * 10))
}

export const fueledGoal = (
    day: DayDoc,
    settings: Record<string, unknown>,
): { goal: Macros | null; fuel: number } => {
    const base = resolveGoal(day, settings)
    const fuel = fuelOf(day, settings)
    if (!base || !fuel) return { goal: base, fuel: 0 }
    return { goal: { ...base, kcal: base.kcal + fuel, carbs: base.carbs + Math.round(fuel / 4 / 5) * 5 }, fuel }
}

const daySummary = (date: string, day: DayDoc, settings: Record<string, unknown>) => {
    const totals = round(totalsOf(day.entries))
    const { goal, fuel } = fueledGoal(day, settings)
    const alcohol = day.entries.filter((e) => e.alcohol)
    return {
        date,
        trainingDay: day.training,
        goal,
        enduranceFuelKcal: fuel || null,
        energy: energyOf(settings, day, totals.kcal),
        totals,
        sleepHours: day.sleep ?? null,
        body: day.body ?? null,
        steps: day.garmin?.steps ?? day.health?.steps ?? day.steps ?? null,
        restingHeartRate: day.garmin?.restingHr ?? null,
        wellness: day.garmin ?? null,
        alcohol: alcohol.length
            ? {
                  kcal: Math.round(alcohol.reduce((s, e) => s + e.kcal, 0)),
                  pureAlcoholGrams: Math.round(alcohol.reduce((s, e) => s + (e.alcoholG || 0), 0)),
              }
            : null,
        workouts: day.workouts.map((w) => ({
            id: (w as { id?: string }).id ?? null,
            type: w.type,
            name: w.name ?? null,
            minutes: w.duration ?? null,
            kcalBurned: w.kcal ?? null,
            distanceKm: w.distance ?? null,
            avgHeartRate: (w as { avgHr?: number | null }).avgHr ?? null,
            maxHeartRate: (w as { maxHr?: number | null }).maxHr ?? null,
            paceMinPerKm: (w as { paceMinKm?: number | null }).paceMinKm ?? null,
            speedKmh: (w as { speedKmh?: number | null }).speedKmh ?? null,
            elevationGainM: (w as { elevM?: number | null }).elevM ?? null,
            runCadenceSpm: (w as { cadence?: number | null }).cadence ?? null,
            sets: (w as { sets?: unknown }).sets ?? null,
            slot: w.meal ?? null,
            when: w.when ?? null,
        })),
    }
}

export const goalsPayload = (uid: string) => loadSettings(uid)

export const dayPayload = async (uid: string, date: string) => {
    const [day, settings] = await Promise.all([loadDay(uid, date), loadSettings(uid)])
    return {
        ...daySummary(date, day, settings),
        entries: day.entries.map((e) => ({
            id: (e as { id?: string }).id ?? null,
            name: e.name,
            amount: e.amount ?? e.grams ?? null,
            unit: e.unit ?? (e.grams != null ? 'g' : null),
            mealSlot: e.meal ?? null,
            alcohol: e.alcohol ?? false,
            ...round(e),
        })),
    }
}

export const rangePayload = async (uid: string, start: string, end: string) => {
    const snap = await db
        .collection(`users/${uid}/days`)
        .orderBy('__name__')
        .startAt(start)
        .endAt(end)
        .limit(62)
        .get()
    const settings = await loadSettings(uid)
    const days = snap.docs.map((d) =>
        daySummary(
            d.id,
            { training: false, entries: [], workouts: [], ...(d.data() as Partial<DayDoc>) },
            settings,
        ),
    )
    const logged = days.filter((d) => d.totals.kcal > 0)
    const avg = logged.length
        ? round({
              kcal: logged.reduce((s, d) => s + d.totals.kcal, 0) / logged.length,
              protein: logged.reduce((s, d) => s + d.totals.protein, 0) / logged.length,
              carbs: logged.reduce((s, d) => s + d.totals.carbs, 0) / logged.length,
              fat: logged.reduce((s, d) => s + d.totals.fat, 0) / logged.length,
          })
        : null
    // energy ledger over logged days only — an empty diary is missing data, not a deficit
    const withEnergy = logged.filter((d) => d.energy)
    const totalDelta = withEnergy.reduce((s2, d) => s2 + (d.energy?.deltaVsBurn ?? 0), 0)
    const energyBalance = withEnergy.length
        ? {
              loggedDaysCounted: withEnergy.length,
              totalDeltaKcal: totalDelta,
              impliedWeightChangeKg: Math.round((totalDelta / 7700) * 100) / 100,
              note: 'Estimates. Eaten vs (rest burn + logged exercise) per day; unlogged days excluded, never assumed.',
          }
        : null
    return { days, daysLogged: logged.length, averagesOverLoggedDays: avg, energyBalance }
}
