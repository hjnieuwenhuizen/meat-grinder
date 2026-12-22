import * as crypto from 'crypto'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { db, REGION } from '../firebase.js'

const validKey = (key: unknown): key is string => typeof key === 'string' && /^[a-f0-9]{48}$/.test(key)

export const uidForKey = async (key: string | undefined | null): Promise<string | null> => {
    if (!validKey(key)) return null
    const uid: unknown = (await db.doc(`mcpKeys/${key}`).get()).get('uid')
    if (typeof uid !== 'string' || !uid || uid.includes('/')) return null
    const current = await db.doc(`users/${uid}/meta/mcp`).get()
    return current.get('key') === key ? uid : null
}

export async function replaceKey(uid: string, key: string | null): Promise<void> {
    const config = db.doc(`users/${uid}/meta/mcp`)
    await db.runTransaction(async (tx) => {
        const previous: unknown = (await tx.get(config)).get('key')
        // Older clients could write their own pointer, so verify both sides.
        if (validKey(previous)) {
            const index = db.doc(`mcpKeys/${previous}`)
            if ((await tx.get(index)).get('uid') === uid) tx.delete(index)
        }
        if (key) {
            const createdAt = Date.now()
            tx.create(db.doc(`mcpKeys/${key}`), { uid, createdAt })
            tx.set(config, { key, createdAt })
        } else tx.delete(config)
    })
}

export const mcpKeyGenerate = onCall({ region: REGION }, async (req) => {
    if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
    const key = crypto.randomBytes(24).toString('hex')
    await replaceKey(req.auth.uid, key)
    return { ok: true, key }
})

export const mcpKeyRevoke = onCall({ region: REGION }, async (req) => {
    if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
    await replaceKey(req.auth.uid, null)
    return { ok: true }
})
