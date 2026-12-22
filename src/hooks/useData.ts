import { useEffect, useState, useCallback } from 'react'
import {
    collection,
    doc,
    onSnapshot,
    getDoc,
    increment,
    runTransaction,
    setDoc,
    deleteDoc,
    updateDoc,
    query,
    orderBy,
    documentId,
    startAt,
    endAt,
    getDocs,
} from 'firebase/firestore'
import { saveRecipe } from './useRecipes'
import { db } from '../lib/firebase'
import { todayKey } from '../lib/dates'
import { snapshotOf } from '../lib/diary'
import type { DayDoc, Food, Macros, Settings } from '../types'

export const DEFAULT_GOALS: Macros = { kcal: 2200, protein: 180, carbs: 200, fat: 70 }

export const DEFAULT_SETTINGS: Settings = {
    trainingEnabled: false,
    rest: DEFAULT_GOALS,
    training: { kcal: 2600, protein: 200, carbs: 260, fat: 75 },
}

const EMPTY_DAY: DayDoc = { training: false, entries: [], workouts: [] }

const settingsRef = (uid: string) => doc(db, 'users', uid, 'meta', 'settings')
const dayRef = (uid: string, key: string) => doc(db, 'users', uid, 'days', key)
// Keep legacy documents intact so an interrupted publish can retry with the same IDs.
const foodsCol = () => collection(db, 'foods')
const legacyFoodsCol = (uid: string) => collection(db, 'users', uid, 'foods')
const libraryFlagRef = (uid: string) => doc(db, 'users', uid, 'meta', 'library')

async function publishLegacyLibrary(uid: string) {
    const flag = await getDoc(libraryFlagRef(uid))
    if (flag.exists()) return
    const [foods, recipes] = await Promise.all([
        getDocs(legacyFoodsCol(uid)),
        getDocs(collection(db, 'users', uid, 'recipes')),
    ])
    await Promise.all([
        ...foods.docs.map((d) =>
            runTransaction(db, async (tx) => {
                const ref = doc(foodsCol(), d.id)
                if ((await tx.get(ref)).exists()) return
                const { id: _id, used: _used, lastUsed: _lastUsed, ...food } = d.data()
                tx.set(ref, { ...food, ownerId: uid })
            }),
        ),
        ...recipes.docs.map((d) => saveRecipe({ legacyId: d.id })),
    ])
    await setDoc(libraryFlagRef(uid), { publishedAt: Date.now(), foods: foods.size, recipes: recipes.size })
}

export function useSettings(uid: string) {
    const [settings, setSettings] = useState<Settings | null>(null)
    const [failed, setFailed] = useState(false)
    const [isNew, setIsNew] = useState(false)

    useEffect(() => {
        return onSnapshot(
            settingsRef(uid),
            (snap) => {
                setIsNew(!snap.exists())
                setSettings(snap.exists() ? { ...DEFAULT_SETTINGS, ...snap.data() } : DEFAULT_SETTINGS)
            },
            () => setFailed(true),
        )
    }, [uid])

    const save = useCallback(
        async (next: Settings) => {
            await setDoc(settingsRef(uid), next)
            // Refresh today’s snapshot without recalculating past days.
            await setDoc(dayRef(uid, todayKey()), { goals: snapshotOf(next) }, { merge: true })
        },
        [uid],
    )

    return { settings, save, isNew, failed }
}

export function useDay(uid: string, key: string) {
    const [day, setDay] = useState<DayDoc | null>(null)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        return onSnapshot(
            dayRef(uid, key),
            (snap) => {
                setDay({ ...EMPTY_DAY, ...snap.data() })
            },
            () => setError('Could not load this day. Reload to retry.'),
        )
    }, [uid, key])

    const saveDay = (next: DayDoc): void => {
        setError(null)
        void setDoc(dayRef(uid, key), next).catch(() => setError('Could not save your changes. Please try again.'))
    }
    return { day, saveDay, error }
}

export function useFoods(uid: string) {
    const [foods, setFoods] = useState<Food[]>([])

    useEffect(() => {
        void publishLegacyLibrary(uid).catch(() => {})
        return onSnapshot(query(foodsCol(), orderBy('name')), (snap) => {
            setFoods(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Food))
        })
    }, [uid])

    const addFood = (food: Omit<Food, 'id'>) => setDoc(doc(foodsCol()), { ...food, ownerId: uid })
    const updateFood = (id: string, food: Partial<Food>) =>
        updateDoc(
            doc(foodsCol(), id),
            food.used !== undefined ? { used: increment(1), lastUsed: Date.now() } : food,
        )
    const deleteFood = (id: string) => deleteDoc(doc(foodsCol(), id))

    return { foods, addFood, updateFood, deleteFood }
}

export type FoodsApi = ReturnType<typeof useFoods>

export async function fetchDays(uid: string, startKey: string, endKey: string) {
    const q = query(collection(db, 'users', uid, 'days'), orderBy(documentId()), startAt(startKey), endAt(endKey))
    const snap = await getDocs(q)
    const byKey: Record<string, DayDoc> = {}
    snap.docs.forEach((d) => {
        byKey[d.id] = { ...EMPTY_DAY, ...(d.data() as Partial<DayDoc>) }
    })
    return byKey
}
