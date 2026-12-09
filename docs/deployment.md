# Deploying Atlas One

Atlas One is a standard Next.js app with a Supabase (PostgreSQL) database. It is built to
run on Vercel, but nothing here is tied to Vercel: any Node host that can reach Supabase
works.

The Discord bot is **not** deployed with the site. Iris keeps running in its existing
environment and the two talk over HTTP.

## 1. Database (Supabase)

Create a Supabase project, then copy the **transaction pooler** string, port `6543`, from
**Project Settings → Database → Connection string** into `SUPABASE_DB_URL`. This is what
the app uses at runtime, and the pool stays at three clients to suit it.

Migrations need a direct session (port `5432`), because DDL plus the advisory lock do not
belong on a transaction pooler. The migration script rebuilds that URL from the pooler
string. Set `SUPABASE_DB_DIRECT_URL` only when your project does not use the standard
`postgres.<ref>@...pooler.supabase.com` form.

Supabase requires TLS; the app enables it automatically for `*.supabase.co` /
`*.supabase.com` hosts, or when the URL says `sslmode=require`. Apply the schema once
from your machine:

```bash
cd AtlasHub
bun run db:migrate
```

Migrations live in `db/migrations` and are applied in filename order inside a transaction;
already-applied files are recorded and skipped. Run them again after pulling changes.

No Supabase anon or service-role key is needed and none is exposed to the browser: every
read and write goes through server components and server actions using `pg`. Sessions,
notifications, the outbox and the audit log all live in the same Supabase database.

A different Postgres provider still works by setting `DATABASE_URL` instead; it is only
read when `SUPABASE_DB_URL` is empty.

## 2. Environment variables

Copy `.env.example` and fill it in. Required for a working site:

| Variable | Notes |
| --- | --- |
| `SUPABASE_DB_URL` | Supabase transaction pooler URL, port 6543 |
| `ATLASHUB_PUBLIC_URL` | Exact production origin, e.g. `https://atlas.example` |
| `SESSION_SECRET` | `openssl rand -hex 32`; rotating it signs everyone out |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | OAuth2 app credentials |
| `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID` | Server-side membership and role checks |
| `OWNER_DISCORD_IDS` | Comma-separated Discord IDs for break-glass owners |

Everything else has a fixed or derived value: the Discord callback is
`<ATLASHUB_PUBLIC_URL>/auth/callback`, the direct database URL is rebuilt from the pooler
URL, TLS follows the host, and the pool size and bridge timeout are constants.

Optional:

| Variable | Notes |
| --- | --- |
| `IRIS_INTEGRATION_TOKEN` | Enables Discord posts and the live Iris panel |
| `IRIS_BRIDGE_URL` | Only when the bridge is not on `127.0.0.1:8766` |
| `SUPABASE_DB_DIRECT_URL` | Only when the direct URL cannot be derived |
| `CRON_SECRET` | Bearer secret for `/api/cron/dispatch` |

`ATLASHUB_DEV_AUTH` is local only. It is ignored in production and is not part of the
production template.

Never commit real values. On Vercel, set them in Project → Settings → Environment
Variables; changing one requires a redeploy to take effect.

## 3. Discord application

1. OAuth2 → Redirects: add the production callback and keep the local one for development.
2. Scopes: `identify`, `guilds`.
3. The bot user only needs to be in the Atlas server; Atlas One reads membership with its
   token. It does not need message permissions.

## 4. Deploy the site

```bash
bun run build     # verify locally first
```

On Vercel: import the repository with **Root Directory** set to `AtlasHub`, framework
Next.js, build `bun run build` (or `npm run build`), install `bun install` (or `npm ci`).
No special output configuration is needed.

The app does not need a background process. Privileged writes schedule an `after()`
delivery flush, and the outbox is swept by a scheduled request:

```json
{
  "crons": [{ "path": "/api/cron/dispatch", "schedule": "*/10 * * * *" }]
}
```

Add that to `vercel.json` if you deploy on Vercel, with `CRON_SECRET` set in the project.
Vercel sends the cron request without a bearer token by default; either configure a custom
header via a small proxy, allow Vercel's cron user-agent, or call the route from any
scheduler you control:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://atlas.example/api/cron/dispatch
```

## 5. Host Iris

Iris stays where it is (VPS, home server, container). For the integration:

1. Add the integration variables to `IrisBot/.env` (see
   [`iris-integration.md`](iris-integration.md)) and restart the bot.
2. Make the bridge reachable **from Vercel**. `IRIS_BRIDGE_URL` cannot be `127.0.0.1`
   unless the bot and site share a host. Use a private network/VPN address or an HTTPS
   reverse proxy that forwards only `/health` and `/v1/*`, restricted to your site's egress
   addresses, with TLS.
3. In Admin → Settings set the channels and enable Iris. Send a test announcement and
   confirm the message ID appears in the delivery table.

If you do not want to expose the bridge, leave `IRIS_BRIDGE_URL`/`IRIS_INTEGRATION_TOKEN`
empty: the site works, the Iris panel answers from stored data, and Discord posts are
recorded as skipped. You can add the bridge later without a migration.

## 6. Post-deploy checks

1. `/` renders with no console or server errors; `/dispatch`, `/events`, `/tournaments`,
   `/workshop`, `/resources` load.
2. Sign in with a real Discord account: the session persists, `/account` works, and a
   non-member sees the members-only notice instead of member features.
3. A member account opening `/admin` is redirected away; an owner reaches the dashboard.
4. Create an event, register from a second account, and confirm the notification and the
   delivery row.
5. Create a tournament, seed the bracket, record a result, and check the public bracket and
   standings changed.
6. Submit a project, approve it as staff, and confirm it appears on the home page when
   featured.
7. Publish an announcement and confirm one Discord post (not two) and one notification per
   member.
8. Open the Iris panel, ask a question, and confirm the answer matches published data — or
   that it clearly says live Iris is unavailable.

## Operating notes

- Rotating `SESSION_SECRET` invalidates every session (users simply sign in again).
- Rotating the integration secret requires updating both sides and redeploying/restarting
  both.
- `iris_deliveries` keeps history; failed rows are retryable from Admin → Settings and
  clear themselves once sent.
- The audit log records role changes, moderation decisions, publishing, bracket generation
  and match results. It is append-only from the app's perspective.
- Run `bun run db:migrate` as part of any release that adds a migration, before the new
  deployment receives traffic.
