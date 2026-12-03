# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Arcade Vault** is an online gaming platform where players compete for the highest score. It ships five playable browser games (Asteroides, Tetris, Arkanoid, Snake, Frogger), per-game leaderboards and stats, a global Hall of Fame, and live activity on the home page, all backed by **Supabase**.

The project follows **Spec-Driven Development** using the [fernando-skills](https://github.com/Klerith/fernando-skills) practices (`/spec` and `/spec-impl`). UI copy and routes are in Spanish; code, identifiers and comments are in English.

## Tech Stack

- **Next.js 16.3.4** with App Router (`app/`)
- **React 19.2.8**
- **TypeScript** (strict mode, ES2017 target)
- **Tailwind CSS 4** via `@tailwindcss/postcss`
- **Supabase** (`@supabase/ssr`, `@supabase/supabase-js`): Postgres database for games and scores
- **Resend**: contact form emails (`app/api/contact/route.ts`)
- **ESLint 9** (flat config, Next.js web vitals + TypeScript)

## Project Structure

```
app/
├── layout.tsx, page.tsx, globals.css, error.tsx
├── acerca-de/             # About + contact form
├── api/contact/route.ts   # POST: sends the contact form through Resend
├── auth/                  # Supabase Auth by email (spec 18)
│   ├── page.tsx           # Server: redirects to /juego with a session, else renders auth-form.tsx (sign in / sign up)
│   ├── auth-card.tsx      # Shared retro frame for every auth screen
│   ├── confirm/route.ts   # GET: email links. exchangeCodeForSession(code) (default templates, same browser only)
│   │                      # or verifyOtp(token_hash) (custom templates) → safeNextPath(next) or /auth?error=enlace-invalido
│   ├── recuperar/         # Request a password reset link (neutral message)
│   └── nueva-contrasena/  # Set a new password inside the recovery session
├── juego/
│   ├── page.tsx           # Game library (search + category filters)
│   ├── [id]/page.tsx      # Game detail: stats + leaderboard (reads `games`)
│   └── <game>/            # One folder per game: asteroides, tetris, arkanoid, snake, frogger
│       ├── engine.ts      # Pure canvas engine
│       ├── skins.ts       # Skins clasico / neon / retro
│       ├── <game>-player.tsx  # Client player: HUD, controls, game over modal
│       │                  # (asteroides uses asteroids-player.tsx; some games add levels.ts / sprites.ts)
│       └── jugar/page.tsx # Server page: getGame(id) → notFound() or player
├── salon-de-la-fama/      # Global Hall of Fame
└── supabase-check/        # Supabase connectivity diagnostic page

components/
├── auth/       # use-player (usePlayer(): loading | guest | authenticated, synced with onAuthStateChange)
├── games/      # game-card, library, game-leaderboard, game-stats, game-over-modal, use-game-stats,
│               # skin-picker, skin-select, pause-overlay, mobile-stats-bar, mobile-game-controls, virtual-gamepad
├── hall-of-fame/
├── home/       # home-view, home-activity (real recent activity)
└── layout/nav.tsx

lib/
├── auth/           # Auth API (client): signUp, signIn, signOut, requestPasswordReset, updatePassword,
│                   # isUsernameAvailable, getCurrentPlayer, parseUsername, toAuthErrorMessage, AUTH_TEXT;
│                   # safe-next-path.ts is pure (safe for server code)
├── data.ts         # Game / GameCategory types, HOME_STATS
├── games.ts        # Game catalog from the `games` table (SERVER ONLY)
├── skins.ts        # Shared skin types + localStorage persistence
├── scores/         # Public score API (client): saveScore, getGameScores, getGameStats,
│                   # getGlobalRanking, getTodayRanking, getRecentScores; names.ts holds the name rules
└── supabase/       # client.ts (browser), server.ts (cookies), middleware.ts, database.types.ts

proxy.ts            # Next 16 "proxy" (former middleware): refreshes the Supabase session
specs/              # Numbered specs NN-slug.md (01–19) + .spec-config.yml
├── game-jam/       # Game-jam specs outside the numbering: frogger/01-frogger-core.md (Implementado),
│                   # travesia/spec-a-*.md and spec-b-*.md (Borrador)
supabase/migrations/  # SQL migrations (games, scores, global scores view, privileges, one row per game,
                      # profiles + auth triggers, scores insert restricted to the owner)
references/         # Design templates, original started-games, source assets (not built),
                    # implemented-games.md, game-suggestions-todo.md (game-planner memory)
.claude/            # Project skills (skills/) and agents (agents/)
.agents/skills/     # spec + spec-impl copied from fernando-skills (pinned in skills-lock.json)
AGENTS.md, .mcp.json  # Next.js agent rules; Supabase MCP config
```

## Important: Next.js 16 Breaking Changes

This project uses **Next.js 16.3.4**, which has **breaking changes** from earlier versions. Before writing code:

1. Read `AGENTS.md` in this directory (auto-generated and re-added by `next dev`)
2. Check `node_modules/next/dist/docs/` for up-to-date Next.js API documentation
3. Pay attention to deprecation notices—APIs and conventions differ from training data

Known example: middleware lives in `proxy.ts` and exports `proxy()`, not `middleware()`. Route `params` are a `Promise` and must be awaited.

## Data Layer (Supabase)

- **`games`** table: the game catalog (`id, title, short_description, long_description, category, cover, color`). `category` ∈ `ARCADE|PUZZLE|SHOOTER|VERSUS`, `color` ∈ `cyan|magenta|green|yellow`. Library, detail page, home and Hall of Fame all read it.
- **`scores`** table: single shared table for every game, filtered by `game_id` (FK to `games.id`). Constraints: `score >= 0`, `level >= 1`. Per-game score tables and `games.score_table` no longer exist (removed in spec 13).
  - `user_id` (nullable, FK to `auth.users`, `on delete set null`): null for historical guest rows.
  - Reads are public. Inserts only for `authenticated` with `user_id = auth.uid()` (policy `scores_insert_own`); `anon` has no insert privilege.
  - Trigger `scores_set_player_name` overwrites `player_name` with the profile username, whatever the client sends.
  - Rankings, stats, home and Hall of Fame still read `player_name`.
- **`profiles`** table (spec 18): `id` (= `auth.users.id`), unique `username` (`^[A-Z0-9 -]{3,12}$`). RLS: each user reads only their own row; clients never write it.
  - Trigger `on_auth_user_created` (`handle_new_user()`) creates the profile from `raw_user_meta_data.username` and aborts the signUp if it is invalid or taken.
  - RPC `is_username_available(p_username)` (anon + authenticated): false if the name is in `profiles` or in guest `scores` (`user_id is null`).
- **Auth**: Supabase Auth by email + password, email confirmation on. Email links use Supabase's default templates: `signUp` / `resetPasswordForEmail` pass a redirect to `/auth/confirm?next=...`, which exchanges the PKCE `code` (works only in the browser that requested the email). `http://localhost:3000/**` must be in Auth → Redirect URLs. Custom templates with `token_hash` need custom SMTP (details in `specs/18-autenticacion-email-y-puntuaciones.md`).
- `lib/games.ts` uses the cookie-based server client → import it only from server components.
- `lib/scores` and `lib/auth` use the browser client → components depend only on their async functions, never on Supabase directly. Only signed-in players save scores; guests play but cannot save.
- Regenerate `lib/supabase/database.types.ts` after schema changes (Supabase MCP `generate_typescript_types`).
- Supabase MCP is configured in `.mcp.json`. **Applying a migration to the remote project requires explicit user confirmation.** Run Supabase advisors after any migration.

### Environment variables

Copy `.env.template` to `.env.local` (gitignored, never commit it):

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_DB_PASSWORD`, `RESEND_API_KEY`, `CONTACT_TO_EMAIL`.

## Game Integration Pattern

Every game follows the same contract (full detail in `.claude/skills/add-game/references/integration-blueprint.md`; the code wins over that file):

1. **Engine** `app/juego/<id>/engine.ts`: factory `createXGame(canvas, callbacks)` returning `start, pause, resume, end, restart, destroy`. Callbacks: `onStats`, `onStatus`, `onGameOver`. No module globals, no Supabase or `lib/data.ts` imports. Fixed internal canvas resolution, scaled by CSS.
2. **Player + page**: `<id>-player.tsx` (client, platform HUD, PAUSA / FIN / SALIR, `GameOverModal`, `saveScore`) and `jugar/page.tsx` (server, `getGame(id)` + `notFound()`). `handleSave` takes no arguments and calls `saveScore({ gameId, score, level })`; `GameOverModal`'s `onSave: () => Promise<void>` handles the guest / signed-in states itself.
3. **Catalog**: one migration inserting the row in `public.games`. No new route and no new score table.
4. **Styles**: `.cover-<id>` in `app/globals.css`; the canvas fits `.crt-screen`. Game assets go in `public/<id>/`.
5. **Mobile** (< 768px, spec 17): the player hides the desktop HUD with `className="player-hud max-md:hidden!"` (the `!` is required: unlayered `.player-hud` CSS beats Tailwind utilities), renders `<MobileStatsBar>` right before `.crt` and `<MobileGameControls>` right after, and declares `const ACTION_A: VirtualKey | null` (the key for button A, or `null` to disable it; B is always Space, the D-pad sends arrows). PAUSA / FIN logic lives in event-free functions shared by the desktop HUD and the mobile controls. The virtual gamepad dispatches synthetic `KeyboardEvent`s (`key` + `code`) on `window`, so engines need no changes but must listen on `window`. Nav, footer and CRT frame adapt via CSS (`body:has(.av-player)`).

## Development Workflow: Spec-Driven Development

Numbered specs live in `specs/NN-slug.md` (currently 01–17); game-jam specs live in `specs/game-jam/<game-id>/` until one is picked and moved to a numbered spec. Project skills in `.claude/skills/<name>/SKILL.md`:

| Command | Origin | What it does |
|---------|--------|-------------|
| `/spec <feature>` | fernando-skills | Guided spec designer. Builds the spec from `template.md`, saves it with state `Borrador`. Never writes code. |
| `/spec-impl <NN-slug>` | fernando-skills | Implements a spec only if its state means "Approved". Creates/switches to branch `spec-NN-slug` (`AutoCreateBranch` in `specs/.spec-config.yml`) and implements step by step with diff review pauses. |
| `/add-game <name>` | project | Generates ONLY the spec to integrate a new game, following `references/integration-blueprint.md` (inside the skill folder). |
| `/spec-impl-game <NN-slug>` | project | Same flow as `/spec-impl` for a new game, then runs `skin-designer` and `mobile-porter` in sequence with review pauses. Never commits. |

Project agents (definition in `.claude/agents/<name>.md`; read it for full rules):

- **`game-planner`**: recommends which new game fits the catalog; keeps its memory in `references/game-suggestions-todo.md`. Never writes code or specs.
- **`game-jam`**: from a theme, invents a game and writes two alternative specs in `specs/game-jam/<game-id>/`. Never writes code.
- **`skin-designer`**: audits and implements the `clasico` / `neon` / `retro` skins, one game per run. Writes code.
- **`mobile-porter`**: audits and ports one game to the spec 17 mobile pattern, one game per run. Writes code (only in the game's player).

Typical flow: `game-planner` (choose the game) → `/spec` (or `/add-game`) → review → mark the spec as approved → `/spec-impl` (or `/spec-impl-game` for a new game, which also adds skins and mobile support) → verify → PR to `main`. Game jam flow: `game-jam` with a theme → pick spec A or B → move it to `specs/NN-<slug>.md` → approve → `/spec-impl`.

Other conventions:
- **Always use `/frontend-design` to design the user interface.**
- Commits: conventional commits (or the project's `spec-NN-...` style), never AI attribution.

## Verification

Before closing a spec or PR:

```bash
npm run lint
npx tsc --noEmit
npm run build
```

Plus a manual walkthrough of the affected flow (e.g. for a game: library → detail → play → game over → save → leaderboard → exit). There is no automated test suite yet.

## TypeScript & Aliases

- **Path alias**: `@/*` → `./` (project root)
- **Strict mode**: Enabled (`noEmit: true`, `strict: true`)
- **jsx**: `react-jsx` (no `React` import needed)
- No `any` without justification; narrow DB string columns to union types (see `lib/games.ts`).

## Styling & Theme

- Tailwind CSS 4 plus custom retro/CRT classes in `app/globals.css` (`.cover-*`, `.crt-screen`, per-game canvas classes)
- Geist font family (sans and mono)
- Visual references in `references/templates/`

## Common Tasks

### Run the app
```bash
npm run dev   # http://localhost:3000
```

### Add a new page
1. Create `app/[route]/page.tsx` exporting a default component
2. Optionally add `metadata` or `generateMetadata()`

### Add a new game
Optionally ask the `game-planner` agent which game to add, then run `/add-game <name>`, approve the spec, then `/spec-impl <NN-slug>`.
