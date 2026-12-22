import * as crypto from 'crypto'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { db, REGION } from '../firebase.js'

export const uidForKey = async (key: string | undefined | null): Promise<string | null> => {
    if (!key || !/^[a-f0-9]{48}$/.test(key)) return null
    const snap = await db.doc(`mcpKeys/${key}`).get()
    return snap.exists ? (snap.data() as { uid: string }).uid : null
}

export const mcpKeyGenerate = onCall({ region: REGION }, async (req) => {
    const uid = req.auth?.uid
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.')

    // revoke any previous key
    const existing = await db.doc(`users/${uid}/meta/mcp`).get()
    const oldKey = (existing.data() as { key?: string } | undefined)?.key
    if (oldKey) await db.doc(`mcpKeys/${oldKey}`).delete()

    const key = crypto.randomBytes(24).toString('hex')
    await db.doc(`mcpKeys/${key}`).set({ uid, createdAt: Date.now() })
    await db.doc(`users/${uid}/meta/mcp`).set({ key, createdAt: Date.now() })
    return { ok: true, key }
})

export const mcpKeyRevoke = onCall({ region: REGION }, async (req) => {
    const uid = req.auth?.uid
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.')
    const existing = await db.doc(`users/${uid}/meta/mcp`).get()
    const oldKey = (existing.data() as { key?: string } | undefined)?.key
    if (oldKey) await db.doc(`mcpKeys/${oldKey}`).delete()
    await db.doc(`users/${uid}/meta/mcp`).delete()
    return { ok: true }
})
