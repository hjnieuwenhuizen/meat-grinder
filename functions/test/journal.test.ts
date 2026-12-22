import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sampleDays, sampleFoods, sampleSettings } from '../../src/demoData'
import { applyFuel, calorieStatus } from '../../src/lib/coach'
import { dayActions, goalFor, totalsOf } from '../../src/lib/diary'
import { dayReport } from '../../src/lib/llm'
import { proteinOptions } from '../../src/lib/portions'
import { stepsOf } from '../../src/lib/score'
import { fmtPace } from '../../src/lib/workouts'
import type { DayDoc } from '../../src/types'
import { fueledGoal } from '../src/api/day.js'
import { openApiSchema } from '../src/api/openapi.js'
import { editedMetrics } from '../src/workoutMetrics.js'

const date = '2026-12-22'
const sample = sampleDays(date)[date]

test('a suggestion can close the gap without changing the demo seed', () => {
    const goal = goalFor(sampleSettings, sample)
    const before = totalsOf(sample)
    const [{ food, ...portion }] = proteinOptions(
        sampleFoods,
        goal.protein - before.protein,
        goal.kcal - before.kcal,
    )
    let updated = sample
    dayActions(
        sample,
        (next) => {
            updated = next
        },
        sampleSettings,
    ).addEntry({ ...portion, id: 'test', name: food.name })
    assert.equal(totalsOf(updated).protein, 180)
    assert.equal(totalsOf(updated).kcal, 1860)
    assert.equal(totalsOf(sampleDays(date)[date]).kcal, 1740)
    assert.match(dayReport(date, updated, sampleSettings), /Whey isolate/)
})

test('portion rounding cannot exceed the remaining budget or suggest alcohol', () => {
    const [whey, yoghurt] = sampleFoods
    assert.deepEqual(proteinOptions([whey], 28, 59), [])
    assert.equal(proteinOptions([whey], 28, 119)[0].amount, 0.5)
    assert.equal(proteinOptions([yoghurt], 28, 167)[0].amount, 270)
    assert.deepEqual(proteinOptions([{ ...whey, alcohol: true }], 28, 200), [])
    assert.deepEqual(proteinOptions(sampleFoods, 28, 0), [])
    assert.deepEqual(proteinOptions(sampleFoods, 0, 500), [])
})

test('the first edit freezes goals and preserves legacy entries and step precedence', () => {
    const old: DayDoc = {
        training: false,
        entries: [{ ...sample.entries[0], grams: 80 }],
        workouts: [],
        health: { steps: 4 },
        steps: 7,
    }
    let updated = old
    dayActions(
        old,
        (next) => {
            updated = next
        },
        sampleSettings,
    ).setSleep(7)
    const changed = { ...sampleSettings, rest: { ...sampleSettings.rest, kcal: 3000 } }
    assert.equal(goalFor(changed, old).kcal, 3000)
    assert.equal(goalFor(changed, updated).kcal, 2050)
    assert.equal(stepsOf(updated), 4)
    assert.equal(stepsOf({ ...updated, garmin: { steps: 0 } }), 0)
    assert.match(dayReport(date, updated, changed), /80g/)
})

test('fuel thresholds, caps and estimates agree in the diary and API', () => {
    for (const [distance, expected] of [
        [5, 0],
        [10, 240],
        [40, 1000],
    ]) {
        const day = { ...sample, workouts: [{ ...sample.workouts[0], distance }] }
        const result = applyFuel(sampleSettings.training, day, sampleSettings.profile)
        assert.equal(result.fuel, expected)
        assert.deepEqual(fueledGoal(day, { ...sampleSettings }), result)
        assert.equal(result.goal.protein, sampleSettings.training.protein)
        assert.equal(applyFuel(sampleSettings.training, day, null).fuel, 0)
    }
    assert.equal(calorieStatus(2200, 2450, sample, sampleSettings.profile), 'outside')
    assert.equal(calorieStatus(2200, 3500, sample, sampleSettings.profile), 'surplus')
})

test('corrected distances update pace and handle second rollover', () => {
    assert.equal(editedMetrics('run', 26, 10).paceMinKm, 2.6)
    assert.equal(editedMetrics('ride', 45, 15).speedKmh, 20)
    assert.equal(editedMetrics('run', 26, 0).paceMinKm, null)
    assert.equal(fmtPace(4.999), '5:00 /km')
})

test('the public and keyed schemas expose the same operations', () => {
    const standard = openApiSchema('example.test')
    const keyed = openApiSchema('example.test', 'sample')
    assert.deepEqual(standard.paths, keyed.paths)
    assert.equal(standard.paths['/goals'].get.operationId, 'getGoals')
    assert.deepEqual(standard.security, [{ ApiKeyAuth: [] }])
    assert.equal(keyed.security, undefined)
    assert.equal(keyed.servers[0].url, 'https://example.test/api/k/sample')
})

test('a workout follows the day’s saved training preference after settings change', () => {
    const saved = { ...sampleSettings, trainingEnabled: false }
    const rest = { ...sample, training: false, workouts: [] }
    let next: DayDoc = rest
    dayActions(
        rest,
        (day) => {
            next = day
        },
        saved,
    ).addWorkout(sample.workouts[0])
    assert.equal(next.training, true)
    assert.equal(next.workouts.length, 1)
    dayActions(
        { ...rest, goals: undefined },
        (day) => {
            next = day
        },
        saved,
    ).addWorkout(sample.workouts[0])
    assert.equal(next.training, false)
})
