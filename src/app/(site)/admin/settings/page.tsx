import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/viewer";
import { can } from "@/lib/permissions";
import { getSettings, SETTINGS_LABELS } from "@/lib/settings";
import {
  countPendingDeliveries,
  irisHealth,
  irisUsable,
  listIrisDeliveries,
  listIrisEvents,
} from "@/lib/iris";
import {
  checkIrisAction,
  drainDeliveriesAction,
  retryDeliveryAction,
  saveSettingsAction,
} from "@/lib/actions/admin/access";
import { SubmitButton } from "@/components/submit-button";
import { Notice, StatusText } from "@/components/ui";
import { formatDateTime, relativeTime, titleCase } from "@/lib/format";

export const metadata: Metadata = { title: "Settings & Iris · Admin" };

export default async function AdminSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const viewer = await requirePermissionPage("settings.manage");
  const messages = await searchParams;
  const canManageIris = can(viewer.permissions, "iris.manage");
  const [settings, health, deliveries, pending, events] = await Promise.all([
    getSettings(),
    irisHealth(),
    listIrisDeliveries(20),
    countPendingDeliveries(),
    listIrisEvents(15),
  ]);

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>Settings & Iris</h1>
          <p>
            Platform configuration and the Discord connection. Secrets stay in environment variables;
            nothing privileged is editable from the browser.
          </p>
        </div>
      </div>
      <Notice notice={messages.notice} error={messages.error} />

      <div className="admin-grid">
        <section>
          <div className="section-head">
            <h2>Community</h2>
          </div>
          <form action={saveSettingsAction} className="form">
            <label className="field">
              <span>{SETTINGS_LABELS.community_discord_url}</span>
              <input
                className="input"
                name="community_discord_url"
                type="url"
                defaultValue={settings.community_discord_url}
                placeholder="https://discord.gg/..."
              />
              <span className="hint">Shown in the header, footer and on registrations. Empty hides it.</span>
            </label>
            <label className="field">
              <span>{SETTINGS_LABELS.community_tagline}</span>
              <input
                className="input"
                name="community_tagline"
                defaultValue={settings.community_tagline}
                maxLength={160}
              />
            </label>

            <div className="section-head" style={{ marginTop: 12 }}>
              <h2>Iris</h2>
            </div>
            <label className="check">
              <input type="checkbox" name="iris_enabled" defaultChecked={settings.iris_enabled} />
              <span>Send published Atlas content to Iris</span>
            </label>
            <div className="form-grid">
              <label className="field">
                <span>{SETTINGS_LABELS.iris_dispatch_channel_id}</span>
                <input
                  className="input"
                  name="iris_dispatch_channel_id"
                  defaultValue={settings.iris_dispatch_channel_id}
                  placeholder="Discord channel ID"
                />
              </label>
              <label className="field">
                <span>{SETTINGS_LABELS.iris_events_channel_id}</span>
                <input
                  className="input"
                  name="iris_events_channel_id"
                  defaultValue={settings.iris_events_channel_id}
                  placeholder="Discord channel ID"
                />
              </label>
              <label className="field">
                <span>{SETTINGS_LABELS.iris_tournaments_channel_id}</span>
                <input
                  className="input"
                  name="iris_tournaments_channel_id"
                  defaultValue={settings.iris_tournaments_channel_id}
                  placeholder="Discord channel ID"
                />
              </label>
            </div>
            <label className="check">
              <input
                type="checkbox"
                name="iris_match_results_enabled"
                defaultChecked={settings.iris_match_results_enabled}
              />
              <span>{SETTINGS_LABELS.iris_match_results_enabled}</span>
            </label>
            <div className="form-foot">
              <SubmitButton pendingLabel="Saving…">Save settings</SubmitButton>
            </div>
            <p className="hint" style={{ margin: 0 }}>
              The bridge URL and shared token are environment variables (IRIS_BRIDGE_URL,
              IRIS_INTEGRATION_TOKEN). They never appear in this page.
            </p>
          </form>
        </section>

        <section className="admin-sticky">
          <div className="section-head">
            <h2>Connection</h2>
            <StatusText tone={health.reachable ? "open" : "closed"}>
              {health.reachable ? "Online" : "Offline"}
            </StatusText>
          </div>
          <p className="hint" style={{ marginTop: -6 }}>
            {health.detail} {irisUsable() ? "" : "Set the bridge URL and token to enable delivery."}
          </p>
          {canManageIris ? (
            <div className="cluster" style={{ marginTop: 12 }}>
              <form action={checkIrisAction}>
                <SubmitButton className="btn btn-sm" pendingLabel="Checking…">
                  Check connection
                </SubmitButton>
              </form>
              <form action={drainDeliveriesAction}>
                <SubmitButton className="btn btn-sm" pendingLabel="Sending…">
                  Send queued posts
                </SubmitButton>
              </form>
            </div>
          ) : null}
          <p className="hint" style={{ marginTop: 10 }}>
            {pending} queued or failed {pending === 1 ? "post" : "posts"}.
          </p>

        </section>
      </div>

      <section className="admin-section admin-log-rule">
        <div className="section-head">
          <h2>Recent deliveries</h2>
          <span className="more">{deliveries.length}</span>
        </div>
        {deliveries.length === 0 ? (
            <p className="hint">
              Nothing queued. Publishing an announcement or opening a tournament creates a delivery once a
              channel is configured.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Created</th>
                    <th>Kind</th>
                    <th>Status</th>
                    <th>Detail</th>
                    {canManageIris ? <th /> : null}
                  </tr>
                </thead>
                <tbody>
                  {deliveries.map((delivery) => (
                    <tr key={delivery.id}>
                      <td className="num">{relativeTime(delivery.created_at)}</td>
                      <td>{titleCase(delivery.kind)}</td>
                      <td>{titleCase(delivery.status)}</td>
                      <td>
                        {delivery.last_error ??
                          (delivery.discord_message_id
                            ? `Message ${delivery.discord_message_id}`
                            : "")}
                      </td>
                      {canManageIris ? (
                        <td className="actions-cell">
                          {delivery.status === "failed" || delivery.status === "skipped" ? (
                            <form action={retryDeliveryAction}>
                              <input type="hidden" name="id" value={delivery.id} />
                              <SubmitButton className="btn btn-sm btn-quiet" pendingLabel="…">
                                Retry
                              </SubmitButton>
                            </form>
                          ) : null}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </section>

      <section className="admin-section">
        <div className="section-head">
          <h2>Integration log</h2>
          <span className="more">{events.length}</span>
        </div>
        {events.length === 0 ? (
          <p className="hint">No integration calls yet.</p>
        ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Direction</th>
                    <th>Operation</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((event) => (
                    <tr key={event.id}>
                      <td className="num">{formatDateTime(event.created_at)}</td>
                      <td>{titleCase(event.direction)}</td>
                      <td className="num">{event.operation}</td>
                      <td>
                        {event.ok ? "OK" : "Failed"}
                        {event.detail ? ` — ${event.detail}` : ""}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
