export {
  ROLE_KEYS,
  can,
  highestRole,
  isStaff,
  permissionsForRoles,
} from "../../src/lib/permissions";

/** Guards against a test-only helper accidentally importing server code. */
export function aimsAtNothing(): boolean {
  return true;
}
