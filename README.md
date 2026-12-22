[![Meat Grinder — a training journal for nutrition, workouts and recovery](docs/journal.svg)](https://meat-grinder-88722.web.app/#demo)

<div align="center">

**[Try the interactive demo ↗](https://meat-grinder-88722.web.app/#demo)**　·　[Open the app](https://meat-grinder-88722.web.app)　·　[Read the code](#inside-the-build)　·　[Run locally](#run-locally)

[![Validate](https://github.com/hjnieuwenhuizen/meat-grinder/actions/workflows/validate.yml/badge.svg)](https://github.com/hjnieuwenhuizen/meat-grinder/actions/workflows/validate.yml)
[![Android APK](https://github.com/hjnieuwenhuizen/meat-grinder/actions/workflows/android-apk.yml/badge.svg)](https://github.com/hjnieuwenhuizen/meat-grinder/actions/workflows/android-apk.yml)
[![Release](https://img.shields.io/github/v/release/hjnieuwenhuizen/meat-grinder?color=35e07c&labelColor=18241c&label=Release)](https://github.com/hjnieuwenhuizen/meat-grinder/releases/latest)

</div>

## What fits after a run?

You've logged breakfast, a 5 km run, lunch and a snack. You have **460 kcal left** and you're **28 g short of protein**. Which foods in your kitchen would close the gap?

Meat Grinder puts your meals and workouts on one timeline. Coach calculates portions from your food library, checks them against the remaining calories and lets you log one with a tap.

### Take the demo for a spin

[Open the sample journal](https://meat-grinder-88722.web.app/#demo) and try these three edits in order.

| | Try this | Watch what changes |
| :--- | :--- | :--- |
| **01** | Add the suggested whey isolate | Protein goes from **152 → 180 g**. You have **340 kcal** left. |
| **02** | Edit the morning run from 5 to 10 km | The target rises from **2,200 → 2,440 kcal**. The extra **240 kcal** appears as endurance fuel. |
| **03** | Open **Reports** and expand today's log | The day's entries now include the whey and the longer run. Switch to **Monthly** to see the two-week sample history. |

> [!TIP]
> The demo runs in memory. Explore without signing in, then select **Reset** to restore the sample data.

## Inside the build

**TypeScript · React 19 · Vite · Tailwind CSS · Firebase · Capacitor**

The mobile layout puts logging controls within reach of the daily targets. Desktop keeps the timeline beside Coach so you can see the impact of each edit. Both layouts use the same [journal](src/components/diary/Journal.tsx), whether [Firestore](src/hooks/useData.ts) or the [demo](src/Demo.tsx) supplies the data.

### One workout, two sources

A strength session can reach the diary twice. You record your sets between lifts. Later, your watch sends a second record with heart rate and duration. The order matters, especially when sync finishes before you put down the weights.

```mermaid
flowchart LR
    A["Manual log<br/>Exercises · sets · reps"] --> C{"Matching<br/>session?"}
    B["Garmin sync<br/>Duration · heart rate"] --> C
    C -->|Yes| D["One workout<br/>Sets and watch metrics"]
    C -->|No| E["Keep sessions separate"]
    style D fill:#173c29,stroke:#35e07c,color:#e9f1ec
```

The [matching logic](functions/src/merge.ts) preserves manual sets and uses the Garmin activity ID to recognise repeat imports. When the watch arrives first, the [logging API](functions/src/api/workouts.ts) can attach sets to the existing session. [Tests cover both arrival orders](functions/test/merge.test.ts).

### Three decisions behind the numbers

| Decision | Implementation |
| :--- | :--- |
| **Keep portions practical** | [Coach](src/lib/portions.ts) rounds the portion needed for protein up and the affordable portion down. It handles grams, millilitres, scoops and individual items. |
| **Give long runs partial credit** | With a profile, [the fuel calculation](src/lib/coach.ts) adds 60% of estimated exercise energy above 400 kcal as carbs, rounded to 10 kcal and capped at 1,000. For the demo, an 80 kg runner covering 10 km gets `(800 − 400) × 0.6 = 240 kcal`. |
| **Keep historical totals stable** | [Diary entries](src/lib/diary.ts) store their macros at log time. A day's first write captures its targets. Edits leave earlier logs intact unless the owner explicitly requests a correction to their own history. |

One Firestore document per day keeps reads simple. Concurrent edits to the same array can still conflict. Separate entry documents would narrow that risk at the cost of more reads and more complex daily totals.

<details>
<summary><strong>Explore the integrations and privacy boundaries</strong></summary>

- **[Garmin](functions/src/garmin.ts) and [Health Connect](src/hooks/useHealth.ts)** supply activity and recovery data. Watch steps take precedence over phone steps, with legacy entries as a fallback.
- **[Recipes](src/components/Recipes.tsx)** scale ingredients as you cook. Log a portion or weigh the cooked serving.
- **[Compete](src/hooks/useFamily.ts)** reads published scores for family and opt-in global boards. The [Firestore rules](firestore.rules) keep diary and profile documents private. [Server scoring](functions/src/scores.ts) uses stored diary entries and verifies membership before publishing. Manual logs are self-reported.
- **[Library permissions](functions/src/api/ownership.ts)** let everyone signed in use shared items. Only creators can edit the content. Older items without a recorded creator remain available to log. [Emulator tests](functions/test/security.emulator.ts) check both Firestore and server permissions in CI.
- **[MCP](functions/src/mcp.ts) and [REST](functions/src/api/rest.ts)** call the same diary, workout and library operations. The [OpenAPI schema](functions/src/api/openapi.ts) describes the HTTP interface. Personal keys grant read and write access. Prefer the `X-API-Key` header and keep keys out of screenshots and logs.
- **[Android](capacitor.config.ts)** loads the hosted PWA in a Capacitor shell with native Google sign-in and Health Connect access.

</details>

## Run locally

Use Node.js 22. The demo works without a Firebase project.

```sh
git clone https://github.com/hjnieuwenhuizen/meat-grinder.git
cd meat-grinder
npm ci
npm run dev
```

Open [localhost:5173/#demo](http://localhost:5173/#demo).

<details>
<summary><strong>Enable Google sign-in, Firestore and Cloud Functions</strong></summary>

1. Copy [`.env.example`](.env.example) to `.env.local` and fill in your Firebase web app settings.
2. Enable Google sign-in and create a Firestore database. Use `firebase use --add` to link your own project and deploy the [access rules](firestore.rules) before adding user data.
3. Run `npm ci --prefix functions` for Garmin, MCP and REST. Restart Vite after changing environment variables.

Keep the local project mapping and credentials out of Git. A web build without Firebase configuration only offers the demo.

</details>

<details>
<summary><strong>Formatting, tests and release builds</strong></summary>

[EditorConfig](.editorconfig) and [Prettier](.prettierrc.json) use four spaces for source files. To format one file and run the [journal regression tests](functions/test/journal.test.ts) with backend dependencies installed, use

```sh
npx prettier --write src/lib/portions.ts
cd functions
npx tsx --test test/journal.test.ts
```

[CI](.github/workflows/validate.yml) checks formatting, compiles the PWA and Cloud Functions, and runs the tests. On `main`, it reads the public Firebase configuration from the Hosting site configured in Capacitor and packages the build outputs. The [Android workflow](.github/workflows/android-apk.yml) builds a debug APK separately.

</details>
