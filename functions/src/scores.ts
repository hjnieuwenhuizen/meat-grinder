import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { scoreDay } from '../../src/lib/score.js'
import type { DayDoc, ScoreDoc, Settings } from '../../src/types.js'
import { db, REGION } from './firebase.js'
import { DATE_RX, localDateKey } from './api/dates.js'

export async function publishStoredScore(uid: string, date: string): Promise<void> {
    if (
        typeof date !== 'string' ||
        !DATE_RX.test(date) ||
        date > localDateKey() ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date
    ) {
        throw new HttpsError('invalid-argument', 'Expected a calendar day up to today.')
    }

    await db.runTransaction(async (tx) => {
        const user = db.collection('users').doc(uid)
        const [snapshot, settings, pointer] = await tx.getAll(
            user.collection('days').doc(date),
            user.collection('meta').doc('settings'),
            user.collection('meta').doc('family'),
        )
        if (!snapshot.exists || !pointer.exists) return
        const day: DayDoc = { training: false, entries: [], workouts: [], ...snapshot.data() }
        const goals = {
            trainingEnabled: false,
            rest: { kcal: 2200, protein: 180, carbs: 200, fat: 70 },
            training: { kcal: 2600, protein: 200, carbs: 260, fat: 75 },
            ...settings.data(),
        } as Settings
        const { steps, km, points, breakdown } = scoreDay(day, goals)
        if (
            !Number.isSafeInteger(steps) ||
            steps < 0 ||
            steps > 250000 ||
            !Number.isFinite(km) ||
            km < 0 ||
            km > 2000
        ) {
            throw new HttpsError('invalid-argument', 'Invalid daily activity totals.')
        }
        const score: ScoreDoc = { uid, date, steps, km, points, breakdown, updatedAt: Date.now() }
        const id = uid + '_' + date
        const code: unknown = pointer.get('code')
        const family =
            typeof code === 'string' && /^(?:[A-Z0-9]{6}|[A-Z0-9]{12})$/.test(code)
                ? await tx.get(db.collection('families').doc(code))
                : null
        const global =
            pointer.get('global') === true && (await tx.get(db.collection('globalUsers').doc(uid))).exists

        // A private preference alone is never proof of membership or global opt-in.
        if (family && Object.hasOwn(family.get('members') ?? {}, uid)) {
            tx.set(family.ref.collection('scores').doc(id), score)
        }
        if (global) tx.set(db.collection('globalScores').doc(id), score)
    })
}

export const publishScore = onCall({ region: REGION }, async (req) => {
    if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
    await publishStoredScore(req.auth.uid, req.data?.date)
    return { ok: true }
})
