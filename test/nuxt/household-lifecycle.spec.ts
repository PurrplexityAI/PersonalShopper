import { describe, it, expect, vi } from "vitest";
import { offboardUserFromHousehold, type DbOrmClient } from "~~/server/utils/householdLifecycle";

describe("offboardUserFromHousehold", () => {
  it("does nothing when user has no membership", async () => {
    const memberDelete = vi.fn();
    const householdDelete = vi.fn();
    const householdUpdate = vi.fn();

    const db = {
      orm: {
        public: {
          HouseholdMember: {
            where: vi.fn().mockReturnValue({
              first: vi.fn().mockResolvedValue(null),
              delete: memberDelete,
            }),
          },
          Household: {
            where: vi.fn().mockReturnValue({
              delete: householdDelete,
              update: householdUpdate,
            }),
          },
        },
      },
    } as unknown as DbOrmClient;

    await offboardUserFromHousehold(db, "user-1");

    expect(memberDelete).not.toHaveBeenCalled();
    expect(householdDelete).not.toHaveBeenCalled();
    expect(householdUpdate).not.toHaveBeenCalled();
  });

  it("deletes only the guest membership when a non-owner leaves", async () => {
    const memberDelete = vi.fn().mockResolvedValue(undefined);
    const householdDelete = vi.fn();
    const householdUpdate = vi.fn();
    const memberWhere = vi.fn((query: Record<string, unknown>) => {
      if (query.id) {
        return { delete: memberDelete };
      }
      return {
        first: vi.fn().mockResolvedValue({
          id: "m-guest",
          householdId: "h-1",
          userId: "guest-1",
        }),
      };
    });

    const db = {
      orm: {
        public: {
          HouseholdMember: { where: memberWhere },
          Household: {
            where: vi.fn().mockReturnValue({
              first: vi.fn().mockResolvedValue({
                id: "h-1",
                ownerId: "owner-1",
              }),
              delete: householdDelete,
              update: householdUpdate,
            }),
          },
        },
      },
    } as unknown as DbOrmClient;

    await offboardUserFromHousehold(db, "guest-1", "h-1");

    expect(memberWhere).toHaveBeenCalledWith({ id: "m-guest" });
    expect(memberDelete).toHaveBeenCalledTimes(1);
    expect(householdUpdate).not.toHaveBeenCalled();
    expect(householdDelete).not.toHaveBeenCalled();
  });

  it("transfers ownership to the next oldest member across invite, members, and household BEFORE deleting the owner membership", async () => {
    const callOrder: string[] = [];
    const inviteUpdate = vi.fn(async () => {
      callOrder.push("invite.update");
    });
    const memberUpdate = vi.fn(async () => {
      callOrder.push("member.update");
    });
    const memberDelete = vi.fn(async () => {
      callOrder.push("member.delete");
    });
    const householdUpdate = vi.fn(async () => {
      callOrder.push("household.update");
    });
    const householdDelete = vi.fn();

    const memberWhere = vi.fn((query: Record<string, unknown>) => {
      if (query.id) {
        return { delete: memberDelete };
      }
      if (query.householdId && query.userId) {
        return {
          first: vi.fn().mockResolvedValue({
            id: "m-owner",
            householdId: "h-1",
            userId: "owner-1",
          }),
        };
      }
      return {
        update: memberUpdate,
        all: vi.fn().mockResolvedValue([
          {
            id: "m-owner",
            householdId: "h-1",
            userId: "owner-1",
            createdAt: "2026-12-01T00:00:00.000Z",
          },
          {
            id: "m-newer",
            householdId: "h-1",
            userId: "user-newer",
            createdAt: "2026-12-05T00:00:00.000Z",
          },
          {
            id: "m-oldest",
            householdId: "h-1",
            userId: "user-oldest",
            createdAt: "2026-12-02T00:00:00.000Z",
          },
        ]),
      };
    });

    const db = {
      orm: {
        public: {
          HouseholdInvite: {
            where: vi.fn().mockReturnValue({
              update: inviteUpdate,
            }),
          },
          HouseholdMember: { where: memberWhere },
          Household: {
            where: vi.fn().mockReturnValue({
              first: vi.fn().mockResolvedValue({
                id: "h-1",
                ownerId: "owner-1",
              }),
              update: householdUpdate,
              delete: householdDelete,
            }),
          },
        },
      },
    } as unknown as DbOrmClient;

    await offboardUserFromHousehold(db, "owner-1", "h-1");

    expect(inviteUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId: "user-oldest",
        updatedBy: "owner-1",
      })
    );
    expect(memberUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId: "user-oldest",
        updatedBy: "owner-1",
      })
    );
    expect(householdUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId: "user-oldest",
        updatedBy: "owner-1",
      })
    );
    expect(memberWhere).toHaveBeenCalledWith({ id: "m-owner" });
    expect(callOrder).toEqual([
      "invite.update",
      "member.update",
      "household.update",
      "member.delete",
    ]);
    expect(householdDelete).not.toHaveBeenCalled();
  });

  it("deletes membership and household when the solo owner offboards", async () => {
    const callOrder: string[] = [];
    const memberDelete = vi.fn(async () => {
      callOrder.push("member.delete");
    });
    const householdDelete = vi.fn(async () => {
      callOrder.push("household.delete");
    });

    const memberWhere = vi.fn((query: Record<string, unknown>) => {
      if (query.id) {
        return { delete: memberDelete };
      }
      if (query.userId) {
        return {
          first: vi.fn().mockResolvedValue({
            id: "m-owner",
            householdId: "h-1",
            userId: "owner-1",
          }),
        };
      }
      return {
        all: vi.fn().mockResolvedValue([
          {
            id: "m-owner",
            householdId: "h-1",
            userId: "owner-1",
            createdAt: "2026-12-01T00:00:00.000Z",
          },
        ]),
      };
    });

    const db = {
      orm: {
        public: {
          HouseholdMember: { where: memberWhere },
          Household: {
            where: vi.fn().mockReturnValue({
              first: vi.fn().mockResolvedValue({
                id: "h-1",
                ownerId: "owner-1",
              }),
              delete: householdDelete,
            }),
          },
        },
      },
    } as unknown as DbOrmClient;

    await offboardUserFromHousehold(db, "owner-1");

    expect(callOrder).toEqual(["member.delete", "household.delete"]);
  });
});
