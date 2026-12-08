# Iris integration

Iris is the existing Project Atlas Discord bot. Atlas One does not replace it and does not
share its storage. This document is the contract between the two, plus what was changed on
the bot side and how to run and verify it.

## What Iris is (as inspected)

- Python 3.12+, `discord.py` 2.x, single process (`main.py`), 15 cogs.
- Storage: per-guild JSON under `data/{guild_id}/`, synchronous file I/O through
  `utils.load_json` / `save_json`. No database, no HTTP API, no queue.
- Permissions: guild owner / `administrator`, otherwise role IDs listed in `config.json`
  (`owner_roles`, `admin_roles`, `mod_roles`), read through `utils.has_permission`.
- AI: Groq through `call_groq`, with knowledge base, server context and per-channel/user
  memory in the system prompt.

Because that store is per-process JSON on local disk, it cannot be shared with a serverless
web app. So Postgres is the source of truth for Atlas content, Iris keeps its JSON for
Discord-native behaviour, and the two talk over authenticated HTTP. Nothing is copied into
both places.

## Files and changes on the bot

Added:
- `IrisBot/atlas.py` — bridge server, outbound client, `/atlas` commands, prompt helper.
- `IrisBot/.env.example` — documents the new optional variables.
- `IrisBot/ATLASHUB_INTEGRATION.md` — runbook for the bot side.

Changed in `IrisBot/main.py` (five small additions, nothing removed):
1. `from atlas import AtlasBridge, atlas_context_note, setup_atlas`.
2. `atlas_bridge = AtlasBridge(bot, groq_fn=call_groq)` after `call_groq`.
3. `atlas_note = await atlas_context_note()` appended to the AI system prompt in
   `AICog._generate_response`, so Discord `/ask` can use published Atlas data.
4. `await setup_atlas(bot, atlas_bridge)` at the end of `setup_hook` (adds the cog, starts
   the bridge if configured).
5. One line in `/help` listing the `/atlas` commands.

No existing command, cog, event handler, schema or data file was altered.

## Configuration

| Variable | Where | Meaning |
| --- | --- | --- |
| `IRIS_INTEGRATION_TOKEN` | Atlas One | Shared secret accepted from Iris |
| `IRIS_BRIDGE_URL` | Atlas One | Base URL of the bot bridge (`http://127.0.0.1:8766` when co-located) |
| `IRIS_TIMEOUT_MS` | Atlas One | Bridge call timeout (default 8000) |
| `ATLASHUB_INTEGRATION_TOKEN` | Iris | Same secret, sent by the bot |
| `ATLASHUB_BASE_URL` | Iris | Public (or private) base URL of Atlas One |
| `ATLAS_GUILD_ID` | Iris | Guild used by `/atlas` commands (defaults to the first guild) |
| `IRIS_BRIDGE_ENABLED` | Iris | Set `false` to keep the outbound client but not listen |
| `IRIS_BRIDGE_HOST` / `IRIS_BRIDGE_PORT` | Iris | Loopback bind address, default `127.0.0.1:8766` |

Generate the secret once with `openssl rand -hex 32` and use the same value on both sides.
It must never reach browser code; it is only read from the server environment.

Optional Atlas One settings (Admin → Settings) choose the channels:
`iris_enabled`, `iris_dispatch_channel_id`, `iris_events_channel_id`,
`iris_tournaments_channel_id`, `iris_match_results_enabled`. With no channel configured a
delivery row is recorded as `skipped` with a reason instead of failing silently.

## Wire protocol

All calls use `Authorization: Bearer <shared secret>`, compared in constant time. Every
request and response is JSON. Bodies are validated before use.

### Atlas One → Iris

`GET /health`

```json
{ "ok": true, "service": "iris", "guilds": 1, "atlas": true }
```

`POST /v1/deliver`

```json
{
  "deliveryId": "uuid of the outbox row",
  "kind": "announcement | event | event_schedule | tournament | match_result",
  "channelId": "123456789012345678",
  "payload": {
    "title": "Atlas Cup bracket is live",
    "summary": "Winners round one starts tonight.",
    "url": "https://atlas.example/tournaments/atlas-cup",
    "fields": [{ "label": "Format", "value": "Double elimination" }],
    "footer": "Atlas One"
  }
}
```

Response: `{ "ok": true, "messageId": "...", "channelId": "..." }`. If the same
`deliveryId` was already posted, the bridge replies `{ "ok": true, "duplicate": true }` with
the original message ID and posts nothing.

`POST /v1/ask`

```json
{
  "question": "When is the next tournament?",
  "context": "compact Atlas snapshot built by Atlas One",
  "history": [{ "role": "user", "content": "hi" }]
}
```

Response: `{ "ok": true, "answer": "..." }`. The bridge never invents data: the system
prompt instructs it to answer only from the supplied context and to say when something is
not published.

### Iris → Atlas One

`GET /api/iris/context` — published announcements, upcoming events, tournaments, approved
projects, resources and counts. Used by `/atlas upcoming`, `/atlas dispatch`,
`/atlas projects`, `/atlas status` and by the prompt note for Discord `/ask`. Cached by the
bot for 60 seconds to avoid a request per message.

`POST /api/iris/dispatch` — publishes an announcement from Discord.

```json
{
  "title": "Community night moved to Friday",
  "body": "Full announcement text (markdown)",
  "category": "community",
  "authorDiscordId": "123456789012345678",
  "authorName": "Display name",
  "discordMessageId": "optional, for idempotency"
}
```

Response: `{ "ok": true, "id": "...", "slug": "...", "url": "/dispatch/..." }`. A repeat
with the same `discordMessageId` returns `{ "ok": true, "duplicate": true }` and creates
nothing.

`GET /api/iris/health` — database-backed probe used by the admin panel and `/atlas status`.

## Loop and duplicate prevention

Structural, not conventional:

1. Announcements created through `/api/iris/dispatch` are stored with `source = 'iris'`,
   and `enqueueIrisDelivery` returns early for that source. Discord-originated content is
   never sent back to Discord.
2. Every outbound post has an `idempotency_key` with a unique index in
   `iris_deliveries`. Two admin actions that would announce the same thing cannot enqueue
   two rows.
3. The bridge keeps `data/atlas_deliveries.json` mapping `deliveryId → messageId`, so a
   retry after a timeout does not double-post.
4. Deliveries are claimed atomically (`status = 'sending'`, `claimed_at`), so a cron run
   and an `after()` flush cannot send the same row at once.
5. Notifications use `dedupe_key` per recipient, so re-publishing does not spam members.

## Failure behaviour

| Failure | Result |
| --- | --- |
| Iris offline / bridge unreachable | Rows stay `pending`; admin panel shows the error and offers retry; everything else on the site works |
| No channel configured for a kind | Row is stored as `skipped` with the reason, visible in Admin → Settings |
| Discord rejects the post (permissions, deleted channel) | Row marked `failed` with Discord's message; retry after fixing |
| Atlas One offline for Iris | `/atlas` replies "Atlas One is not reachable"; Discord `/ask` falls back to its previous prompt; no bot feature breaks |
| Bad or missing token | `401` on both directions; body never processed |
| Cross-origin browser call to `/api/iris/ask` | `403` |
| Slow bridge | Timeout (`IRIS_TIMEOUT_MS`), row left pending |

## Running it locally

1. Start Atlas One: `bun run dev` with `IRIS_BRIDGE_URL=http://127.0.0.1:8766` and
   `IRIS_INTEGRATION_TOKEN=<secret>` in `.env.local`.
2. In `IrisBot/.env` add `ATLASHUB_BASE_URL`, `ATLASHUB_INTEGRATION_TOKEN=<same secret>`,
   `ATLAS_GUILD_ID`, then run `python main.py`. The log shows
   `[atlas] bridge listening on http://127.0.0.1:8766`.
3. In Atlas One, sign in as an owner → Admin → Settings: enable Iris and set the channel IDs
   (right-click a channel → Copy Channel ID with Developer Mode).
4. Publish an announcement. The delivery should leave `pending` and the post appear in the
   channel; Admin → Settings lists the message ID.
5. In Discord: `/atlas status`, `/atlas upcoming`, `/atlas dispatch`, `/atlas projects`.
   `/atlas publish title body category` (moderator) publishes into Atlas Dispatch.

If the bot and Atlas One are on different machines, `IRIS_BRIDGE_URL` must point at an
address the site can reach (private network, VPN, or an HTTPS reverse proxy that forwards
only `/health` and `/v1/*`). Do not expose the bridge to the public internet without TLS and
a firewall rule limiting it to the site's egress addresses.

## Verification status

Verified locally without Discord credentials:

- `GET /api/iris/context` → `401` without a token, `200` with the right one, including after
  publishing content; snapshot reflects published rows only.
- `POST /api/iris/dispatch` → `401` unauthenticated, `201` on first call, duplicate response
  on the second call with the same Discord message ID, and no outbox row created for it.
- `POST /api/iris/ask` → offline mode with a grounded, explicit answer when the bridge is
  down; `403` for a foreign `Origin`; `429` when rate limited.
- Delivery rows are created for events, tournaments and announcements and are marked
  `skipped` when no channel is configured.
- `atlas.py` and the modified `main.py` pass `python -m py_compile`.

Not verified here (needs a real bot token and guild): the bridge actually posting to
Discord, `/v1/ask` reaching Groq, and the `/atlas` commands live in Discord.
