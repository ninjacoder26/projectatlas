import { describe, expect, it } from "vitest";
import {
  ROLE_KEYS,
  aimsAtNothing,
  can,
  highestRole,
  isStaff,
  permissionsForRoles,
} from "./helpers/permissions";

describe("permission matrix", () => {
  it("gives owners every permission", () => {
    const permissions = permissionsForRoles(["owner"]);
    expect(can(permissions, "members.roles")).toBe(true);
    expect(can(permissions, "settings.manage")).toBe(true);
    expect(isStaff(permissions)).toBe(true);
  });

  it("keeps role assignment away from administrators", () => {
    const permissions = permissionsForRoles(["admin"]);
    expect(can(permissions, "members.roles")).toBe(false);
    expect(can(permissions, "events.manage")).toBe(true);
  });

  it("limits moderators and managers to their area", () => {
    const moderator = permissionsForRoles(["moderator"]);
    expect(can(moderator, "reports.resolve")).toBe(true);
    expect(can(moderator, "events.manage")).toBe(false);
    const events = permissionsForRoles(["event_manager"]);
    expect(can(events, "events.manage")).toBe(true);
    expect(can(events, "dispatch.publish")).toBe(false);
    const content = permissionsForRoles(["content_manager"]);
    expect(can(content, "dispatch.publish")).toBe(true);
    expect(can(content, "tournaments.manage")).toBe(false);
  });

  it("unions permissions for multiple roles", () => {
    const permissions = permissionsForRoles(["event_manager", "content_manager"]);
    expect(can(permissions, "events.manage")).toBe(true);
    expect(can(permissions, "dispatch.publish")).toBe(true);
    expect(can(permissions, "settings.manage")).toBe(false);
  });

  it("treats a plain member as not staff", () => {
    expect(isStaff(permissionsForRoles([]))).toBe(false);
    expect(highestRole([])).toBeNull();
    expect(highestRole(["content_manager", "admin"])).toBe("admin");
    expect(ROLE_KEYS).toContain("event_manager");
    expect(aimsAtNothing()).toBe(true);
  });
});
