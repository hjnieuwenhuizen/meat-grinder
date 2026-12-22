import { HttpsError, onRequest } from 'firebase-functions/v2/https'
import { logger } from 'firebase-functions'
import { REGION } from '../firebase.js'
import { syncIfStale } from '../garmin.js'
import { DATE_RX, localDateKey } from './dates.js'
import { goalsPayload, dayPayload, rangePayload } from './day.js'
import {
    foodsPayload,
    foodCreate,
    foodUpdate,
    libraryAudit,
    type LibraryApplyBody,
    libraryApply,
} from './library.js'
import {
    type LogSetsInput,
    exercisesPayload,
    logSets,
    workoutSummaryPayload,
    exerciseUpdate,
    type WorkoutChanges,
    workoutUpdate,
    workoutDelete,
} from './workouts.js'
import { type LogFoodInput, logFood, type EntryChanges, entryUpdate, entryDelete, logBody } from './diary.js'
import { recipesPayload, recipeGet, recipeCreate, recipeUpdate, logRecipe } from './recipes.js'
import { APP_GUIDE } from './guide.js'
import { uidForKey } from './keys.js'
import { openApiSchema } from './openapi.js'

export const api = onRequest({ region: REGION, memory: '256MiB', timeoutSeconds: 60 }, async (req, res) => {
    let path = (req.path.startsWith('/api') ? req.path.slice(4) : req.path) || '/'

    if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(req.method)) {
        res.status(405).json({ error: 'Method not allowed' })
        return
    }

    // keyed variant: /api/k/<key>/… carries the key in the URL so clients that
    // mangle auth headers (GPT Actions) can use Authentication: None
    let pathKey: string | null = null
    const keyed = path.match(/^\/k\/([a-f0-9]{48})(\/.*)?$/)
    if (keyed) {
        pathKey = keyed[1]
        path = keyed[2] || '/'
    }

    // behind the hosting rewrite the original domain arrives via x-forwarded-host
    const host = req.get('x-forwarded-host')?.split(',')[0].trim() || req.get('host') || 'localhost'

    // URLs can carry a personal key. Bodies and query strings can contain health data.
    const started = Date.now()
    res.on('finish', () => {
        const outcome = { method: req.method, status: res.statusCode, durationMs: Date.now() - started }
        if (res.statusCode >= 400) logger.warn('API request failed', outcome)
        else logger.info('API request', outcome)
    })

    if (req.method === 'GET' && path === '/guide') {
        res.type('text/markdown').send(APP_GUIDE)
        return
    }

    // schema is public — it contains no data or secrets (keyed variant embeds
    // the caller's own key in the server URL and needs no auth config)
    if (req.method === 'GET' && path === '/openapi.json') {
        res.json(openApiSchema(host, pathKey))
        return
    }

    const headerKey = req.get('x-api-key') ?? req.get('authorization')?.replace(/^(Bearer|Basic)\s+/i, '')
    const uid = await uidForKey(pathKey ?? headerKey?.trim())
    if (!uid) {
        res.status(401).json({ error: 'Invalid or missing X-API-Key. Generate one in Meat Grinder → Settings.' })
        return
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const foodIdMatch = path.match(/^\/foods\/([A-Za-z0-9]+)$/)

    try {
        if (req.method === 'GET' && path === '/library/audit') {
            res.json(await libraryAudit(uid))
            return
        }
        if (req.method === 'GET' && path === '/exercises') {
            res.json(await exercisesPayload(String(req.query.query ?? '')))
            return
        }
        if (req.method === 'POST' && path === '/recipes/log') {
            try {
                res.json(
                    await logRecipe(
                        uid,
                        body as {
                            recipeId: string
                            portions?: number
                            grams?: number
                            date?: string
                            meal?: string
                        },
                    ),
                )
            } catch (e) {
                res.status(400).json({ error: (e as Error).message })
            }
            return
        }
        if (req.method === 'GET' && path === '/workout/summary') {
            const date = String(req.query.date ?? '')
            if (!DATE_RX.test(date)) {
                res.status(400).json({ error: 'date (YYYY-MM-DD) query param is required' })
                return
            }
            try {
                res.json(await workoutSummaryPayload(uid, date, String(req.query.workoutId ?? '') || undefined))
            } catch (e) {
                res.status(400).json({ error: (e as Error).message })
            }
            return
        }
        if (req.method === 'PATCH' && path === '/exercise') {
            const { id, ...changes } = body as { id?: string; name?: string; addAliases?: string[] }
            if (!id) {
                res.status(400).json({ error: 'id is required — get ids from listExercises' })
                return
            }
            try {
                res.json(await exerciseUpdate(uid, id, changes))
            } catch (e) {
                if (e instanceof HttpsError) throw e
                res.status(400).json({ error: (e as Error).message })
            }
            return
        }
        if (req.method === 'PATCH' && path === '/workout') {
            const { date, workoutId, ...changes } = body as { date?: string; workoutId?: string } & WorkoutChanges
            if (!date || !DATE_RX.test(date) || !workoutId) {
                res.status(400).json({
                    error: 'date (YYYY-MM-DD) and workoutId are required — get ids from getDay',
                })
                return
            }
            try {
                res.json(await workoutUpdate(uid, date, workoutId, changes))
            } catch (e) {
                res.status(400).json({ error: (e as Error).message })
            }
            return
        }
        if (req.method === 'DELETE' && path === '/workout') {
            const date = String(req.query.date ?? '')
            const workoutId = String(req.query.workoutId ?? '')
            if (!DATE_RX.test(date) || !workoutId) {
                res.status(400).json({ error: 'date and workoutId query params are required' })
                return
            }
            try {
                res.json(await workoutDelete(uid, date, workoutId))
            } catch (e) {
                res.status(400).json({ error: (e as Error).message })
            }
            return
        }
        if (req.method === 'POST' && path === '/workout/sets') {
            try {
                res.json(await logSets(uid, body as unknown as LogSetsInput))
            } catch (e) {
                res.status(400).json({ error: (e as Error).message })
            }
            return
        }
        if (req.method === 'POST' && path === '/library/apply') {
            res.json(await libraryApply(uid, body as LibraryApplyBody))
            return
        }
        const recipeIdMatch = path.match(/^\/recipes\/([A-Za-z0-9]+)$/)
        if (req.method === 'GET' && path === '/recipes') {
            res.json(await recipesPayload(uid, String(req.query.query ?? '')))
        } else if (req.method === 'GET' && recipeIdMatch) {
            try {
                res.json(await recipeGet(uid, recipeIdMatch[1]))
            } catch (e) {
                res.status(404).json({ error: (e as Error).message })
            }
        } else if (req.method === 'POST' && path === '/recipes') {
            try {
                res.json(await recipeCreate(uid, body))
            } catch (e) {
                res.status(400).json({ error: (e as Error).message })
            }
        } else if (req.method === 'PATCH' && recipeIdMatch) {
            try {
                res.json(await recipeUpdate(uid, recipeIdMatch[1], body))
            } catch (e) {
                if (e instanceof HttpsError) throw e
                res.status(400).json({ error: (e as Error).message })
            }
        } else if (req.method === 'POST' && path === '/body') {
            const { date, ...input } = body as {
                date?: string
                weightKg: number
                bodyFatPct?: number
                muscleKg?: number
            }
            try {
                res.json(await logBody(uid, date && DATE_RX.test(date) ? date : localDateKey(), input))
            } catch (e) {
                res.status(400).json({ error: (e as Error).message })
            }
        } else if (req.method === 'PATCH' && path === '/entry') {
            const { date, entryId, ...changes } = body as { date?: string; entryId?: string } & EntryChanges
            if (!date || !DATE_RX.test(date) || !entryId) {
                res.status(400).json({ error: 'date (YYYY-MM-DD) and entryId are required — get ids from getDay' })
                return
            }
            try {
                res.json(await entryUpdate(uid, date, entryId, changes))
            } catch (e) {
                res.status(400).json({ error: (e as Error).message })
            }
        } else if (req.method === 'DELETE' && path === '/entry') {
            const date = String(req.query.date ?? '')
            const entryId = String(req.query.entryId ?? '')
            if (!DATE_RX.test(date) || !entryId) {
                res.status(400).json({
                    error: 'date (YYYY-MM-DD) and entryId query params are required — get ids from getDay',
                })
                return
            }
            try {
                res.json(await entryDelete(uid, date, entryId))
            } catch (e) {
                res.status(400).json({ error: (e as Error).message })
            }
        } else if (req.method === 'POST' && path === '/log') {
            try {
                res.json(await logFood(uid, body as LogFoodInput))
            } catch (e) {
                res.status(400).json({ error: (e as Error).message })
            }
        } else if (req.method === 'POST' && path === '/foods') {
            try {
                res.json(await foodCreate(uid, body))
            } catch (e) {
                res.status(400).json({ error: (e as Error).message })
            }
        } else if (req.method === 'PATCH' && foodIdMatch) {
            try {
                res.json(await foodUpdate(uid, foodIdMatch[1], body))
            } catch (e) {
                if (e instanceof HttpsError) throw e
                res.status(400).json({ error: (e as Error).message })
            }
        } else if (req.method !== 'GET') {
            res.status(404).json({ error: 'Unknown endpoint. See /api/openapi.json' })
        } else if (path === '/goals') {
            res.json(await goalsPayload(uid))
        } else if (path === '/day') {
            const date = String(req.query.date ?? '')
            if (!DATE_RX.test(date)) {
                res.status(400).json({ error: 'date must be YYYY-MM-DD' })
                return
            }
            const garminSync = await syncIfStale(uid)
            res.json({ garminSync, ...(await dayPayload(uid, date)) })
        } else if (path === '/range') {
            const start = String(req.query.start ?? '')
            const end = String(req.query.end ?? '')
            if (!DATE_RX.test(start) || !DATE_RX.test(end)) {
                res.status(400).json({ error: 'start and end must be YYYY-MM-DD' })
                return
            }
            const garminSync = await syncIfStale(uid)
            res.json({ garminSync, ...(await rangePayload(uid, start, end)) })
        } else if (path === '/foods') {
            res.json(await foodsPayload(uid, String(req.query.query ?? '')))
        } else {
            res.status(404).json({ error: 'Unknown endpoint. See /api/openapi.json' })
        }
    } catch (error) {
        if (error instanceof HttpsError) {
            res.status(error.httpErrorCode.status).json({ error: error.message })
            return
        }
        res.status(500).json({ error: 'Internal server error' })
    }
})
