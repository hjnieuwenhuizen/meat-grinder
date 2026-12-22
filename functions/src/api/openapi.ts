const MACROS_SCHEMA = {
    type: 'object',
    properties: {
        kcal: { type: 'number' },
        protein: { type: 'number' },
        carbs: { type: 'number' },
        fat: { type: 'number' },
    },
}

const WORKOUT_SCHEMA = {
    type: 'object',
    properties: {
        type: { type: 'string' },
        name: { type: ['string', 'null'] },
        minutes: { type: ['number', 'null'] },
        kcalBurned: { type: ['number', 'null'] },
        distanceKm: { type: ['number', 'null'] },
        paceMinPerKm: { type: ['number', 'null'] },
        speedKmh: { type: ['number', 'null'] },
        slot: { type: ['string', 'null'] },
        when: { type: ['string', 'null'] },
    },
}

const DAY_SUMMARY_PROPS = {
    date: { type: 'string' },
    enduranceFuelKcal: { type: ['number', 'null'] },
    trainingDay: { type: 'boolean' },
    goal: { ...MACROS_SCHEMA, type: ['object', 'null'] },
    totals: MACROS_SCHEMA,
    sleepHours: { type: ['number', 'null'] },
    steps: { type: ['number', 'null'] },
    restingHeartRate: { type: ['number', 'null'] },
    wellness: {
        type: ['object', 'null'],
        description:
            'Garmin wellness: sleepScore, hrv, hrvStatus, readiness, readinessLevel, bodyBattery/High/Low, stress, stressMax, spo2, respiration, intensityMin, floors, activeKcal (informational)',
    },
    alcohol: {
        type: ['object', 'null'],
        properties: { kcal: { type: 'number' }, pureAlcoholGrams: { type: 'number' } },
    },
    workouts: { type: 'array', items: WORKOUT_SCHEMA },
}

const FOOD_INPUT_PROPS = {
    name: { type: 'string', description: 'Food or drink name' },
    unit: {
        type: 'string',
        enum: ['g', 'ml', 'scoop', 'unit'],
        description: 'g/ml → macros per 100; scoop/unit → macros per 1',
    },
    kcal: { type: 'number' },
    protein: { type: 'number', description: 'grams' },
    carbs: { type: 'number', description: 'grams' },
    fat: { type: 'number', description: 'grams' },
    serving: { type: ['number', 'null'], description: 'default portion in g/ml (per-100 foods only)' },
    alcohol: { type: 'boolean', description: 'alcoholic drinks are shown in red and tracked' },
    alcoholG: { type: ['number', 'null'], description: 'grams of pure alcohol per basis' },
}

export const openApiSchema = (host: string, pathKey: string | null = null) => ({
    openapi: '3.1.0',
    info: {
        title: 'Meat Grinder diary',
        description:
            "Access to the user's nutrition diary. Protein is a hard daily target; carbs/fat are flexible against the calorie budget; only endurance fuel increases the daily budget.",
        version: '1.1.0',
    },
    // keyed variant: the key rides in the base URL — no auth headers involved
    servers: [{ url: pathKey ? `https://${host}/api/k/${pathKey}` : `https://${host}/api` }],
    ...(pathKey ? {} : { security: [{ ApiKeyAuth: [] }] }),
    components: {
        schemas: {},
        ...(pathKey
            ? {}
            : {
                  securitySchemes: {
                      ApiKeyAuth: { type: 'apiKey', in: 'header', name: 'X-API-Key' },
                  },
              }),
    },
    paths: {
        '/guide': {
            get: {
                operationId: 'howTheAppWorks',
                summary:
                    'READ THIS FIRST: app philosophy, goal model (snapshots, endurance fuel, deficit guardrails), data semantics and recommended action flows. Call once per conversation before coaching.',
                security: [],
                responses: {
                    '200': {
                        description: 'Markdown guide',
                        content: { 'text/markdown': { schema: { type: 'string' } } },
                    },
                },
            },
        },
        '/goals': {
            get: {
                operationId: 'getGoals',
                summary: 'Daily macro goals (rest + training day)',
                responses: {
                    '200': {
                        description: 'Goals',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        trainingEnabled: { type: 'boolean' },
                                        rest: MACROS_SCHEMA,
                                        training: MACROS_SCHEMA,
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/day': {
            get: {
                operationId: 'getDay',
                summary: 'Full diary for one day: entries, workouts, sleep, steps, resting HR, totals, goals',
                parameters: [
                    {
                        name: 'date',
                        in: 'query',
                        required: true,
                        schema: { type: 'string' },
                        description: 'YYYY-MM-DD',
                    },
                ],
                responses: {
                    '200': {
                        description: 'Day diary',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        ...DAY_SUMMARY_PROPS,
                                        entries: {
                                            type: 'array',
                                            items: {
                                                type: 'object',
                                                properties: {
                                                    name: { type: 'string' },
                                                    amount: { type: ['number', 'null'] },
                                                    unit: { type: ['string', 'null'] },
                                                    mealSlot: { type: ['string', 'null'] },
                                                    alcohol: { type: 'boolean' },
                                                    ...MACROS_SCHEMA.properties,
                                                },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/range': {
            get: {
                operationId: 'getRange',
                summary: 'Per-day summaries and averages over a date range (max 62 days)',
                parameters: [
                    {
                        name: 'start',
                        in: 'query',
                        required: true,
                        schema: { type: 'string' },
                        description: 'YYYY-MM-DD',
                    },
                    {
                        name: 'end',
                        in: 'query',
                        required: true,
                        schema: { type: 'string' },
                        description: 'YYYY-MM-DD inclusive',
                    },
                ],
                responses: {
                    '200': {
                        description: 'Range summary',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        days: {
                                            type: 'array',
                                            items: { type: 'object', properties: DAY_SUMMARY_PROPS },
                                        },
                                        daysLogged: { type: 'number' },
                                        averagesOverLoggedDays: { ...MACROS_SCHEMA, type: ['object', 'null'] },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/log': {
            post: {
                operationId: 'logFood',
                summary:
                    "Log something the user ate into today's diary (or a given date). Pass foodId (from searchFoods) + amount in the food's basis, OR name + kcal (+ macros) for a one-off. Returns updated totals and remaining budget.",
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                properties: {
                                    foodId: {
                                        type: 'string',
                                        description: 'Library food id from searchFoods (library mode)',
                                    },
                                    amount: {
                                        type: 'number',
                                        description:
                                            "Amount in the food's basis: grams/ml for per-100 foods, scoops/units otherwise. Defaults to serving / 100 / 1",
                                    },
                                    name: { type: 'string', description: 'One-off mode: what was eaten' },
                                    kcal: {
                                        type: 'number',
                                        description: 'One-off mode: total calories eaten (required for one-off)',
                                    },
                                    protein: { type: 'number', description: 'grams' },
                                    carbs: { type: 'number', description: 'grams' },
                                    fat: { type: 'number', description: 'grams' },
                                    alcohol: { type: 'boolean' },
                                    alcoholG: { type: 'number', description: 'grams of pure alcohol' },
                                    meal: {
                                        type: 'string',
                                        enum: ['breakfast', 'snack1', 'lunch', 'snack2', 'supper', 'snack3'],
                                        description: 'Defaults to the slot matching the current time',
                                    },
                                    date: { type: 'string', description: 'YYYY-MM-DD, defaults to today' },
                                },
                            },
                        },
                    },
                },
                responses: {
                    '200': {
                        description: 'Logged entry + updated day totals',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        ok: { type: 'boolean' },
                                        date: { type: 'string' },
                                        logged: {
                                            type: 'object',
                                            properties: {
                                                name: { type: 'string' },
                                                mealSlot: { type: 'string' },
                                                ...MACROS_SCHEMA.properties,
                                            },
                                        },
                                        totals: MACROS_SCHEMA,
                                        goal: { ...MACROS_SCHEMA, type: ['object', 'null'] },
                                        remaining: { ...MACROS_SCHEMA, type: ['object', 'null'] },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/recipes': {
            get: {
                operationId: 'searchRecipes',
                summary: "List/search the user's recipes with per-portion macros and ids",
                parameters: [
                    {
                        name: 'query',
                        in: 'query',
                        required: false,
                        schema: { type: 'string' },
                        description: 'Substring of recipe name',
                    },
                ],
                responses: {
                    '200': {
                        description: 'Recipes',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'array',
                                    items: {
                                        type: 'object',
                                        properties: {
                                            id: { type: 'string' },
                                            name: { type: 'string' },
                                            emoji: { type: ['string', 'null'] },
                                            portions: { type: 'number' },
                                            batchGrams: { type: ['number', 'null'] },
                                            batchGramsSource: { type: ['string', 'null'] },
                                            per100g: { ...MACROS_SCHEMA, nullable: true },
                                            wholeDish: MACROS_SCHEMA,
                                            perPortion: MACROS_SCHEMA,
                                            ingredientsMissingMacros: { type: 'number' },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
            post: {
                operationId: 'addRecipe',
                summary:
                    'Save a recipe: sections keep each component ingredients + method together; ingredient macros are for the stated qty and may be omitted when unknown',
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['name', 'sections'],
                                properties: {
                                    name: { type: 'string' },
                                    emoji: { type: 'string' },
                                    portions: { type: 'number', description: 'servings the whole recipe makes' },
                                    batchGrams: {
                                        type: 'number',
                                        description:
                                            'weighed cooked batch in grams (optional) — enables logging by grams',
                                    },
                                    notes: { type: 'string' },
                                    sections: {
                                        type: 'array',
                                        description:
                                            'one section per component (sauce / protein / wrap), method included',
                                        items: {
                                            type: 'object',
                                            required: ['title', 'ingredients'],
                                            properties: {
                                                title: { type: 'string' },
                                                method: {
                                                    type: 'string',
                                                    description: 'plain text, steps separated by newlines',
                                                },
                                                ingredients: {
                                                    type: 'array',
                                                    items: {
                                                        type: 'object',
                                                        required: ['name'],
                                                        properties: {
                                                            name: { type: 'string' },
                                                            qty: { type: 'number' },
                                                            unit: {
                                                                type: 'string',
                                                                description:
                                                                    'g, ml, tbsp, tsp, cloves, tins, unit…',
                                                            },
                                                            kcal: {
                                                                type: 'number',
                                                                description: 'for the STATED qty, not per 100g',
                                                            },
                                                            protein: { type: 'number' },
                                                            carbs: { type: 'number' },
                                                            fat: { type: 'number' },
                                                            optional: { type: 'boolean' },
                                                        },
                                                    },
                                                },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
                responses: {
                    '200': {
                        description: 'Created recipe',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: { ok: { type: 'boolean' }, id: { type: 'string' } },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/recipes/{id}': {
            get: {
                operationId: 'getRecipe',
                summary: 'Full recipe with sections, ingredient macros, methods, portions, notes',
                parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
                responses: {
                    '200': {
                        description: 'Recipe',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: { id: { type: 'string' }, name: { type: 'string' } },
                                },
                            },
                        },
                    },
                },
            },
            patch: {
                operationId: 'updateRecipe',
                summary:
                    'Update a recipe (sending sections replaces ALL sections — send the complete corrected list, ideal for filling in missing macros)',
                parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['name', 'sections'],
                                properties: {
                                    name: { type: 'string' },
                                    emoji: { type: 'string' },
                                    portions: { type: 'number', description: 'servings the whole recipe makes' },
                                    batchGrams: {
                                        type: 'number',
                                        description:
                                            'weighed cooked batch in grams (optional) — enables logging by grams',
                                    },
                                    notes: { type: 'string' },
                                    sections: {
                                        type: 'array',
                                        description:
                                            'one section per component (sauce / protein / wrap), method included',
                                        items: {
                                            type: 'object',
                                            required: ['title', 'ingredients'],
                                            properties: {
                                                title: { type: 'string' },
                                                method: {
                                                    type: 'string',
                                                    description: 'plain text, steps separated by newlines',
                                                },
                                                ingredients: {
                                                    type: 'array',
                                                    items: {
                                                        type: 'object',
                                                        required: ['name'],
                                                        properties: {
                                                            name: { type: 'string' },
                                                            qty: { type: 'number' },
                                                            unit: {
                                                                type: 'string',
                                                                description:
                                                                    'g, ml, tbsp, tsp, cloves, tins, unit…',
                                                            },
                                                            kcal: {
                                                                type: 'number',
                                                                description: 'for the STATED qty, not per 100g',
                                                            },
                                                            protein: { type: 'number' },
                                                            carbs: { type: 'number' },
                                                            fat: { type: 'number' },
                                                            optional: { type: 'boolean' },
                                                        },
                                                    },
                                                },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
                responses: {
                    '200': {
                        description: 'Updated recipe',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: { ok: { type: 'boolean' }, id: { type: 'string' } },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/body': {
            post: {
                operationId: 'logBody',
                summary:
                    'Log a weigh-in: weight kg (required), body fat %% and skeletal muscle kg (optional). Defaults to today; also updates the profile weight.',
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['weightKg'],
                                properties: {
                                    weightKg: { type: 'number' },
                                    bodyFatPct: { type: 'number' },
                                    muscleKg: { type: 'number', description: 'skeletal muscle mass in kg' },
                                    date: { type: 'string', description: 'YYYY-MM-DD, defaults to today' },
                                },
                            },
                        },
                    },
                },
                responses: {
                    '200': {
                        description: 'Saved weigh-in',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        ok: { type: 'boolean' },
                                        date: { type: 'string' },
                                        body: {
                                            type: 'object',
                                            properties: {
                                                weightKg: { type: 'number' },
                                                bodyFatPct: { type: ['number', 'null'] },
                                                muscleKg: { type: ['number', 'null'] },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/entry': {
            patch: {
                operationId: 'updateEntry',
                summary:
                    'Edit a diary entry (ids come from getDay). Changing only amount rescales macros proportionally; explicit macro values override. Returns updated totals and remaining budget.',
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['date', 'entryId'],
                                properties: {
                                    date: { type: 'string', description: 'Day the entry is on, YYYY-MM-DD' },
                                    entryId: { type: 'string', description: 'Entry id from getDay' },
                                    name: { type: 'string' },
                                    amount: {
                                        type: 'number',
                                        description:
                                            'New amount in the entry unit — rescales macros unless macros are also given',
                                    },
                                    kcal: { type: 'number' },
                                    protein: { type: 'number' },
                                    carbs: { type: 'number' },
                                    fat: { type: 'number' },
                                    meal: {
                                        type: 'string',
                                        enum: ['breakfast', 'snack1', 'lunch', 'snack2', 'supper', 'snack3'],
                                    },
                                    alcohol: { type: 'boolean' },
                                    alcoholG: { type: 'number' },
                                },
                            },
                        },
                    },
                },
                responses: {
                    '200': {
                        description: 'Updated entry + day totals',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        ok: { type: 'boolean' },
                                        date: { type: 'string' },
                                        entry: {
                                            type: 'object',
                                            properties: { name: { type: 'string' }, ...MACROS_SCHEMA.properties },
                                        },
                                        totals: MACROS_SCHEMA,
                                        goal: { ...MACROS_SCHEMA, type: ['object', 'null'] },
                                        remaining: { ...MACROS_SCHEMA, type: ['object', 'null'] },
                                    },
                                },
                            },
                        },
                    },
                },
            },
            delete: {
                operationId: 'deleteEntry',
                summary:
                    'Delete a diary entry (ids come from getDay). Returns updated totals and remaining budget.',
                parameters: [
                    {
                        name: 'date',
                        in: 'query',
                        required: true,
                        schema: { type: 'string' },
                        description: 'YYYY-MM-DD',
                    },
                    {
                        name: 'entryId',
                        in: 'query',
                        required: true,
                        schema: { type: 'string' },
                        description: 'Entry id from getDay',
                    },
                ],
                responses: {
                    '200': {
                        description: 'Deleted + day totals',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        ok: { type: 'boolean' },
                                        date: { type: 'string' },
                                        deleted: {
                                            type: ['object', 'null'],
                                            properties: { name: { type: 'string' }, ...MACROS_SCHEMA.properties },
                                        },
                                        totals: MACROS_SCHEMA,
                                        goal: { ...MACROS_SCHEMA, type: ['object', 'null'] },
                                        remaining: { ...MACROS_SCHEMA, type: ['object', 'null'] },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/foods': {
            post: {
                operationId: 'addFood',
                summary:
                    "Add a food or drink to the user's library (macros per 100 for g/ml, per 1 for scoop/unit)",
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: { type: 'object', required: ['name', 'kcal'], properties: FOOD_INPUT_PROPS },
                        },
                    },
                },
                responses: {
                    '200': {
                        description: 'Created food',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        ok: { type: 'boolean' },
                                        id: { type: 'string' },
                                        food: { type: 'object', properties: FOOD_INPUT_PROPS },
                                    },
                                },
                            },
                        },
                    },
                },
            },
            get: {
                operationId: 'searchFoods',
                summary: "Search the user's food/drink library (returns ids usable with updateFood)",
                parameters: [
                    {
                        name: 'query',
                        in: 'query',
                        required: false,
                        schema: { type: 'string' },
                        description: 'Substring of food name',
                    },
                ],
                responses: {
                    '200': {
                        description: 'Foods',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'array',
                                    items: {
                                        type: 'object',
                                        properties: {
                                            id: { type: 'string' },
                                            name: { type: 'string' },
                                            unit: { type: ['string', 'null'] },
                                            serving: { type: ['number', 'null'] },
                                            alcohol: { type: ['boolean', 'null'] },
                                            alcoholG: { type: ['number', 'null'] },
                                            ...MACROS_SCHEMA.properties,
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/exercises': {
            get: {
                operationId: 'listExercises',
                summary:
                    'Shared exercise library, frecency-sorted. Use exact names when logging sets so history groups cleanly.',
                parameters: [{ name: 'query', in: 'query', required: false, schema: { type: 'string' } }],
                responses: {
                    '200': {
                        description: 'Exercises',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'array',
                                    items: {
                                        type: 'object',
                                        properties: {
                                            id: { type: 'string' },
                                            name: { type: 'string' },
                                            used: { type: ['number', 'null'] },
                                            lastUsed: { type: ['number', 'null'] },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/workout': {
            patch: {
                operationId: 'updateWorkout',
                summary:
                    'Edit a workout (id from getDay): type/name/minutes/kcal/distance/meal — and sets. Sending sets REPLACES the whole list; send the complete corrected sets.',
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['date', 'workoutId'],
                                properties: {
                                    date: { type: 'string', description: 'YYYY-MM-DD' },
                                    workoutId: { type: 'string', description: 'from getDay' },
                                    type: {
                                        type: 'string',
                                        enum: [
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
                                        ],
                                    },
                                    name: { type: 'string' },
                                    minutes: { type: 'number' },
                                    kcal: { type: 'number' },
                                    distanceKm: { type: 'number' },
                                    when: { type: 'string', enum: ['before', 'after'] },
                                    meal: {
                                        type: 'string',
                                        enum: ['breakfast', 'snack1', 'lunch', 'snack2', 'supper', 'snack3'],
                                    },
                                    sets: {
                                        type: 'array',
                                        description: 'REPLACES all sets on the workout',
                                        items: {
                                            type: 'object',
                                            required: ['exercise'],
                                            properties: {
                                                exercise: {
                                                    type: 'string',
                                                    description: 'Use exact names from listExercises',
                                                },
                                                weightKg: {
                                                    type: 'number',
                                                    description:
                                                        'External load; for dumbbells set loadPerHand=true and give the PER-HAND weight',
                                                },
                                                reps: { type: 'integer' },
                                                warmup: {
                                                    type: 'boolean',
                                                    description: 'legacy flag — same as setType=warmup',
                                                },
                                                toFailure: { type: 'boolean' },
                                                setType: {
                                                    type: 'string',
                                                    enum: ['warmup', 'working', 'drop', 'backoff'],
                                                },
                                                parentSetId: {
                                                    type: 'string',
                                                    description: 'set this drop/backoff extends',
                                                },
                                                loadType: {
                                                    type: 'string',
                                                    enum: ['external', 'bodyweight', 'assistance'],
                                                    description: 'assistanceKg is help, never volume',
                                                },
                                                assistanceKg: { type: 'number' },
                                                equipment: {
                                                    type: 'string',
                                                    enum: [
                                                        'barbell',
                                                        'dumbbell',
                                                        'machine',
                                                        'cable',
                                                        'bodyweight',
                                                        'other',
                                                    ],
                                                },
                                                loadPerHand: {
                                                    type: 'boolean',
                                                    description: 'tonnage counts both hands (2×)',
                                                },
                                                groupId: {
                                                    type: 'string',
                                                    description: 'same id for all sets of a superset/circuit',
                                                },
                                                groupType: {
                                                    type: 'string',
                                                    enum: ['superset', 'tri-set', 'giant-set', 'circuit'],
                                                },
                                                round: { type: 'integer' },
                                                rir: { type: 'number' },
                                                rpe: { type: 'number' },
                                                tempo: { type: 'string', description: 'e.g. 3-1-1-1 or slow' },
                                                note: { type: 'string' },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
                responses: {
                    '200': {
                        description: 'Updated workout',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        ok: { type: 'boolean' },
                                        date: { type: 'string' },
                                        workout: { type: 'object' },
                                    },
                                },
                            },
                        },
                    },
                },
            },
            delete: {
                operationId: 'deleteWorkout',
                summary: 'Delete a workout from a day (id from getDay).',
                parameters: [
                    {
                        name: 'date',
                        in: 'query',
                        required: true,
                        schema: { type: 'string' },
                        description: 'YYYY-MM-DD',
                    },
                    { name: 'workoutId', in: 'query', required: true, schema: { type: 'string' } },
                ],
                responses: {
                    '200': {
                        description: 'Deleted',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        ok: { type: 'boolean' },
                                        date: { type: 'string' },
                                        workoutsRemaining: { type: 'number' },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/recipes/log': {
            post: {
                operationId: 'logRecipe',
                summary:
                    'Log a saved recipe by portions or by grams (grams scale from batchGrams — weighed, or estimated from g/ml ingredients).',
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['recipeId'],
                                properties: {
                                    recipeId: { type: 'string' },
                                    portions: { type: 'number', description: 'default 1 when grams not given' },
                                    grams: {
                                        type: 'number',
                                        description: 'weighed amount eaten — wins over portions',
                                    },
                                    meal: {
                                        type: 'string',
                                        enum: ['breakfast', 'snack1', 'lunch', 'snack2', 'supper', 'snack3'],
                                    },
                                    date: { type: 'string', description: 'YYYY-MM-DD, defaults to today' },
                                },
                            },
                        },
                    },
                },
                responses: {
                    '200': {
                        description: 'Logged, with updated day totals',
                        content: { 'application/json': { schema: { type: 'object' } } },
                    },
                },
            },
        },
        '/workout/summary': {
            get: {
                operationId: 'getWorkoutSummary',
                summary:
                    "Progression view of a gym session: per-exercise sets/reps/volume/best set/avg RIR-RPE, totals by set type, honest external tonnage, and each exercise's previous session. Omit workoutId for the day's last sets-workout.",
                parameters: [
                    {
                        name: 'date',
                        in: 'query',
                        required: true,
                        schema: { type: 'string' },
                        description: 'YYYY-MM-DD',
                    },
                    { name: 'workoutId', in: 'query', required: false, schema: { type: 'string' } },
                ],
                responses: {
                    '200': {
                        description: 'Workout summary',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        date: { type: 'string' },
                                        workoutId: { type: 'string' },
                                        type: { type: 'string' },
                                        durationMin: { type: ['number', 'null'] },
                                        kcal: { type: ['number', 'null'] },
                                        avgHr: { type: ['number', 'null'] },
                                        exercises: { type: 'number' },
                                        totalSets: { type: 'number' },
                                        warmupSets: { type: 'number' },
                                        workingSets: { type: 'number' },
                                        dropSets: { type: 'number' },
                                        totalReps: { type: 'number' },
                                        externalVolumeKg: { type: 'number' },
                                        bodyweightAssistedSets: { type: 'number' },
                                        volumeNote: { type: 'string' },
                                        perExercise: { type: 'array', items: { type: 'object' } },
                                        previousPerformance: { type: 'array', items: { type: 'object' } },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/exercise': {
            patch: {
                operationId: 'updateExercise',
                summary:
                    'Rename an exercise or add aliases ("Pec Deck" → "Pec Fly") so history never fragments. Ids from listExercises.',
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['id'],
                                properties: {
                                    id: { type: 'string' },
                                    name: { type: 'string' },
                                    addAliases: { type: 'array', items: { type: 'string' } },
                                },
                            },
                        },
                    },
                },
                responses: {
                    '200': {
                        description: 'Updated',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        ok: { type: 'boolean' },
                                        id: { type: 'string' },
                                        name: { type: 'string' },
                                        aliases: { type: 'array', items: { type: 'string' } },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/workout/sets': {
            post: {
                operationId: 'logSets',
                summary:
                    "Log gym sets live ('bench 4x8@80'). Appends to today's open strength workout or starts one; the watch's strength activity later merges onto the same card (no duplicate). Marks the day as training.",
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['sets'],
                                properties: {
                                    sets: {
                                        type: 'array',
                                        description: 'One element per set — repeat the exercise name for each set',
                                        items: {
                                            type: 'object',
                                            required: ['exercise'],
                                            properties: {
                                                exercise: {
                                                    type: 'string',
                                                    description: 'Use exact names from listExercises',
                                                },
                                                weightKg: {
                                                    type: 'number',
                                                    description:
                                                        'External load; for dumbbells set loadPerHand=true and give the PER-HAND weight',
                                                },
                                                reps: { type: 'integer' },
                                                warmup: {
                                                    type: 'boolean',
                                                    description: 'legacy flag — same as setType=warmup',
                                                },
                                                toFailure: { type: 'boolean' },
                                                setType: {
                                                    type: 'string',
                                                    enum: ['warmup', 'working', 'drop', 'backoff'],
                                                },
                                                parentSetId: {
                                                    type: 'string',
                                                    description: 'set this drop/backoff extends',
                                                },
                                                loadType: {
                                                    type: 'string',
                                                    enum: ['external', 'bodyweight', 'assistance'],
                                                    description: 'assistanceKg is help, never volume',
                                                },
                                                assistanceKg: { type: 'number' },
                                                equipment: {
                                                    type: 'string',
                                                    enum: [
                                                        'barbell',
                                                        'dumbbell',
                                                        'machine',
                                                        'cable',
                                                        'bodyweight',
                                                        'other',
                                                    ],
                                                },
                                                loadPerHand: {
                                                    type: 'boolean',
                                                    description: 'tonnage counts both hands (2×)',
                                                },
                                                groupId: {
                                                    type: 'string',
                                                    description: 'same id for all sets of a superset/circuit',
                                                },
                                                groupType: {
                                                    type: 'string',
                                                    enum: ['superset', 'tri-set', 'giant-set', 'circuit'],
                                                },
                                                round: { type: 'integer' },
                                                rir: { type: 'number' },
                                                rpe: { type: 'number' },
                                                tempo: { type: 'string', description: 'e.g. 3-1-1-1 or slow' },
                                                note: { type: 'string' },
                                            },
                                        },
                                    },
                                    type: { type: 'string', enum: ['push', 'legs', 'pull', 'strength'] },
                                    date: { type: 'string', description: 'YYYY-MM-DD, defaults to today' },
                                },
                            },
                        },
                    },
                },
                responses: {
                    '200': {
                        description: 'Saved, with immediate workout context — usually no getDay needed',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        ok: { type: 'boolean' },
                                        date: { type: 'string' },
                                        workoutId: { type: 'string' },
                                        workoutType: { type: 'string' },
                                        exerciseResolution: {
                                            type: 'array',
                                            items: {
                                                type: 'object',
                                                properties: {
                                                    input: { type: 'string' },
                                                    resolved: { type: 'string' },
                                                    status: {
                                                        type: 'string',
                                                        enum: ['matched', 'alias', 'created'],
                                                    },
                                                },
                                            },
                                        },
                                        exerciseSummary: { type: 'array', items: { type: 'object' } },
                                        workoutSummary: { type: 'object' },
                                        previousPerformance: { type: 'array', items: { type: 'object' } },
                                        note: { type: 'string' },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/library/audit': {
            get: {
                operationId: 'libraryAudit',
                summary:
                    'Stress-test the shared library: kcal-vs-macros drift per food, duplicate-name groups, missing macros, recipes with incomplete ingredients. Present a cleanup plan to the user, then call libraryApply only after they confirm.',
                responses: {
                    '200': {
                        description: 'Audit report',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        guidance: { type: 'string' },
                                        foods: {
                                            type: 'array',
                                            items: {
                                                type: 'object',
                                                properties: {
                                                    id: { type: 'string' },
                                                    name: { type: 'string' },
                                                    basis: { type: 'string' },
                                                    kcalFromMacros: { type: 'number' },
                                                    kcalDrift: { type: 'number' },
                                                    flags: { type: 'array', items: { type: 'string' } },
                                                    used: { type: ['number', 'null'] },
                                                    ...MACROS_SCHEMA.properties,
                                                },
                                            },
                                        },
                                        duplicateGroups: {
                                            type: 'array',
                                            items: { type: 'array', items: { type: 'string' } },
                                        },
                                        recipes: {
                                            type: 'array',
                                            items: {
                                                type: 'object',
                                                properties: {
                                                    id: { type: 'string' },
                                                    name: { type: 'string' },
                                                    portions: { type: 'number' },
                                                    ingredients: { type: 'number' },
                                                    ingredientsMissingMacros: { type: 'number' },
                                                },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/library/apply': {
            post: {
                operationId: 'libraryApply',
                summary:
                    'Only change items the caller created. Apply a user-CONFIRMED library cleanup: update food macros/names, merge duplicates (keepId wins, removeIds deleted), delete junk. retrofitDiaries=true also rewrites diary entries logged from corrected foods in the signed-in user’s own diary only — requires explicit user consent.',
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                properties: {
                                    updates: {
                                        type: 'array',
                                        items: {
                                            type: 'object',
                                            properties: { id: { type: 'string' }, ...FOOD_INPUT_PROPS },
                                        },
                                    },
                                    merges: {
                                        type: 'array',
                                        items: {
                                            type: 'object',
                                            properties: {
                                                keepId: { type: 'string' },
                                                removeIds: { type: 'array', items: { type: 'string' } },
                                            },
                                            required: ['keepId', 'removeIds'],
                                        },
                                    },
                                    deletes: { type: 'array', items: { type: 'string' } },
                                    retrofitDiaries: { type: 'boolean' },
                                },
                            },
                        },
                    },
                },
                responses: {
                    '200': {
                        description: 'What changed',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        ok: { type: 'boolean' },
                                        updated: { type: 'number' },
                                        deleted: { type: 'number' },
                                        entriesRewritten: { type: 'number' },
                                        daysTouched: { type: 'number' },
                                        usersTouched: { type: 'number' },
                                        note: { type: 'string' },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/foods/{id}': {
            patch: {
                operationId: 'updateFood',
                summary:
                    'Edit an existing library food — only provided fields change. Get the id from searchFoods.',
                parameters: [
                    {
                        name: 'id',
                        in: 'path',
                        required: true,
                        schema: { type: 'string' },
                        description: 'Food id from searchFoods',
                    },
                ],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: { type: 'object', properties: FOOD_INPUT_PROPS },
                        },
                    },
                },
                responses: {
                    '200': {
                        description: 'Updated food',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        ok: { type: 'boolean' },
                                        id: { type: 'string' },
                                        changes: { type: 'object', properties: FOOD_INPUT_PROPS },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
    },
})
