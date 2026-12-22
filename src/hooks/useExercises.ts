import { useEffect, useState } from 'react'
import {
    collection,
    doc,
    getDoc,
    onSnapshot,
    orderBy,
    query,
    setDoc,
    updateDoc,
    increment,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import type { Exercise } from '../types'

import { exerciseSlug } from '../lib/workouts'

export function useExercises() {
    const [exercises, setExercises] = useState<Exercise[]>([])
    useEffect(() => {
        return onSnapshot(query(collection(db, 'exercises'), orderBy('name')), (snap) => {
            const list = snap.docs.map((d) => ({ ...(d.data() as Omit<Exercise, 'id'>), id: d.id }))
            // frecency: most-used first, then most recent
            list.sort((a, b) => (b.used ?? 0) - (a.used ?? 0) || (b.lastUsed ?? 0) - (a.lastUsed ?? 0))
            setExercises(list)
        })
    }, [])
    return exercises
}

// Keep the original spelling when different names normalise to the same slug.
export async function bumpExercises(uid: string, names: string[]) {
    const unique = [...new Set(names.map((n) => n.trim()).filter(Boolean))]
    await Promise.all(
        unique.map(async (name) => {
            const ref = doc(db, 'exercises', exerciseSlug(name))
            if ((await getDoc(ref)).exists()) {
                await updateDoc(ref, { used: increment(1), lastUsed: Date.now() })
            } else {
                await setDoc(ref, { name: name.slice(0, 120), ownerId: uid, used: 1, lastUsed: Date.now() })
            }
        }),
    )
}
