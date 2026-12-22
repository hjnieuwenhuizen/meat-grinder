import { z } from 'zod'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { onRequest } from 'firebase-functions/v2/https'
import { logger } from 'firebase-functions'
import { REGION } from './firebase.js'
import { syncIfStale } from './garmin.js'
import { DATE_RX, localDateKey } from './api/dates.js'
import { goalsPayload, dayPayload, rangePayload } from './api/day.js'
import {
    foodsPayload,
    foodCreate,
    foodUpdate,
    libraryAudit,
    type LibraryApplyBody,
    libraryApply,
} from './api/library.js'
import {
    type LogSetsInput,
    exercisesPayload,
    logSets,
    workoutSummaryPayload,
    exerciseUpdate,
    type WorkoutChanges,
    workoutUpdate,
    workoutDelete,
} from './api/workouts.js'
import { type LogFoodInput, logFood, type EntryChanges, entryUpdate, entryDelete, logBody } from './api/diary.js'
import { recipesPayload, recipeGet, recipeCreate, recipeUpdate, logRecipe } from './api/recipes.js'
import { APP_GUIDE } from './api/guide.js'
import { uidForKey } from './api/keys.js'

const text = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 1) }] })

function buildServer(uid: string): McpServer {
    const server = new McpServer({ name: 'meat-grinder', version: '1.1.0' })

    // The SDK turns handler exceptions into results before they reach the HTTP handler.
    const rawRegister = server.registerTool.bind(server) as (...a: unknown[]) => unknown
    ;(server as unknown as { registerTool: (...a: unknown[]) => unknown }).registerTool = (
        name: unknown,
        cfg: unknown,
        handler: unknown,
    ) =>
        rawRegister(name, cfg, async (...args: unknown[]) => {
            const t0 = Date.now()
            try {
                const out = await (handler as (...a: unknown[]) => Promise<unknown>)(...args)
                logger.info(`mcp ${String(name)} ok ${Date.now() - t0}ms`)
                return out
            } catch (e) {
                logger.warn('MCP tool failed', { name, durationMs: Date.now() - t0 })
                throw e
            }
        })

    const zSet = z.object({
        exercise: z.string().min(1).describe('Use exact names from list_exercises where possible'),
        weightKg: z
            .number()
            .positive()
            .optional()
            .describe('External load; for dumbbells set loadPerHand=true and give the PER-HAND weight'),
        reps: z.number().int().positive().optional(),
        warmup: z.boolean().optional().describe('legacy warm-up flag (same as setType=warmup)'),
        toFailure: z.boolean().optional().describe('taken to muscular failure'),
        setType: z.enum(['warmup', 'working', 'drop', 'backoff']).optional(),
        parentSetId: z.string().optional().describe('the set this drop/backoff extends (id from get_day)'),
        loadType: z
            .enum(['external', 'bodyweight', 'assistance'])
            .optional()
            .describe(
                'assistance = machine-assisted (dips/pull-ups); assistanceKg is HELP, never counted as volume — less assistance over time = progress',
            ),
        assistanceKg: z.number().positive().optional(),
        equipment: z.enum(['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'other']).optional(),
        loadPerHand: z.boolean().optional().describe('weightKg is per hand — tonnage counts both hands (2×)'),
        groupId: z.string().optional().describe('same id for all sets in a superset/circuit'),
        groupType: z.enum(['superset', 'tri-set', 'giant-set', 'circuit']).optional(),
        round: z.number().int().positive().optional().describe('round number within the group'),
        rir: z.number().min(0).max(10).optional().describe('reps in reserve'),
        rpe: z.number().min(1).max(10).optional(),
        tempo: z.string().max(30).optional().describe('e.g. "3-1-1-1" or "slow"'),
        note: z.string().max(200).optional().describe('e.g. "slow eccentric, hard squeeze"'),
    })

    server.registerTool(
        'get_goals',
        {
            description:
                "The user's daily macro goals (rest day and, if enabled, training day). Protein is a hard target; carbs/fat are flexible; exercise burn is never added back to the calorie budget.",
        },
        async () => text(await goalsPayload(uid)),
    )

    server.registerTool(
        'get_day',
        {
            description:
                'Full diary for one day: every food entry (with id — needed for update_entry/delete_entry — meal slot, amounts, macros, alcohol flags), workouts, sleep, steps, resting heart rate, totals and goals.',
            inputSchema: { date: z.string().regex(DATE_RX).describe('Date as YYYY-MM-DD') },
        },
        async ({ date }) => {
            const garminSync = await syncIfStale(uid)
            return text({ garminSync, ...(await dayPayload(uid, date)) })
        },
    )

    server.registerTool(
        'get_range',
        {
            description:
                'Per-day summaries (totals, goals, sleep, steps, resting HR, workouts, alcohol) plus averages over a date range. Use for weekly/monthly reviews and trends. Max 62 days.',
            inputSchema: {
                start_date: z.string().regex(DATE_RX).describe('First day, YYYY-MM-DD'),
                end_date: z.string().regex(DATE_RX).describe('Last day, YYYY-MM-DD (inclusive)'),
            },
        },
        async ({ start_date, end_date }) => {
            const garminSync = await syncIfStale(uid)
            return text({ garminSync, ...(await rangePayload(uid, start_date, end_date)) })
        },
    )

    server.registerTool(
        'search_foods',
        {
            description:
                "Search the user's personal food/drink library (macros per 100g/ml or per scoop/unit). Returns ids usable with update_food.",
            inputSchema: {
                query: z
                    .string()
                    .describe('Case-insensitive substring of the food name; empty returns everything (max 30)'),
            },
        },
        async ({ query }) => text(await foodsPayload(uid, query)),
    )

    const foodFields = {
        unit: z
            .enum(['g', 'ml', 'scoop', 'unit'])
            .optional()
            .describe('g/ml → macros per 100; scoop/unit → macros per 1'),
        kcal: z.number().min(0).optional(),
        protein: z.number().min(0).optional().describe('grams'),
        carbs: z.number().min(0).optional().describe('grams'),
        fat: z.number().min(0).optional().describe('grams'),
        serving: z.number().positive().optional().describe('default portion in g/ml (per-100 foods only)'),
        alcohol: z.boolean().optional().describe('alcoholic drinks are shown in red and tracked'),
        alcoholG: z.number().min(0).optional().describe('grams of pure alcohol per basis'),
    }

    server.registerTool(
        'add_food',
        {
            description:
                "Add a food or drink to the user's library. Macros are per 100 for unit g/ml, per 1 for scoop/unit.",
            inputSchema: { name: z.string().min(1), ...foodFields, kcal: z.number().min(0) },
        },
        async (input) => text(await foodCreate(uid, input as Record<string, unknown>)),
    )

    server.registerTool(
        'log_food',
        {
            description:
                "Log something the user ate into today's diary (or a given date). Two modes: pass foodId (from search_foods) + amount in the food's own basis (grams/ml for per-100 foods, scoops/units otherwise), OR pass name + kcal (+ protein/carbs/fat) for a one-off. Returns the updated day totals and remaining budget.",
            inputSchema: {
                foodId: z.string().optional().describe('Library food id from search_foods'),
                amount: z
                    .number()
                    .positive()
                    .optional()
                    .describe('Amount in the food basis; defaults to the food serving / 100g / 1 unit'),
                name: z.string().min(1).optional().describe('One-off mode: what was eaten'),
                kcal: z.number().min(0).optional().describe('One-off mode: total calories eaten'),
                protein: z.number().min(0).optional().describe('grams'),
                carbs: z.number().min(0).optional().describe('grams'),
                fat: z.number().min(0).optional().describe('grams'),
                alcohol: z.boolean().optional(),
                alcoholG: z.number().min(0).optional().describe('grams of pure alcohol'),
                meal: z
                    .enum(['breakfast', 'snack1', 'lunch', 'snack2', 'supper', 'snack3'])
                    .optional()
                    .describe('Meal slot; defaults to the slot matching the current time'),
                date: z.string().regex(DATE_RX).optional().describe('YYYY-MM-DD, defaults to today'),
            },
        },
        async (input) => text(await logFood(uid, input as LogFoodInput)),
    )

    server.registerTool(
        'log_body',
        {
            description:
                "Log the user's weigh-in for a day: weight (kg) required, body fat %% and skeletal muscle kg optional. Updates the profile weight so future calculations stay honest.",
            inputSchema: {
                weightKg: z.number().min(30).max(300),
                bodyFatPct: z.number().positive().max(75).optional(),
                muscleKg: z.number().positive().max(100).optional(),
                date: z.string().regex(DATE_RX).optional().describe('YYYY-MM-DD, defaults to today'),
            },
        },
        async ({ date, ...input }) =>
            text(await logBody(uid, date && DATE_RX.test(date) ? date : localDateKey(), input)),
    )

    server.registerTool(
        'update_entry',
        {
            description:
                'Edit a diary entry (get its id from get_day). Changing only `amount` on a measured entry rescales its macros proportionally; explicit macro values override. Returns updated day totals and remaining budget.',
            inputSchema: {
                date: z.string().regex(DATE_RX).describe('Day the entry is on, YYYY-MM-DD'),
                entryId: z.string().min(1),
                name: z.string().min(1).optional(),
                amount: z
                    .number()
                    .positive()
                    .optional()
                    .describe('New amount in the entry unit — rescales macros unless macros are also given'),
                kcal: z.number().min(0).optional(),
                protein: z.number().min(0).optional(),
                carbs: z.number().min(0).optional(),
                fat: z.number().min(0).optional(),
                meal: z.enum(['breakfast', 'snack1', 'lunch', 'snack2', 'supper', 'snack3']).optional(),
                alcohol: z.boolean().optional(),
                alcoholG: z.number().min(0).optional(),
            },
        },
        async ({ date, entryId, ...changes }) =>
            text(await entryUpdate(uid, date, entryId, changes as EntryChanges)),
    )

    server.registerTool(
        'delete_entry',
        {
            description:
                'Delete a diary entry (get its id from get_day). Returns updated day totals and remaining budget.',
            inputSchema: {
                date: z.string().regex(DATE_RX).describe('Day the entry is on, YYYY-MM-DD'),
                entryId: z.string().min(1),
            },
        },
        async ({ date, entryId }) => text(await entryDelete(uid, date, entryId)),
    )

    const recipeShape = {
        name: z.string().min(1).optional(),
        emoji: z.string().max(8).optional(),
        portions: z.number().int().min(1).max(64).optional(),
        batchGrams: z
            .number()
            .positive()
            .optional()
            .describe('weighed cooked batch in grams — enables logging by grams'),
        notes: z.string().max(2000).optional(),
        sections: z
            .array(
                z.object({
                    title: z.string(),
                    method: z.string().default(''),
                    ingredients: z.array(
                        z.object({
                            name: z.string().min(1),
                            qty: z.number().min(0).default(0),
                            unit: z.string().default('unit'),
                            kcal: z.number().min(0).optional(),
                            protein: z.number().min(0).optional(),
                            carbs: z.number().min(0).optional(),
                            fat: z.number().min(0).optional(),
                            optional: z.boolean().optional(),
                        }),
                    ),
                }),
            )
            .optional(),
    }

    server.registerTool(
        'how_the_app_works',
        {
            description:
                "READ THIS FIRST: the app's philosophy, goal model (snapshots, endurance fuel, guardrails), data semantics and recommended tool flows. Call it once per conversation before coaching.",
        },
        async () => ({ content: [{ type: 'text' as const, text: APP_GUIDE }] }),
    )

    server.registerTool(
        'search_recipes',
        {
            description:
                "List/search the user's saved recipes with per-portion macros and ids (needed for get_recipe / update_recipe).",
            inputSchema: { query: z.string().describe('Substring of the recipe name; empty lists all (max 30)') },
        },
        async ({ query }) => text(await recipesPayload(uid, query)),
    )

    server.registerTool(
        'get_recipe',
        {
            description:
                'Full recipe: sections with ingredients (qty, unit, macros for the stated qty), methods, portions, notes.',
            inputSchema: { id: z.string().min(1) },
        },
        async ({ id }) => text(await recipeGet(uid, id)),
    )

    server.registerTool(
        'add_recipe',
        {
            description:
                "Save a recipe. Sections keep each component's ingredients AND method together. Ingredient macros are for the STATED qty (not per 100g) and may be omitted when unknown.",
            inputSchema: { ...recipeShape, name: z.string().min(1), sections: recipeShape.sections!.unwrap() },
        },
        async (input) => text(await recipeCreate(uid, input as Record<string, unknown>)),
    )

    server.registerTool(
        'update_recipe',
        {
            description:
                'Update a recipe (id from search_recipes). Send the fields to replace — sending sections replaces ALL sections, so send the complete corrected list (ideal for filling in missing macros).',
            inputSchema: { id: z.string().min(1), ...recipeShape },
        },
        async ({ id, ...input }) => text(await recipeUpdate(uid, id, input as Record<string, unknown>)),
    )

    server.registerTool(
        'log_recipe',
        {
            description:
                "Log a saved recipe into the diary by PORTIONS or by GRAMS (id from search_recipes). Grams scale from the recipe's batch weight — weighed (batchGrams) or estimated from g/ml ingredients; search_recipes shows which and the per100g macros.",
            inputSchema: {
                recipeId: z.string().min(1),
                portions: z.number().positive().optional().describe('e.g. 1.5 — default 1 when grams not given'),
                grams: z.number().positive().optional().describe('weighed amount eaten; wins over portions'),
                meal: z.enum(['breakfast', 'snack1', 'lunch', 'snack2', 'supper', 'snack3']).optional(),
                date: z.string().regex(DATE_RX).optional(),
            },
        },
        async (input) => text(await logRecipe(uid, input)),
    )

    server.registerTool(
        'update_food',
        {
            description:
                'Edit an existing library food. Get the id from search_foods. Only provided fields change.',
            inputSchema: { id: z.string().min(1), name: z.string().min(1).optional(), ...foodFields },
        },
        async ({ id, ...changes }) => text(await foodUpdate(uid, id, changes as Record<string, unknown>)),
    )

    server.registerTool(
        'list_exercises',
        {
            description:
                'The shared exercise library, frecency-sorted (most-used first). Use the exact names when logging sets so history groups cleanly.',
            inputSchema: { query: z.string().describe('Substring filter; empty lists all (max 100)') },
        },
        async ({ query }) => text(await exercisesPayload(query)),
    )

    server.registerTool(
        'update_workout',
        {
            description:
                "Edit a workout (id from get_day): type, name, minutes, kcal, distance, meal placement — and sets. Sending sets REPLACES the whole list, so send the complete corrected sets (ideal for fixing a typo'd weight or adding warmup flags).",
            inputSchema: {
                date: z.string().regex(DATE_RX),
                workoutId: z.string().min(1),
                type: z
                    .enum([
                        'push',
                        'legs',
                        'pull',
                        'strength',
                        'run',
                        'walk',
                        'ride',
                        'swim',
                        'hike',
                        'stairs',
                        'cardio',
                        'other',
                    ])
                    .optional(),
                name: z.string().optional(),
                minutes: z.number().min(0).optional(),
                kcal: z.number().min(0).optional(),
                distanceKm: z.number().min(0).optional(),
                when: z.enum(['before', 'after']).optional(),
                meal: z.enum(['breakfast', 'snack1', 'lunch', 'snack2', 'supper', 'snack3']).optional(),
                sets: z.array(zSet).optional().describe('REPLACES all sets on the workout'),
            },
        },
        async ({ date, workoutId, ...changes }) =>
            text(await workoutUpdate(uid, date, workoutId, changes as WorkoutChanges)),
    )

    server.registerTool(
        'get_workout_summary',
        {
            description:
                "Progression view of a gym session: per-exercise sets/reps/volume/best set/avg RIR-RPE, workout totals by set type, honest external tonnage (per-hand doubled; warm-ups, bodyweight and assisted sets excluded), plus each exercise's previous session for comparison. Omit workoutId for the day's last sets-workout.",
            inputSchema: {
                date: z.string().regex(DATE_RX),
                workoutId: z.string().optional(),
            },
        },
        async ({ date, workoutId }) => text(await workoutSummaryPayload(uid, date, workoutId)),
    )

    server.registerTool(
        'update_exercise',
        {
            description:
                'Rename a library exercise or add aliases so variant names ("Pec Deck", "Rope Pushdown") resolve to one canonical movement and history never fragments. Get ids from list_exercises.',
            inputSchema: {
                id: z.string().min(1),
                name: z.string().min(1).optional(),
                addAliases: z.array(z.string().min(1)).optional(),
            },
        },
        async ({ id, ...changes }) => text(await exerciseUpdate(uid, id, changes)),
    )

    server.registerTool(
        'delete_workout',
        {
            description: 'Delete a workout from a day (id from get_day).',
            inputSchema: { date: z.string().regex(DATE_RX), workoutId: z.string().min(1) },
        },
        async ({ date, workoutId }) => text(await workoutDelete(uid, date, workoutId)),
    )

    server.registerTool(
        'library_audit',
        {
            description:
                'Stress-test the SHARED library: every food with computed kcal-vs-macros drift (4/4/9 + 7×alcohol), duplicate-name groups, missing-macro flags, and recipes with incomplete ingredient macros. Verify branded items against label knowledge, then PRESENT a cleanup plan to the user — only call library_apply after they explicitly confirm.',
        },
        async () => text(await libraryAudit(uid)),
    )

    server.registerTool(
        'log_sets',
        {
            description:
                "Log gym sets live during a session ('bench 4x8 at 80'). Appends to today's open strength card or starts one (type push/legs/pull/strength). When the user's watch syncs its strength activity afterwards, it MERGES onto the same card — duration/kcal/HR attach, no duplicate. Marks the day as a training day.",
            inputSchema: {
                sets: z.array(zSet).min(1).describe('One element per set — repeat the exercise name for each set'),
                type: z.enum(['push', 'legs', 'pull', 'strength']).optional().describe("Defaults to 'strength'"),
                date: z.string().regex(DATE_RX).optional().describe('YYYY-MM-DD, defaults to today'),
            },
        },
        async (input) => text(await logSets(uid, input as LogSetsInput)),
    )

    server.registerTool(
        'library_apply',
        {
            description:
                'Only change items the caller created. Apply a user-CONFIRMED library cleanup. updates: corrected macros/names per food id. merges: keep one id, delete the rest (diaries unaffected — entries bake macros in). deletes: junk ids. retrofitDiaries=true also rewrites diary entries logged from each corrected food (exact name match, rescaled by amount) in the signed-in user’s own diary only — never use without the user explicitly agreeing to that.',
            inputSchema: {
                updates: z
                    .array(z.object({ id: z.string().min(1), name: z.string().min(1).optional(), ...foodFields }))
                    .optional(),
                merges: z
                    .array(z.object({ keepId: z.string().min(1), removeIds: z.array(z.string().min(1)).min(1) }))
                    .optional(),
                deletes: z.array(z.string().min(1)).optional(),
                retrofitDiaries: z
                    .boolean()
                    .optional()
                    .describe('Also rewrite matching diary entries with the corrected macros'),
            },
        },
        async (input) => text(await libraryApply(uid, input as LibraryApplyBody)),
    )

    return server
}

export const mcp = onRequest({ region: REGION, memory: '256MiB', timeoutSeconds: 120 }, async (req, res) => {
    // key is the last path segment: /mcp/<key> (hosting rewrite) or /<key> (direct)
    const segments = req.path.split('/').filter((s) => s && s !== 'mcp')
    const uid = await uidForKey(segments[segments.length - 1])

    if (!uid) {
        res.status(401).json({ error: 'Invalid or missing MCP key. Generate one in Meat Grinder → Settings.' })
        return
    }

    if (req.method !== 'POST') {
        // stateless server: no SSE stream or session teardown to offer
        res.status(405).json({
            jsonrpc: '2.0',
            error: { code: -32000, message: 'Method not allowed. POST JSON-RPC messages to this endpoint.' },
            id: null,
        })
        return
    }

    try {
        const server = buildServer(uid)
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
        res.on('close', () => {
            void transport.close()
            void server.close()
        })
        await server.connect(transport)
        await transport.handleRequest(req, res, req.body)
    } catch {
        logger.error('MCP request failed')
        if (!res.headersSent) {
            res.status(500).json({
                jsonrpc: '2.0',
                error: { code: -32603, message: 'Internal server error' },
                id: null,
            })
        }
    }
})
