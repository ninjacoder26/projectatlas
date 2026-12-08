# Atlas One

The community platform for Project Atlas. Discord stays the place for conversation;
Atlas One handles everything around it — announcements, events, gaming tournaments,
hackathons, the project workshop, member profiles and administration — and Iris, the
existing Discord bot, connects the two.

Built with Next.js 16 (App Router, React 19) and TypeScript on Supabase
(PostgreSQL). Server components do the reading, server actions do the writing, and
every privileged operation is authorised on the server.

## What is in it

**Community**
- **Atlas Dispatch** — structured announcements with titles, authors, categories,
  publication dates and pinning. Nothing is a forwarded raw Discord message.
- **Events** — real registration with open/close windows, capacity and a waitlist that
  promotes the next person when someone drops out.

**Compete** — one page for everything competitive:
- **Tournaments** — single elimination, double elimination (winners, losers, grand final,
  optional bracket reset) and round robin. Solo or team entry, seeding, scheduling,
  score entry, automatic advancement and standings derived from stored matches.
- **Hackathons** — registration, team formation, submissions with repository and demo
  links, configurable judging criteria, per-judge scoring, review states and published
  results.

**Workshop** — members submit projects with description, technologies, contributors,
status, repository and demo links; staff approve, reject with a note, or feature work on
the home page. Curated **resources** (guides, references, tools and Discord pointers) live
in the same page below the projects.

**Identity** — Discord OAuth2 login, membership verified against the guild with the bot
token, and platform roles (`owner`, `admin`, `moderator`, `event_manager`,
`content_manager`) that can be granted manually or mapped from Discord roles. Profiles
show skills, interests, projects and participation — no XP or invented levels.

**Administration** — a private dashboard for members and roles, announcements, events,
registrations, tournaments and brackets, hackathons and judging, project review,
resources, reports, platform settings, the Iris connection and the audit log.

**Notifications** — in-app notifications for registrations, schedule changes, results,
deadlines, submission decisions and announcements, with per-kind preferences and
de-duplication so nothing repeats.

**Iris** — a two-way, authenticated integration with the Discord bot described in
[`docs/iris-integration.md`](docs/iris-integration.md); the on-site Iris chat page was
removed, so Atlas content is published to Discord and answers stay in Discord.

## Stack and decisions

- Next.js 16.5, React 19.3, TypeScript, hand-written CSS (no UI framework, no Tailwind).
- Supabase Postgres through `pg` with plain SQL and numbered migrations. No ORM and no
  Supabase client in the browser: every query runs on the server, with the pooler URL in
  `SUPABASE_DB_URL`.
- Opaque session tokens (`HttpOnly`, `SameSite=Lax`, hashed at rest), signed OAuth `state`
  cookie, server-side membership and permission checks everywhere.
- No filesystem persistence. No background daemon: the Discord outbox is drained after a
  write and by a cron-protected route, so the app is Vercel-compatible while the bot keeps
  running independently.
- Read [`docs/architecture.md`](docs/architecture.md) for the reasoning, including what
  Iris actually does today and why its JSON store was left alone.

## Setup

Requirements: Bun (or Node 20+ with a package manager of your choice) and a Supabase
project.

1. In Supabase open **Project Settings → Database → Connection string** and copy both:
   - **Transaction pooler** (`...pooler.supabase.com:6543`) → `SUPABASE_DB_URL`
   - **Direct connection** (`db.<ref>.supabase.co:5432`) → `SUPABASE_DB_DIRECT_URL`,
     used by migrations only (schema changes and the migration advisory lock need a real
     session, not a transaction pooler)
2. Copy `.env.example` to `.env.local` and fill in those two URLs plus
   `ATLASHUB_PUBLIC_URL`, `SESSION_SECRET` and, for local sign-in, `ATLASHUB_DEV_AUTH=1`.

```bash
cd AtlasHub
bun install
cp .env.example .env.local   # then edit it
bun run db:migrate           # applies db/migrations/*.sql in order
bun run dev                  # http://localhost:3000
```

TLS is on automatically for Supabase hosts (`DATABASE_SSL=require` also works), and
`DATABASE_POOL_MAX=3` keeps the app inside the pooler's client limit. A non-Supabase
Postgres still works by setting `DATABASE_URL` instead; it is only read when
`SUPABASE_DB_URL` is empty.

### Signing in locally

With `ATLASHUB_DEV_AUTH=1` and a non-production `NODE_ENV`, these routes create a real
member, session and role in the database:

```
/auth/dev?as=owner&next=/
/auth/dev?as=admin&next=/
/auth/dev?as=event_manager&next=/
/auth/dev?as=member&next=/
/auth/dev?as=guest&next=/
```

They are disabled in production and never sign in a real Discord ID. Real sign-in uses
`/auth/login` and the OAuth callback.

To also verify membership and roles against Discord, set `DISCORD_BOT_TOKEN` and
`DISCORD_GUILD_ID`; if Discord is unreachable the last verified answer is kept rather than
locking members out.

## Discord application setup

1. Create an application at <https://discord.com/developers/applications> (or reuse the
   Iris application — Atlas One only needs OAuth2 credentials).
2. OAuth2 → Redirects: add `https://your-domain/auth/callback` and, for local work,
   `http://localhost:3000/auth/callback`.
3. Scopes used: `identify` and `guilds`. Copy the client ID and secret into
   `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET`.
4. Add the **bot** to the Atlas server if it is not already there, and set
   `DISCORD_BOT_TOKEN` and `DISCORD_GUILD_ID`. The bot token is only used server-side to
   read guild membership and roles, and to list roles for mapping.
5. Set `OWNER_DISCORD_IDS` to your Discord user ID. Owners are applied on login; further
   owners and staff roles are assigned from **Admin → Members & roles**.

## Commands

| Command | Purpose |
| --- | --- |
| `bun run dev` | Development server |
| `bun run build` | Production build |
| `bun run start` | Run the production build |
| `bun run typecheck` | `tsc --noEmit` |
| `bun run test` | Unit tests (bracket engine, permission matrix) |
| `bun run db:migrate` | Apply pending SQL migrations (loads `.env.local`) |

## Iris integration

The bot was not rewritten. `IrisBot/atlas.py` is an additive module: a loopback aiohttp
bridge, an outbound client for Atlas data, and an `/atlas` command group. `main.py` gets
five small additions (one import, the bridge instance, one `setup_hook` call, one prompt
note, one help entry).

- Atlas One → Iris: `POST /v1/deliver` (post to a Discord channel), `POST /v1/ask`
  (answer from the site panel), `GET /health`.
- Iris → Atlas One: `GET /api/iris/context`, `POST /api/iris/dispatch`.
- Authenticated with a shared bearer token; content that came from Discord is never sent
  back; outbound posts are idempotent by key on both sides.

Setup, payloads and failure behaviour: [`docs/iris-integration.md`](docs/iris-integration.md).
Bot-side changes and how to run them: [`../IrisBot/ATLASHUB_INTEGRATION.md`](../IrisBot/ATLASHUB_INTEGRATION.md).

Iris is optional at runtime: with the bridge offline, pages, registration, brackets and
admin work continue, Discord posts stay queued (or are visibly marked skipped when no
channel is configured), and the Iris panel answers from stored Atlas data with an explicit
"live Iris unavailable" note.

## Project layout

```
src/app/(site)          public pages, account, admin dashboard
src/app/auth            OAuth login, callback, local dev sign-in
src/app/api/iris        context, dispatch, ask, health
src/app/api/cron        outbox drain
src/lib                 db, env, auth, permissions, domain services
src/lib/tournaments     pure bracket engine + persistence service
src/lib/actions         server actions (account, participation, admin/*)
src/components          header, nav, UI primitives, bracket board, Iris chat
db/migrations           numbered schema migrations
tests                   bracket and permission unit tests
docs                    architecture, Iris integration, deployment
```

## Verification performed locally

- `bun run test` — 17 unit tests for the bracket engine (single, double with reset,
  round robin, draws, advancement) and the permission matrix.
- `bun run typecheck` and `bun run build` — both clean.
- Migrations applied to a real local PostgreSQL from empty; pages, admin pages and API
  routes exercised over HTTP with owner, event-manager, member and guest sessions
  (redirects and refusals included).
- A scripted end-to-end pass over the real services and database: event creation,
  registration, waitlist, promotion on cancellation, duplicate registration refusal,
  bracket seeding, result recording and standings, hackathon submission, scoring bounds,
  review, weighted average, project submission → approval → feature/unfeature, dispatch
  publication, notification fan-out, Discord outbox rows, Iris context/ask/dispatch routes
  with 401/403 checks and idempotent re-delivery.

Not verified here, because it needs real credentials or the bot running: the live Discord
OAuth round-trip, Discord membership/role reads against a real guild, and an actual Discord
message being posted by the bridge. See the checklists in the deployment and integration
documents.

## Deployment

See [`docs/deployment.md`](docs/deployment.md) for Vercel + managed Postgres, OAuth
redirects, cron configuration and the fact that the Iris bridge must be reachable from
Vercel (loopback only works when bot and site share a host).
