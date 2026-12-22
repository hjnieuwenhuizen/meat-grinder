import { useEffect, useState, useCallback } from 'react'
import {
    collection,
    doc,
    onSnapshot,
    writeBatch,
    getDocs,
    setDoc,
    updateDoc,
    deleteDoc,
    deleteField,
    query,
    where,
} from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { db, functions } from '../lib/firebase'
import { startOfWeek, todayKey, addDays } from '../lib/dates'
import type { ChallengeDoc, FamilyDoc, FamilyMember, ScoreDoc, Settings } from '../types'

// no confusable chars (0/O, 1/I/L)
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const newCode = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => ALPHABET[b % ALPHABET.length]).join('')

const famRef = (code: string) => doc(db, 'families', code)
const pointerRef = (uid: string) => doc(db, 'users', uid, 'meta', 'family')
const globalUserRef = (uid: string) => doc(db, 'globalUsers', uid)

export function useFamily(uid: string) {
    // undefined = loading, null = not in a family
    const [code, setCode] = useState<string | null | undefined>(undefined)
    const [global, setGlobal] = useState(false)
    const [family, setFamily] = useState<FamilyDoc | null>(null)
    const [scores, setScores] = useState<ScoreDoc[]>([])
    const [globalMembers, setGlobalMembers] = useState<Record<string, FamilyMember>>({})
    const [globalScores, setGlobalScores] = useState<ScoreDoc[]>([])
    const [challenges, setChallenges] = useState<ChallengeDoc[]>([])
    const [allTimeSteps, setAllTimeSteps] = useState<Record<string, number>>({})

    useEffect(() => {
        return onSnapshot(pointerRef(uid), (snap) => {
            const data = snap.exists() ? snap.data() : {}
            setCode((data.code as string) ?? null)
            setGlobal(Boolean(data.global))
        })
    }, [uid])

    useEffect(() => {
        if (!code) {
            setFamily(null)
            return
        }
        return onSnapshot(famRef(code), (snap) => {
            setFamily(snap.exists() ? (snap.data() as FamilyDoc) : null)
        })
    }, [code])

    useEffect(() => {
        if (!code) {
            setScores([])
            return
        }
        const q = query(collection(famRef(code), 'scores'), where('date', '>=', startOfWeek(todayKey())))
        return onSnapshot(q, (snap) => {
            setScores(snap.docs.map((d) => d.data() as ScoreDoc))
        })
    }, [code])

    // all-time step totals per member — one collection read, summed client-side
    // (family scale; simpler and more debuggable than server aggregation)
    const memberKey = family ? Object.keys(family.members).sort().join(',') : ''
    useEffect(() => {
        if (!code || !memberKey) {
            setAllTimeSteps({})
            return
        }
        let on = true
        void getDocs(collection(famRef(code), 'scores'))
            .then((snap) => {
                if (!on) return
                const totals: Record<string, number> = {}
                snap.docs.forEach((d) => {
                    const sc = d.data() as ScoreDoc
                    totals[sc.uid] = (totals[sc.uid] ?? 0) + (sc.steps || 0)
                })
                setAllTimeSteps(totals)
            })
            .catch((e) => console.warn('all-time steps read failed:', e))
        return () => {
            on = false
        }
    }, [code, memberKey, scores])

    useEffect(() => {
        if (!code) {
            setChallenges([])
            return
        }
        return onSnapshot(collection(famRef(code), 'challenges'), (snap) => {
            setChallenges(snap.docs.map((d) => ({ ...(d.data() as Omit<ChallengeDoc, 'id'>), id: d.id })))
        })
    }, [code])

    // global leaderboard: everyone who opted in + this week's scores
    useEffect(() => {
        if (!global) {
            setGlobalMembers({})
            setGlobalScores([])
            return
        }
        const unsubUsers = onSnapshot(collection(db, 'globalUsers'), (snap) => {
            const members: Record<string, FamilyMember> = {}
            snap.docs.forEach((d) => {
                members[d.id] = d.data() as FamilyMember
            })
            setGlobalMembers(members)
        })
        const q = query(collection(db, 'globalScores'), where('date', '>=', startOfWeek(todayKey())))
        const unsubScores = onSnapshot(q, (snap) => {
            setGlobalScores(snap.docs.map((d) => d.data() as ScoreDoc))
        })
        return () => {
            unsubUsers()
            unsubScores()
        }
    }, [global])

    const create = useCallback(
        async (name: string, member: FamilyMember) => {
            const c = newCode()
            const fam: FamilyDoc = {
                name: name.trim() || 'Family',
                members: { [uid]: member },
                createdAt: Date.now(),
            }
            const batch = writeBatch(db)
            batch.set(famRef(c), fam)
            batch.set(pointerRef(uid), { code: c }, { merge: true })
            await batch.commit()
            return c
        },
        [uid],
    )

    const join = useCallback(
        async (rawCode: string, member: FamilyMember) => {
            const c = rawCode.trim().toUpperCase()
            if (!/^(?:[A-Z0-9]{6}|[A-Z0-9]{12})$/.test(c)) throw new Error('Invalid invite code')
            const batch = writeBatch(db)
            batch.update(famRef(c), { [`members.${uid}`]: member })
            batch.set(pointerRef(uid), { code: c }, { merge: true })
            await batch.commit()
        },
        [uid],
    )

    const leave = useCallback(async () => {
        if (!code) return
        const batch = writeBatch(db)
        batch.update(famRef(code), { [`members.${uid}`]: deleteField() })
        batch.set(pointerRef(uid), { code: deleteField() }, { merge: true })
        await batch.commit()
    }, [uid, code])

    const joinGlobal = useCallback(
        async (member: FamilyMember) => {
            const batch = writeBatch(db)
            batch.set(globalUserRef(uid), member)
            batch.set(pointerRef(uid), { global: true }, { merge: true })
            await batch.commit()
        },
        [uid],
    )

    const leaveGlobal = useCallback(async () => {
        const batch = writeBatch(db)
        batch.delete(globalUserRef(uid))
        batch.set(pointerRef(uid), { global: false }, { merge: true })
        await batch.commit()
    }, [uid])

    const addChallenge = useCallback(
        async (c: Omit<ChallengeDoc, 'id' | 'createdBy' | 'createdAt'>) => {
            if (!code) return
            await setDoc(doc(collection(famRef(code), 'challenges')), {
                ...c,
                createdBy: uid,
                createdAt: Date.now(),
            })
        },
        [uid, code],
    )

    const removeChallenge = useCallback(
        async (id: string) => {
            if (!code) return
            await deleteDoc(doc(famRef(code), 'challenges', id))
        },
        [code],
    )

    const setPhoto = useCallback(
        async (photo: string) => {
            if (code) await updateDoc(famRef(code), { [`members.${uid}.photo`]: photo })
            if (global) await updateDoc(globalUserRef(uid), { photo })
        },
        [uid, code, global],
    )

    return {
        code,
        family,
        scores,
        allTimeSteps,
        create,
        join,
        leave,
        setPhoto,
        global,
        globalMembers,
        globalScores,
        joinGlobal,
        leaveGlobal,
        challenges,
        addChallenge,
        removeChallenge,
    }
}

export type FamilyApi = ReturnType<typeof useFamily>

/** where to publish daily scores — family and/or global */
export interface PublishTargets {
    code: string | null
    global: boolean
}

/** one-shot fetch of a family's score docs in a date range (for challenges) */
export async function fetchChallengeScores(code: string, start: string, end: string): Promise<ScoreDoc[]> {
    const q = query(collection(famRef(code), 'scores'), where('date', '>=', start), where('date', '<=', end))
    const snap = await getDocs(q)
    return snap.docs.map((d) => d.data() as ScoreDoc)
}

/**
 * Re-publish the last 3 days on app start, so scores stay accurate even when
 * Garmin steps land after the day was last on screen. Idempotent writes.
 */
export function useScoreBackfill(uid: string, settings: Settings | null, targets: PublishTargets) {
    useEffect(() => {
        if (!settings || (!targets.code && !targets.global)) return
        const today = todayKey()
        for (const offset of [0, -1, -2]) {
            void publishScore(addDays(today, offset)).catch(() => console.warn('Score refresh failed'))
        }
    }, [uid, settings, targets])
}

const publish = httpsCallable<{ date: string }, { ok: boolean }>(functions, 'publishScore')

export async function publishScore(date: string): Promise<void> {
    await publish({ date })
}
