import { describe, expect, it } from "vitest";
import { can, roleAtLeast } from "./roles";

describe("can", () => {
  it("lets everyone read", () => {
    expect(can("readonly", "read")).toBe(true);
    expect(can("staff", "read")).toBe(true);
    expect(can("owner", "read")).toBe(true);
  });

  it("blocks readonly from writing inventory", () => {
    expect(can("readonly", "write_inventory")).toBe(false);
    expect(can("staff", "write_inventory")).toBe(true);
  });

  it("restricts member management to admin and owner", () => {
    expect(can("staff", "manage_members")).toBe(false);
    expect(can("admin", "manage_members")).toBe(true);
    expect(can("owner", "manage_members")).toBe(true);
  });

  it("restricts org management to owner", () => {
    expect(can("admin", "manage_org")).toBe(false);
    expect(can("owner", "manage_org")).toBe(true);
  });
});

describe("roleAtLeast", () => {
  it("orders roles owner > admin > staff > readonly", () => {
    expect(roleAtLeast("owner", "admin")).toBe(true);
    expect(roleAtLeast("staff", "admin")).toBe(false);
    expect(roleAtLeast("staff", "staff")).toBe(true);
  });
});
