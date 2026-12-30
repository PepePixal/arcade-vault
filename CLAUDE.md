# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Arcade Vault** is an online gaming platform where players compete for the highest score. It ships five playable browser games (Asteroides, Tetris, Arkanoid, Snake, Frogger), per-game leaderboards and stats, a global Hall of Fame, and live activity on the home page, all backed by **Supabase**. Anyone can play as a guest; saving a score requires an account (email + password, Google or GitHub) with a unique username.

The project follows **Spec-Driven Development** using the [fernando-skills](https://github.com/Klerith/fernando-skills) practices (`/spec` and `/spec-impl`). UI copy and routes are in Spanish; code, identifiers and comments are in English.

## Tech Stack

- **Next.js 16.3.4** with App Router (`app/`)
- **React 19.2.8**
- **TypeScript** (strict mode, ES2017 target)
- **Tailwind CSS 4** via `@tailwindcss/postcss`
- **Supabase** (`@supabase/ssr`, `@supabase/supabase-js`): Postgres (games, scores, profiles) and Auth (email, Google, GitHub)
- **Resend**: contact form emails (`app/api/contact/route.ts`)
- **ESLint 9** (flat config, Next.js web vitals + TypeScript)

## Project Structure

```
app/
├── layout.tsx, page.tsx, globals.css, error.tsx
├── acerca-de/             # About + contact form
├── api/contact/route.ts   # POST: sends the contact form through Resend
├── auth/                  # Supabase Auth by email (spec 18) and Google / GitHub OAuth (spec 19)
│   ├── page.tsx           # Server: redirects to /juego with a session, else renders auth-form.tsx
│   │                      # (sign in / sign up + GOOGLE / GITHUB buttons; ?error=oauth shows the OAuth error)
│   ├── auth-card.tsx      # Shared retro frame for every auth screen
│   ├── callback/route.ts  # GET: OAuth return. exchangeCodeForSession(code) → safeNextPath(next) with profile,
│   │                      # /auth/elegir-nombre?next=... without profile, /auth?error=oauth on error or no code
│   ├── confirm/route.ts   # GET: email links. exchangeCodeForSession(code) (default templates, same browser only)
│   │                      # or verifyOtp(token_hash) (custom templates) → safeNextPath(next) or /auth?error=enlace-invalido
│   ├── elegir-nombre/     # OAuth accounts without profile pick their username (create_profile RPC) or SALIR.
│   │                      # No session → /auth; profile already created → /juego
│   ├── recuperar/         # Request a password reset link (neutral message)
│   └── nueva-contrasena/  # Set a new password, only within 5 min of opening the recovery link (spec 21)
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
└── supabase-check/        # Supabase connectivity diagnostic page (development only: proxy.ts answers 404
                           # in production, spec 20)

components/
├── auth/       # use-player (usePlayer(): loading | guest | needs-username | authenticated, synced with
│               # onAuthStateChange and PLAYER_CHANGED_EVENT; needs-username = OAuth account without profile)
├── games/      # game-card, library, game-leaderboard, game-stats, game-over-modal, use-game-stats,
│               # skin-picker, skin-select, pause-overlay, mobile-stats-bar, mobile-game-controls, virtual-gamepad
├── hall-of-fame/
├── home/       # home-view, home-activity (real recent activity)
└── layout/nav.tsx

lib/
├── auth/           # Auth API (client): signUp, signIn, signInWithProvider, signOut, requestPasswordReset,
│                   # updatePassword, createProfile, isUsernameAvailable, getPlayerState, getCurrentPlayer,
│                   # parseUsername, toAuthErrorMessage, AUTH_TEXT, PLAYER_CHANGED_EVENT;
│                   # safe-next-path.ts is pure (safe for server code)
├── data.ts         # Game / GameCategory types, HOME_STATS
├── games.ts        # Game catalog from the `games` table (SERVER ONLY)
├── skins.ts        # Shared skin types + localStorage persistence
├── scores/         # Public score API (client): saveScore, getGameScores, getGameStats,
│                   # getGlobalRanking, getTodayRanking, getRecentScores; names.ts holds the name rules
└── supabase/       # client.ts (browser), server.ts (cookies), middleware.ts, database.types.ts

proxy.ts            # Next 16 "proxy" (former middleware): in production answers 404 to DEV_ONLY_PATHS
                    # (/supabase-check, spec 20), forwards "/?code=..." email landings to /auth/confirm,
                    # then updateSession refreshes the Supabase session and sends signed-in accounts without
                    # profile to /auth/elegir-nombre (spec 19)
specs/              # Numbered specs NN-slug.md (01–19) + .spec-config.yml
├── game-jam/       # Game-jam specs outside the numbering: frogger/01-frogger-core.md (Implementado),
│                   # travesia/spec-a-*.md and spec-b-*.md (Borrador)
supabase/migrations/  # SQL migrations (games, scores, global scores view, privileges, one row per game,
                      # profiles + auth triggers, scores insert restricted to the owner, OAuth profiles)
references/         # Design templates, original started-games, source assets (not built),
                    # implemented-games.md, game-suggestions-todo.md (game-planner memory),
                    # security/ (checklist + audits/ reports written by security-auditor)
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
- **`profiles`** table (spec 18): `id` (= `auth.users.id`), unique `username` (`^[A-Z0-9 -]{3,12}$`). RLS: each user reads only their own row; clients never write it directly.
  - `validate_new_username(p_username)` (internal, no client grant) is the single username rule: raises `invalid_username` (format) or `username_taken` (in `profiles` or in guest `scores` with `user_id is null`).
  - Trigger `on_auth_user_created` (`handle_new_user()`): with `raw_user_meta_data.username` (email signUp) it validates and creates the profile, aborting the signUp if invalid or taken; without it (OAuth signUp) it creates no profile.
  - RPC `create_profile(p_username)` (authenticated only, spec 19): creates the caller's profile once; raises `not_authenticated`, `profile_exists` or the validation errors.
  - RPC `is_username_available(p_username)` (anon + authenticated): true exactly when `validate_new_username` accepts the name.
  - **Accepted advisor warnings (spec 20):** `is_username_available` (anon, authenticated) and `create_profile` (authenticated) are `SECURITY DEFINER` and callable through `/rest/v1/rpc` on purpose. They must read every username past the `profiles` RLS (own row only), and they return only a boolean or create the caller's own profile once. Do not switch them to `SECURITY INVOKER` or revoke their grants.
- `public.rls_auto_enable()` is the function behind Supabase's `ensure_rls` event trigger (enables RLS on new tables). It is not in our migrations; `EXECUTE` is revoked from `public`, `anon` and `authenticated` (migration `revoke_rls_auto_enable`, spec 20). The trigger keeps working.
- **Auth by email** (spec 18): email + password, email confirmation on. Passwords (spec 20): at least 8 characters with a lowercase, an uppercase, a digit and a symbol from Supabase's set (`` !@#$%^&*()_+-=[]{};'\:"|<>?,./`~ ``). `isStrongPassword()` / `PASSWORD_PATTERN` in `lib/auth` check it on sign up and on `/auth/nueva-contrasena` (never on sign in); Supabase enforces the same rule server-side. Email links use Supabase's default templates: `signUp` / `resetPasswordForEmail` pass a redirect to `/auth/confirm?next=...`, which exchanges the PKCE `code` (works only in the browser that requested the email). Spec 21: `/auth/nueva-contrasena` shows the form only when the session's `amr` claim (read with `getClaims()`) has a `recovery` entry at most `RECOVERY_MAX_AGE_SEC` (300 s) old (`isRecentRecovery()` in `lib/auth/recovery-session.ts`); any other session, including a normal sign-in, gets `AUTH_TEXT.recoveryRequired`. Custom templates with `token_hash` need custom SMTP (details in `specs/18-autenticacion-email-y-puntuaciones.md`).
- **OAuth** (spec 19): Google and GitHub through `signInWithOAuth`; the PKCE `code` is exchanged in `/auth/callback`. Identities with the same verified email are linked automatically (keeps username and scores). An account without profile must pick a username in `/auth/elegir-nombre`; until then `updateSession` (`lib/supabase/middleware.ts`) redirects every route there except `/auth/elegir-nombre`, `/auth/callback` and `/auth/confirm`.
- **Auth configuration (Supabase dashboard, not in the repo)**: `http://localhost:3000/**` in Auth → Redirect URLs (covers `/auth/confirm` and `/auth/callback`). Spec 20: Providers → Email → Minimum password length **8** and Password requirements **"Lowercase, uppercase letters, digits and symbols"** (keep `PASSWORD_MIN_LENGTH` and `PASSWORD_SYMBOLS` in `lib/auth` in sync); Rate Limits → sign-ups and sign-ins per IP **10 per 5 minutes** (HTTP 429 shows `AUTH_TEXT.requestRateLimit`); Leaked password protection **off** (needs the Pro plan, pending). Spec 21: Providers → Email → **Secure password change on** (Supabase asks for a reauthentication nonce when an old session changes the password through the API). OAuth client IDs and secrets live only in Auth → Providers, never in `.env.local`. Provider callback: `https://<project-ref>.supabase.co/auth/v1/callback`. GitHub needs an **OAuth App** (client ID `Ov23…`); a GitHub App (`Iv23…`) returns 404 on authorize.
- `lib/games.ts` uses the cookie-based server client → import it only from server components.
- `lib/scores` and `lib/auth` use the browser client → components depend only on their async functions, never on Supabase directly. Only signed-in players save scores; guests play but cannot save.
- `usePlayer()` refreshes on Supabase auth events only. A player change that is not an auth event (e.g. `createProfile`) must dispatch `PLAYER_CHANGED_EVENT`, or mounted components like the nav keep the old state.
- New SQL functions in `public` get `EXECUTE` for `anon` / `authenticated` by default (the default-privileges migration covers tables only): revoke and grant explicitly.
- Regenerate `lib/supabase/database.types.ts` after schema changes (Supabase MCP `generate_typescript_types`).
- Supabase MCP is configured in `.mcp.json`. **Applying a migration to the remote project requires explicit user confirmation.** Run Supabase advisors after any migration.

### Environment variables

Copy `.env.template` to `.env.local` (gitignored, never commit it):

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_DB_PASSWORD`, `RESEND_API_KEY`, `CONTACT_TO_EMAIL`, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` (only for `/telegram-send`).

## Game Integration Pattern

Every game follows the same contract (full detail in `.claude/skills/add-game/references/integration-blueprint.md`; the code wins over that file):

1. **Engine** `app/juego/<id>/engine.ts`: factory `createXGame(canvas, callbacks)` returning `start, pause, resume, end, restart, destroy`. Callbacks: `onStats`, `onStatus`, `onGameOver`. No module globals, no Supabase or `lib/data.ts` imports. Fixed internal canvas resolution, scaled by CSS.
2. **Player + page**: `<id>-player.tsx` (client, platform HUD, PAUSA / FIN / SALIR, `GameOverModal`, `saveScore`) and `jugar/page.tsx` (server, `getGame(id)` + `notFound()`). `handleSave` takes no arguments and calls `saveScore({ gameId, score, level })`; `GameOverModal`'s `onSave: () => Promise<void>` handles the guest / signed-in states itself.
3. **Catalog**: one migration inserting the row in `public.games`. No new route and no new score table.
4. **Styles**: `.cover-<id>` in `app/globals.css`; the canvas fits `.crt-screen`. Game assets go in `public/<id>/`.
5. **Mobile** (< 768px, spec 17): the player hides the desktop HUD with `className="player-hud max-md:hidden!"` (the `!` is required: unlayered `.player-hud` CSS beats Tailwind utilities), renders `<MobileStatsBar>` right before `.crt` and `<MobileGameControls>` right after, and declares `const ACTION_A: VirtualKey | null` (the key for button A, or `null` to disable it; B is always Space, the D-pad sends arrows). PAUSA / FIN logic lives in event-free functions shared by the desktop HUD and the mobile controls. The virtual gamepad dispatches synthetic `KeyboardEvent`s (`key` + `code`) on `window`, so engines need no changes but must listen on `window`. Nav, footer and CRT frame adapt via CSS (`body:has(.av-player)`).

## Development Workflow: Spec-Driven Development

Numbered specs live in `specs/NN-slug.md`; game-jam specs live in `specs/game-jam/<game-id>/` until one is picked and moved to a numbered spec. Skills: `/spec` and `/spec-impl` come from fernando-skills (`.agents/skills/`), the project ones live in `.claude/skills/<name>/SKILL.md`:

| Command | Origin | What it does |
|---------|--------|-------------|
| `/spec <feature>` | fernando-skills | Guided spec designer. Builds the spec from `template.md`, saves it with state `Borrador`. Never writes code. |
| `/spec-impl <NN-slug>` | fernando-skills | Implements a spec only if its state means "Approved". Creates/switches to branch `spec-NN-slug` (`AutoCreateBranch` in `specs/.spec-config.yml`) and implements step by step with diff review pauses. |
| `/add-game <name>` | project | Generates ONLY the spec to integrate a new game, following `references/integration-blueprint.md` (inside the skill folder). |
| `/spec-impl-game <NN-slug>` | project | Same flow as `/spec-impl` for a new game, then runs `skin-designer` and `mobile-porter` in sequence with review pauses. Never commits. |
| `/telegram-send <message>` | project | Sends the message to your Telegram with the bot configured in `.env.local`. User-triggered only. |

Project agents (definition in `.claude/agents/<name>.md`; read it for full rules):

- **`game-planner`**: recommends which new game fits the catalog; keeps its memory in `references/game-suggestions-todo.md`. Never writes code or specs.
- **`game-jam`**: from a theme, invents a game and writes two alternative specs in `specs/game-jam/<game-id>/`. Never writes code.
- **`skin-designer`**: audits and implements the `clasico` / `neon` / `retro` skins, one game per run. Writes code.
- **`mobile-porter`**: audits and ports one game to the spec 17 mobile pattern, one game per run. Writes code (only in the game's player).
- **`security-auditor`**: audits app and database security against specs 18–20 and `references/security/security-checklist.md` (read-only SQL, advisors, code review). Writes only its report in `references/security/audits/<YYYY-MM-DD>-audit.md`; never fixes anything.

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

- Tailwind CSS 4 plus custom retro/CRT classes in `app/globals.css` (`.cover-*`, `.crt-screen`, per-game canvas classes, `.auth-*` for the auth screens)
- Fonts via `next/font` in `app/layout.tsx`: Press Start 2P (`--pixel`, titles and buttons), JetBrains Mono (`--mono`), Geist / Geist Mono
- Visual references in `references/templates/`

## Run the app

```bash
npm run dev   # http://localhost:3000
```
