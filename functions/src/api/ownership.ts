import { HttpsError } from 'firebase-functions/v2/https'
import type { DocumentSnapshot } from 'firebase-admin/firestore'
import { db } from '../firebase.js'

export function itemId(id: unknown): string {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
        throw new HttpsError('invalid-argument', 'Invalid library ID.')
    }
    return id
}

// A missing owner on an old shared record is not permission to claim it.
export async function ownedItem(
    uid: string,
    library: 'foods' | 'recipes' | 'exercises',
    id: string,
): Promise<DocumentSnapshot> {
    const shared = await db.collection(library).doc(itemId(id)).get()
    if (shared.exists) {
        if (shared.get('ownerId') !== uid)
            throw new HttpsError('permission-denied', 'Only the creator can change this item.')
        return shared
    }
    if (library !== 'exercises') {
        const legacy = await db.collection('users').doc(uid).collection(library).doc(id).get()
        if (legacy.exists) return legacy
    }
    throw new HttpsError('not-found', 'Library item not found.')
}
