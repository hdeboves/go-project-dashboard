import { describe, expect, it } from "vitest";
import { isTaskAssignedToUser } from "@/lib/retroplanning/task-filter";

describe("isTaskAssignedToUser (Mes tâches filter in Tâches & Planning)", () => {
  const paul = {
    id: "user-paul",
    name: "Paul Samuelson",
    email: "p.samuelson@gamersorigin.com",
  };

  it("matches exact ownerUserId", () => {
    expect(
      isTaskAssignedToUser(
        { ownerUserId: "user-paul", owner: null },
        paul
      )
    ).toBe(true);
    expect(
      isTaskAssignedToUser(
        { ownerUserId: "user-hugo", owner: "Hugo" },
        paul
      )
    ).toBe(false);
  });

  it("matches flexible owner strings (first name, full name, combined owners, accents)", () => {
    expect(isTaskAssignedToUser({ owner: "Paul" }, paul)).toBe(true);
    expect(isTaskAssignedToUser({ owner: "paul samuelson" }, paul)).toBe(true);
    expect(isTaskAssignedToUser({ owner: "Hugo / Paul" }, paul)).toBe(true);
    expect(
      isTaskAssignedToUser({ owner: "p.samuelson@gamersorigin.com" }, paul)
    ).toBe(true);
    expect(isTaskAssignedToUser({ owner: "Hugo Deboves" }, paul)).toBe(false);
    expect(isTaskAssignedToUser({ owner: null, ownerUserId: null }, paul)).toBe(
      false
    );
    expect(isTaskAssignedToUser({ owner: "Paul" }, null)).toBe(false);
  });
});
