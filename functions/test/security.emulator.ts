import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import {
    assertFails,
    assertSucceeds,
    initializeTestEnvironment,
    type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
    collection,
    deleteDoc,
    deleteField,
    doc,
    getDoc,
    getDocs,
    increment,
    setDoc,
    updateDoc,
} from 'firebase/firestore'
import { db } from '../src/firebase.js'
import { replaceKey, uidForKey } from '../src/api/keys.js'
import { foodCreate, foodUpdate, libraryApply } from '../src/api/library.js'
import { recipeCreate, recipeUpdate } from '../src/api/recipes.js'
import { exerciseUpdate } from '../src/api/workouts.js'
import { publishStoredScore } from '../src/scores.js'

const projectId = 'demo-meat-grinder'
const date = '2025-03-04'
const family = 'families/ABCD2345EFGH'
const member = { name: 'A', photo: null, joinedAt: 1 }
const food = { name: 'Oats', kcal: 390, fat: 7, carbs: 66, protein: 17, ownerId: 'alice' }
let env: RulesTestEnvironment
const client = (uid: string) => env.authenticatedContext(uid).firestore()

before(async () => {
    assert.equal(process.env.GCLOUD_PROJECT, projectId)
    assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^(127\.0\.0\.1|localhost):[0-9]+$/)
    env = await initializeTestEnvironment({ projectId })
})
beforeEach(async () => env.clearFirestore())
after(async () => {
    await env?.cleanup()
    await db.terminate()
})

test('diaries, settings and sync metadata are isolated, including legacy days', async () => {
    const alice = client('alice')
    const bob = client('bob')
    const anon = env.unauthenticatedContext().firestore()
    const day = 'users/alice/days/' + date
    await assertSucceeds(setDoc(doc(alice, day), { entries: [{ grams: 100 }] }))
    await assertSucceeds(getDocs(collection(alice, 'users/alice/days')))
    await assertFails(getDoc(doc(bob, day)))
    await assertFails(setDoc(doc(bob, day), { entries: [] }))
    await assertFails(getDoc(doc(anon, day)))
    await assertFails(getDoc(doc(anon, 'foods/oats')))
    for (const key of ['settings', 'library', 'healthLog', 'family']) {
        await assertSucceeds(setDoc(doc(alice, 'users/alice/meta/' + key), {}))
        await assertFails(getDoc(doc(bob, 'users/alice/meta/' + key)))
    }
    for (const key of ['garmin', 'garminLog', 'mcp']) {
        const ref = doc(alice, 'users/alice/meta/' + key)
        await assertSucceeds(getDoc(ref))
        await assertFails(setDoc(ref, { key: 'test' }))
        await assertFails(getDoc(doc(bob, 'users/alice/meta/' + key)))
    }
    for (const path of [
        'garminUsers/alice',
        'mcpKeys/test',
        'users/alice/meta/garminTokens',
        'users/alice/meta/garminPending',
        'users/alice/meta/unknown',
    ]) {
        await assertFails(getDoc(doc(alice, path)))
        await assertFails(setDoc(doc(alice, path), {}))
    }
})

test('shared content has an immutable creator, with a narrow exception for usage counts', async () => {
    const alice = client('alice'),
        bob = client('bob')
    const ref = doc(alice, 'foods/oats'),
        other = doc(bob, 'foods/oats')
    await assertFails(setDoc(other, food))
    await assertFails(setDoc(ref, { ...food, kcal: -1 }))
    await assertFails(setDoc(ref, { ...food, privateData: 'extra' }))
    await assertSucceeds(setDoc(ref, food))
    await assertSucceeds(updateDoc(ref, { name: 'Rolled oats' }))
    await assertFails(updateDoc(ref, { ownerId: 'bob' }))
    await assertSucceeds(getDoc(other))
    await assertFails(updateDoc(other, { name: 'Other' }))
    await assertFails(deleteDoc(other))
    await assertFails(updateDoc(other, { used: 100, lastUsed: Date.now() }))
    await assertSucceeds(updateDoc(other, { used: increment(1), lastUsed: Date.now() }))
    await assertSucceeds(deleteDoc(ref))
    await db.doc('foods/old').set({ name: 'Legacy' })
    await assertFails(setDoc(doc(alice, 'foods/old'), food))
    await assertFails(deleteDoc(doc(alice, 'foods/old')))
    await assertSucceeds(
        setDoc(doc(alice, 'exercises/squat'), { ownerId: 'alice', name: 'Squat', used: 1, lastUsed: Date.now() }),
    )
    await assertSucceeds(updateDoc(doc(bob, 'exercises/squat'), { used: increment(1), lastUsed: Date.now() }))
    await assertFails(updateDoc(doc(bob, 'exercises/squat'), { name: 'Other' }))
    await assertFails(deleteDoc(doc(bob, 'exercises/squat')))
    await assertFails(setDoc(doc(alice, 'recipes/new'), { ownerId: 'alice', sections: [] }))
    await db.doc('recipes/one').set({ ownerId: 'alice' })
    await assertFails(deleteDoc(doc(bob, 'recipes/one')))
    await assertSucceeds(deleteDoc(doc(alice, 'recipes/one')))
})

test('family members can join, change their own photo and leave without editing anyone else', async () => {
    const alice = client('alice'),
        bob = client('bob')
    const a = doc(alice, family),
        b = doc(bob, family)
    await assertFails(setDoc(a, { members: {}, name: 'Team', createdAt: 1 }))
    await assertSucceeds(setDoc(a, { members: { alice: member }, name: 'Team', createdAt: 1 }))
    await assertFails(getDoc(b))
    await assertFails(getDocs(collection(bob, 'families')))
    await assertSucceeds(updateDoc(b, { 'members.bob': member }))
    await assertSucceeds(getDoc(b))
    await assertSucceeds(updateDoc(b, { 'members.bob.photo': 'data:image/jpeg;base64,YQ==' }))
    await assertFails(updateDoc(b, { 'members.alice': deleteField() }))
    await assertFails(updateDoc(b, { 'members.bob.weight': 80 }))
    await assertFails(updateDoc(b, { name: 'Changed' }))
    const c = family + '/challenges/steps'
    const challenge = { createdBy: 'alice', createdAt: 1, name: 'Steps', start: date, end: date, metric: 'steps' }
    await assertFails(setDoc(doc(bob, c), challenge))
    await assertSucceeds(setDoc(doc(alice, c), challenge))
    await assertFails(deleteDoc(doc(bob, c)))
    await assertSucceeds(deleteDoc(doc(alice, c)))
    await assertSucceeds(getDocs(collection(bob, family + '/scores')))
    await assertSucceeds(updateDoc(b, { 'members.bob': deleteField() }))
    await assertFails(getDocs(collection(bob, family + '/scores')))
})

test('only stored diary data and verified memberships determine published scores', async () => {
    const alice = client('alice')
    const globalPath = 'globalScores/alice_' + date
    const localPath = 'families/ABC234/scores/alice_' + date
    await assertSucceeds(setDoc(doc(alice, 'users/alice/meta/family'), { code: 'ABC234', global: true }))
    await assertSucceeds(
        setDoc(doc(alice, 'users/alice/days/' + date), { entries: [], steps: 7000, body: { weightKg: 90 } }),
    )
    await db.doc('families/ABC234').set({ members: { bob: member } })
    await publishStoredScore('alice', date)
    for (const path of [globalPath, localPath]) assert.equal((await db.doc(path).get()).exists, false)
    await assertSucceeds(updateDoc(doc(alice, 'families/ABC234'), { 'members.alice': member }))
    await assertFails(setDoc(doc(alice, 'globalUsers/alice'), { ...member, entries: [] }))
    await assertSucceeds(setDoc(doc(alice, 'globalUsers/alice'), member))
    await publishStoredScore('alice', date)
    for (const path of [globalPath, localPath]) {
        const score = (await getDoc(doc(alice, path))).data()!
        assert.equal(score.points, 2)
        assert.deepEqual(Object.keys(score).sort(), [
            'breakdown',
            'date',
            'km',
            'points',
            'steps',
            'uid',
            'updatedAt',
        ])
        await assertFails(setDoc(doc(alice, path), { ...score, points: 100 }))
        await assertFails(deleteDoc(doc(alice, path)))
    }
    await assert.rejects(publishStoredScore('alice', '2025-02-30'))
    await assert.rejects(publishStoredScore('alice', '2999-01-01'))
    await updateDoc(doc(alice, 'users/alice/days/' + date), { steps: 'private' })
    await assert.rejects(publishStoredScore('alice', date))
})

test('server operations authorize every item before writing and scope historical corrections to the caller', async () => {
    const { id } = await foodCreate('alice', food)
    const second = await foodCreate('bob', food)
    const recipe = await recipeCreate('alice', { name: 'Breakfast', sections: [{ ingredients: [] }] })
    await db.doc('exercises/squat').set({ ownerId: 'alice', name: 'Squat' })
    await db.doc('foods/old').set({ name: 'Old' })
    await assert.rejects(foodUpdate('bob', id, { kcal: 1 }), { code: 'permission-denied' })
    await assert.rejects(foodUpdate('alice', 'old', { kcal: 1 }), { code: 'permission-denied' })
    await assert.rejects(recipeUpdate('bob', recipe.id, { name: 'Other' }), { code: 'permission-denied' })
    await assert.rejects(exerciseUpdate('bob', 'squat', { name: 'Other' }), { code: 'permission-denied' })
    await assert.rejects(libraryApply('alice', { updates: [{ id, kcal: 1 }], deletes: [second.id] }), {
        code: 'permission-denied',
    })
    await assert.rejects(libraryApply('alice', { merges: [{ keepId: id, removeIds: [second.id] }] }), {
        code: 'permission-denied',
    })
    assert.equal((await db.doc('foods/' + id).get()).get('kcal'), 390)
    const diary = (uid: string) => db.doc('users/' + uid + '/days/' + date)
    for (const uid of ['alice', 'bob'])
        await diary(uid).set({ entries: [{ name: 'Oats', grams: 100, kcal: 390 }] })
    const result = await libraryApply('alice', { updates: [{ id, kcal: 400 }], retrofitDiaries: true })
    assert.equal(result.usersTouched, 1)
    assert.equal((await diary('alice').get()).get('entries')[0].kcal, 400)
    assert.equal((await diary('bob').get()).get('entries')[0].kcal, 390)
})

test('key rotation and revocation preserve other accounts even with stale legacy metadata', async () => {
    const first = 'a'.repeat(48),
        next = 'b'.repeat(48)
    await replaceKey('alice', first)
    await db.doc('users/bob/meta/mcp').set({ key: first })
    await replaceKey('bob', null)
    assert.equal(await uidForKey(first), 'alice')
    await replaceKey('alice', next)
    assert.equal(await uidForKey(first), null)
    assert.equal(await uidForKey(next), 'alice')
    await replaceKey('alice', null)
    assert.equal(await uidForKey(next), null)
})
