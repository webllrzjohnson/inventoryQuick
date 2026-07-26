export const ROLES = ["owner", "admin", "staff", "readonly"] as const;
export type Role = (typeof ROLES)[number];

export type PermissionAction =
  | "read"
  | "write_inventory"
  | "manage_buildings"
  | "manage_members"
  | "manage_org"
  | "export_data";

/** Role hierarchy: owner > admin > staff > readonly. */
const ROLE_RANK: Record<Role, number> = {
  owner: 3,
  admin: 2,
  staff: 1,
  readonly: 0,
};

const MIN_RANK: Record<PermissionAction, number> = {
  read: ROLE_RANK.readonly,
  write_inventory: ROLE_RANK.staff,
  manage_buildings: ROLE_RANK.staff,
  export_data: ROLE_RANK.staff,
  manage_members: ROLE_RANK.admin,
  manage_org: ROLE_RANK.owner,
};

export function can(role: Role, action: PermissionAction): boolean {
  return ROLE_RANK[role] >= MIN_RANK[action];
}

export function roleAtLeast(role: Role, min: Role): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[min];
}
