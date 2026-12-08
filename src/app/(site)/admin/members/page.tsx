import Link from "next/link";
import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/viewer";
import { can, ROLE_KEYS, ROLE_LABELS } from "@/lib/permissions";
import { listMembers } from "@/lib/members";
import { listRoleMappings } from "@/lib/roles";
import { fetchGuildRoles } from "@/lib/auth/discord";
import { query } from "@/lib/db";
import {
  addRoleMappingAction,
  assignRoleAction,
  removeRoleMappingAction,
  revokeRoleAction,
} from "@/lib/actions/admin/access";
import { SubmitButton } from "@/components/submit-button";
import { Avatar, Notice } from "@/components/ui";
import { displayName, formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Members & roles · Admin" };

export default async function AdminMembersPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const viewer = await requirePermissionPage("members.view");
  const messages = await searchParams;
  const canManageRoles = can(viewer.permissions, "members.roles");
  const [members, roleRows, mappings, discordRoles] = await Promise.all([
    listMembers(120),
    query<{ discord_id: string; role_key: string; source: string }>(
      `select discord_id, role_key, source from member_roles order by granted_at`,
    ),
    listRoleMappings(),
    fetchGuildRoles(),
  ]);
  const rolesByMember = new Map<string, string[]>();
  for (const row of roleRows) {
    const list = rolesByMember.get(row.discord_id) ?? [];
    list.push(row.role_key);
    rolesByMember.set(row.discord_id, list);
  }
  const roleNames = new Map(discordRoles?.map((role) => [role.id, role.name]) ?? []);

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>Members & roles</h1>
          <p>
            Platform roles decide what an account can do. Discord roles can be mapped onto them, but
            server-side checks stay authoritative.
          </p>
        </div>
      </div>
      <Notice notice={messages.notice} error={messages.error} />

      {!canManageRoles ? (
        <p className="hint" style={{ marginBottom: 24 }}>
          You can view members. Changing roles requires an owner.
        </p>
      ) : null}

      <div className="admin-grid">
        <section>
          <div className="section-head">
            <h2>Members</h2>
            <span className="more">{members.length}</span>
          </div>
          <div className="rows" style={{ borderTop: 0 }}>
            {members.map((member) => {
              const roles = rolesByMember.get(member.discord_id) ?? [];
              return (
                <div className="row-plain" key={member.discord_id} style={{ alignItems: "flex-start" }}>
                  <span className="person" style={{ alignItems: "flex-start" }}>
                    <Avatar
                      discordId={member.discord_id}
                      hash={member.avatar_hash}
                      name={displayName(member)}
                      size={28}
                    />
                    <span>
                      <Link href={`/members/${member.username}`}>{displayName(member)}</Link>
                      <br />
                      <span className="hint">
                        @{member.username} ·{" "}
                        {member.membership_state === "member" ? "member" : "not in guild"} ·{" "}
                        {roles.length > 0
                          ? roles.map((role) => ROLE_LABELS[role as keyof typeof ROLE_LABELS] ?? role).join(", ")
                          : "no platform role"}
                      </span>
                    </span>
                  </span>
                  {canManageRoles ? (
                    <form action={assignRoleAction} className="inline-form">
                      <input type="hidden" name="discord_id" value={member.discord_id} />
                      <select className="select" name="role" defaultValue="moderator" style={{ width: 150 }}>
                        {ROLE_KEYS.map((role) => (
                          <option key={role} value={role}>
                            {ROLE_LABELS[role]}
                          </option>
                        ))}
                      </select>
                      <SubmitButton className="btn btn-sm" pendingLabel="…">
                        Grant
                      </SubmitButton>
                    </form>
                  ) : null}
                </div>
              );
            })}
          </div>

          {canManageRoles ? (
            <div style={{ marginTop: 26 }}>
              <div className="section-head">
                <h2>Revoke</h2>
              </div>
              <form action={revokeRoleAction} className="inline-form">
                <input className="input" name="discord_id" placeholder="Discord ID" required style={{ maxWidth: 200 }} />
                <select className="select" name="role" defaultValue="moderator" style={{ width: 150 }}>
                  {ROLE_KEYS.map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
                <SubmitButton className="btn btn-sm btn-danger" pendingLabel="…">
                  Revoke
                </SubmitButton>
              </form>
              <p className="hint" style={{ marginTop: 8 }}>
                Only manual grants are removed. Discord-sourced roles are re-synced from the server.
              </p>
            </div>
          ) : null}
        </section>

        <section>
          <div className="section-head">
            <h2>Discord role mappings</h2>
            <span className="more">{mappings.length}</span>
          </div>
          <p className="hint" style={{ marginTop: -8, marginBottom: 16 }}>
            A member holding a mapped Discord role receives the platform role on their next visit. Remove the
            mapping to take it away.
          </p>
          {mappings.length === 0 ? (
            <p className="hint">No mappings.</p>
          ) : (
            <div className="rows" style={{ borderTop: 0 }}>
              {mappings.map((mapping) => (
                <div className="row-plain" key={mapping.discord_role_id}>
                  <span>
                    {roleNames.get(mapping.discord_role_id) ?? "Discord role"}
                    <br />
                    <span className="hint mono">{mapping.discord_role_id}</span>
                  </span>
                  <span className="cluster" style={{ gap: 8 }}>
                    <span className="status">{ROLE_LABELS[mapping.role_key]}</span>
                    {canManageRoles ? (
                      <form action={removeRoleMappingAction}>
                        <input type="hidden" name="discord_role_id" value={mapping.discord_role_id} />
                        <SubmitButton className="btn btn-sm btn-quiet" pendingLabel="…">
                          Remove
                        </SubmitButton>
                      </form>
                    ) : null}
                  </span>
                </div>
              ))}
            </div>
          )}

          {canManageRoles ? (
            <form action={addRoleMappingAction} className="form" style={{ marginTop: 22, gap: 12 }}>
              <div className="form-grid">
                <label className="field">
                  <span>Discord role</span>
                  {discordRoles && discordRoles.length > 0 ? (
                    <select className="select" name="discord_role_id" required>
                      <option value="">Choose a role</option>
                      {discordRoles.map((role) => (
                        <option key={role.id} value={role.id}>
                          {role.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input className="input" name="discord_role_id" placeholder="Discord role ID" required />
                  )}
                  <span className="hint">
                    {discordRoles
                      ? "Roles were read with the bot token."
                      : "Discord roles could not be read; paste the role ID."}
                  </span>
                </label>
                <label className="field">
                  <span>Platform role</span>
                  <select className="select" name="role" defaultValue="moderator">
                    {ROLE_KEYS.map((role) => (
                      <option key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="form-foot">
                <SubmitButton className="btn btn-sm" pendingLabel="Saving…">
                  Add mapping
                </SubmitButton>
              </div>
              <p className="hint" style={{ margin: 0 }}>
                Owners act as break-glass access. Prefer mapping a Discord staff role over granting owner
                to individuals.
              </p>
            </form>
          ) : null}

          <div style={{ marginTop: 30 }}>
            <div className="section-head">
              <h2>How permissions work</h2>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Role</th>
                    <th>Can</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Owner</td>
                    <td>Everything, including roles, settings and audit history</td>
                  </tr>
                  <tr>
                    <td>Administrator</td>
                    <td>Content, events, tournaments, members, reports, settings</td>
                  </tr>
                  <tr>
                    <td>Moderator</td>
                    <td>Reports, project review, member list</td>
                  </tr>
                  <tr>
                    <td>Event manager</td>
                    <td>Events, tournaments and match results</td>
                  </tr>
                  <tr>
                    <td>Content manager</td>
                    <td>Atlas Dispatch, resources, project review</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="hint" style={{ marginTop: 12 }}>
              Every page, action and endpoint checks the resolved role on the server. A member since{" "}
              {formatDate(viewer.member.created_at)}.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
