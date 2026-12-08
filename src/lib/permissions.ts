/**
 * Platform roles and their permissions.
 *
 * This matrix is the only definition of what a role may do. Pages, actions and
 * route handlers all ask `can()` with a permission from here; nothing checks a
 * role name directly, so permissions can be changed in one place.
 */

export const ROLE_KEYS = ["owner", "admin", "moderator", "event_manager", "content_manager"] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export const PERMISSIONS = [
  "dispatch.publish",
  "events.manage",
  "tournaments.manage",
  "hackathons.manage",
  "projects.review",
  "resources.manage",
  "members.view",
  "members.roles",
  "reports.resolve",
  "settings.manage",
  "audit.view",
  "iris.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<RoleKey, readonly Permission[]> = {
  owner: PERMISSIONS,
  admin: [
    "dispatch.publish",
    "events.manage",
    "tournaments.manage",
    "hackathons.manage",
    "projects.review",
    "resources.manage",
    "members.view",
    "reports.resolve",
    "settings.manage",
    "audit.view",
    "iris.manage",
  ],
  moderator: ["members.view", "reports.resolve", "projects.review"],
  event_manager: ["events.manage", "tournaments.manage"],
  content_manager: ["dispatch.publish", "projects.review", "resources.manage"],
};

export const ROLE_LABELS: Record<RoleKey, string> = {
  owner: "Owner",
  admin: "Administrator",
  moderator: "Moderator",
  event_manager: "Event manager",
  content_manager: "Content manager",
};

/** Permissions that open the administrative area. */
export const STAFF_PERMISSIONS: readonly Permission[] = PERMISSIONS;

export function isRoleKey(value: string): value is RoleKey {
  return (ROLE_KEYS as readonly string[]).includes(value);
}

export function permissionsForRoles(roles: readonly RoleKey[]): Set<Permission> {
  const set = new Set<Permission>();
  for (const role of roles) {
    for (const permission of ROLE_PERMISSIONS[role]) set.add(permission);
  }
  return set;
}

export function can(permissions: ReadonlySet<Permission>, permission: Permission): boolean {
  return permissions.has(permission);
}

export function isStaff(permissions: ReadonlySet<Permission>): boolean {
  for (const permission of STAFF_PERMISSIONS) {
    if (permissions.has(permission)) return true;
  }
  return false;
}

export function highestRole(roles: readonly RoleKey[]): RoleKey | null {
  for (const role of ROLE_KEYS) {
    if (roles.includes(role)) return role;
  }
  return null;
}
