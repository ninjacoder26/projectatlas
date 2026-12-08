# Atlas One architecture

This document records the decisions that shape Atlas One. Every decision here is
based on reading `IrisBot/` rather than on assumptions.

## What Iris actually is

- Python 3.12+, `discord.py` 2.x, one process (`IrisBot/main.py`, ~2.5k lines).
- 15 cogs: config, knowledge, context, AI, moderation, automod, tickets,
  welcome, reaction roles, events, polls, giveaways, logging, analytics, help.
- Storage: JSON files, one directory per guild (`data/{guild_id}/*.json`), plus
  two global files (`data/ticket_panels.json`, `data/reaction_roles.json`).
  All access is synchronous file I/O through `utils.load_json` / `save_json`.
- No HTTP server, no inbound API, no database, no queue.
- Permissions: guild owner / `administrator` always pass; otherwise role IDs
  listed in `config.json` under `owner_roles`, `admin_roles`, `mod_roles`.
- AI: Groq chat completions through `call_groq`, with knowledge base, server
  context and per-channel/user memory mixed into the system prompt.
- Discord events (`/event ...`) are Discord *scheduled events* (`guild.create_scheduled_event`)
  with RSVP lists in `events.json`. That is a different concept from an Atlas
  tournament and is left untouched.

## Decision 1 — Iris keeps its JSON store; Atlas One gets Postgres

The existing storage cannot be shared safely with a web application: it is
unstructured per-guild JSON on a single process's local disk, with no
concurrent-writer story and no serverless access. It also contains data that is
purely Discord-native (moderation logs, tickets, AI memory, automod config,
polls, giveaways) and has no place on the website.

So:

- **Atlas One Postgres is the source of truth for community platform content**:
  members, roles, announcements, events, registrations, tournaments, teams,
  matches, projects, hackathons, submissions, resources, notifications, audit.
- **Iris keeps its JSON files** for Discord-native behaviour (moderation,
  tickets, polls, giveaways, automod, AI memory, analytics). Nothing is migrated
  out of them and no cog is rewritten.
- **Nothing is duplicated.** Iris never stores a second copy of an announcement
  or a tournament; it reads Atlas One over the bridge when it needs that data. The
  only thing Iris writes back is the Discord message it posted, which Atlas One
  records on the original row (`discord_message_id`) for traceability.

## Decision 2 — An authenticated HTTP bridge, not shared storage

`discord.py` already runs an asyncio loop, and `aiohttp` is already a dependency
(used for Groq). `IrisBot/atlas.py` adds a small aiohttp server bound to
loopback plus an outbound client. There are two directions, each with its own
credential on the same shared secret:

| Direction | Call | Purpose |
| --- | --- | --- |
| Atlas One → Iris | `POST /v1/deliver` | Post an announcement, event notice, bracket update or match result to a Discord channel |
| Atlas One → Iris | `POST /v1/ask` | Answer a question from the Atlas One Iris panel with real Atlas context |
| Atlas One → Iris | `GET /health` | Admin connectivity check |
| Iris → Atlas One | `GET /api/iris/context` | Grounded snapshot of announcements, events, tournaments, projects, resources |
| Iris → Atlas One | `POST /api/iris/dispatch` | Publish an announcement from Discord (`/atlas dispatch`), marked `source = 'iris'` |

Both are bearer-token authenticated with constant-time comparison. Tokens live
only in server environment variables (`IRIS_INTEGRATION_TOKEN` on Atlas One,
`ATLASHUB_INTEGRATION_TOKEN` on Iris). No token ever reaches browser code.

**Loop prevention** is structural, not hopeful:

- An announcement with `source = 'iris'` is *never* enqueued for Discord
  delivery, because it came from Discord.
- Every outbound delivery carries a unique `idempotency_key`. Atlas One enforces
  it with a unique index; Iris keeps a persistent `atlas_deliveries.json` map of
  keys it has already posted and answers a repeat with the original message ID.
- Deliveries are rows in `iris_deliveries` (an outbox), not in-process calls.
  They are drained right after an admin action and, as a safety net, by the
  cron-protected `/api/cron/dispatch` route. Failed rows are visible in the
  admin panel with their error and can be retried.

## Decision 3 — Identity, membership and permissions are three separate things

1. **Authenticated with Discord**: an OAuth2 authorization-code flow with
   `identify guilds` scopes and a CSRF `state` cookie. The session is an opaque
   32-byte token whose SHA-256 hash is stored in `sessions`; the cookie is
   `HttpOnly`, `SameSite=Lax`, `Secure` in production.
2. **Member of the Atlas server**: checked server-side against
   `GET /guilds/{id}/members/{user}` with the bot token, and re-checked after a
   15-minute TTL before member-gated actions. Discord login alone never grants
   membership. Being a member never grants administration.
3. **Platform role**: `owner`, `admin`, `moderator`, `event_manager`,
   `content_manager`. Roles are stored in `member_roles` with a `source`
   (`platform` grants are manual, `discord` grants come from
   `discord_role_mappings` and are re-synced on every membership check — a
   revoked Discord role revokes the platform role, without touching manual
   grants).

Every admin page, server action and route handler calls `requirePermission`
server-side. Hiding a link is never the control.

The owner is bootstrapped from `OWNER_DISCORD_IDS`; that membership is applied
on login and on membership sync. Additional owners can be assigned by an
existing owner through the admin member panel, which is audited.

## Decision 4 — Next.js 16 + Postgres, no background daemons

- Next.js App Router, React Server Components for all reads, server actions for
  all writes. No client-side data fetching except the Iris chat and mobile nav.
- Supabase provides the database. `pg` with a small pool and plain SQL talks to the
  pooler; migrations are numbered SQL files applied by `src/scripts/migrate.ts` over the
  direct connection. No Supabase client-side SDK, no ORM lock-in, and no anon or
  service-role key in the browser: every query stays on the server.
- Vercel-friendly: no long-lived background process. The outbox is drained with
  `after()` on write and by the cron route; the Discord bot stays a separate
  long-running process on its existing host.
- No local filesystem persistence anywhere in Atlas One.

## Decision 5 — Tournaments are real, not decorative

`src/lib/tournaments/bracket.ts` is a pure module that builds single
elimination, double elimination (winners/losers/grand final with optional reset)
and round-robin plans as a graph of matches with explicit source pointers.
Persistence stores those pointers (`winner_to_match`, `winner_to_slot`,
`loser_to_match`, `loser_to_slot`), so recording a result advances the bracket,
fills the next match and recomputes standings from `matches` — there is no
separate standings table to drift out of sync.

## Degradation without Iris

Iris is optional at runtime. With the bridge offline:

- every public page, registration, bracket and admin action works;
- deliveries stay `pending` and are retried later;
- the admin Iris panel reports the connection error instead of pretending;
- the public site has no Iris chat page: asking Iris happens in Discord, where the
  bot already runs.
