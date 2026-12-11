import { describe, it, expect, vi, beforeEach } from "vitest";
import type { H3Event } from "h3";
import * as dbModule from "~~/server/utils/db";
import * as authModule from "~~/server/utils/auth";
import type { DbClient } from "~~/server/utils/prismaClient";
import inviteCreateHandler from "~~/server/api/household/[householdId]/invite.post";
import leavePostHandler from "~~/server/api/household/[householdId]/leave.post";
import inviteValidateHandler from "~~/server/api/invites/[id]/index.get";
import inviteAcceptHandler from "~~/server/api/invites/[id]/accept.post";

vi.mock("~~/server/utils/auth", { spy: true });
vi.mock("~~/server/utils/db", { spy: true });

const HOUSEHOLD_ID = "00000000-0000-4000-8000-000000000001";
const TARGET_HOUSEHOLD_ID = "00000000-0000-4000-8000-000000000002";
const INVITE_ID = "00000000-0000-4000-8000-000000000010";

function makeEvent(params: Record<string, string>): H3Event {
  return {
    context: { params },
  } as unknown as H3Event;
}

describe("Household Invite & Leave APIs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(authModule, "resolveAuth").mockResolvedValue({ userId: "user-1" });
  });

  describe("POST /api/household/:householdId/invite", () => {
    it("rejects non-owners with 403", async () => {
      const dispose = vi.fn();
      vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
        db: {
          client: {
            orm: {
              public: {
                Household: {
                  where: vi.fn().mockReturnValue({
                    first: vi.fn().mockResolvedValue({
                      id: HOUSEHOLD_ID,
                      name: "Partner's household",
                      ownerId: "other-owner",
                    }),
                  }),
                },
              },
            },
          } as unknown as DbClient,
        },
        isConnected: () => false,
        dispose,
      });

      await expect(
        inviteCreateHandler(makeEvent({ householdId: HOUSEHOLD_ID }))
      ).rejects.toMatchObject({ statusCode: 403 });
      expect(dispose).toHaveBeenCalledTimes(1);
    });

    it("reuses an active invite if one already exists", async () => {
      const dispose = vi.fn();
      const futureExpiry = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      const inviteCreate = vi.fn();

      vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
        db: {
          client: {
            orm: {
              public: {
                Household: {
                  where: vi.fn().mockReturnValue({
                    first: vi.fn().mockResolvedValue({
                      id: HOUSEHOLD_ID,
                      name: "Alex's household",
                      ownerId: "user-1",
                    }),
                  }),
                },
                HouseholdInvite: {
                  where: vi.fn().mockReturnValue({
                    all: vi.fn().mockResolvedValue([
                      {
                        id: INVITE_ID,
                        householdId: HOUSEHOLD_ID,
                        householdName: "Alex's household",
                        expiresAt: futureExpiry,
                      },
                    ]),
                  }),
                  create: inviteCreate,
                },
              },
            },
          } as unknown as DbClient,
        },
        isConnected: () => false,
        dispose,
      });

      const res = await inviteCreateHandler(makeEvent({ householdId: HOUSEHOLD_ID }));
      expect(res).toEqual({
        success: true,
        data: {
          id: INVITE_ID,
          householdId: HOUSEHOLD_ID,
          householdName: "Alex's household",
          expiresAt: futureExpiry,
        },
      });
      expect(inviteCreate).not.toHaveBeenCalled();
    });

    it("creates a new 24h invite when none is active", async () => {
      const dispose = vi.fn();
      const expiredAt = new Date(Date.now() - 60 * 1000).toISOString();
      const inviteCreate = vi.fn().mockResolvedValue({});

      vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
        db: {
          client: {
            orm: {
              public: {
                Household: {
                  where: vi.fn().mockReturnValue({
                    first: vi.fn().mockResolvedValue({
                      id: HOUSEHOLD_ID,
                      name: "Alex's household",
                      ownerId: "user-1",
                    }),
                  }),
                },
                HouseholdInvite: {
                  where: vi.fn().mockReturnValue({
                    all: vi.fn().mockResolvedValue([
                      {
                        id: INVITE_ID,
                        householdId: HOUSEHOLD_ID,
                        householdName: "Alex's household",
                        expiresAt: expiredAt,
                      },
                    ]),
                  }),
                  create: inviteCreate,
                },
              },
            },
          } as unknown as DbClient,
        },
        isConnected: () => false,
        dispose,
      });

      const res = await inviteCreateHandler(makeEvent({ householdId: HOUSEHOLD_ID }));
      expect(res.success).toBe(true);
      expect(res.data.householdId).toBe(HOUSEHOLD_ID);
      expect(res.data.householdName).toBe("Alex's household");
      expect(inviteCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          householdId: HOUSEHOLD_ID,
          householdName: "Alex's household",
          ownerId: "user-1",
          createdBy: "user-1",
          updatedBy: "user-1",
        })
      );
      const diffMs = Date.parse(res.data.expiresAt) - Date.now();
      expect(diffMs).toBeGreaterThan(23 * 60 * 60 * 1000);
      expect(diffMs).toBeLessThanOrEqual(24 * 60 * 60 * 1000 + 5000);
    });
  });

  describe("POST /api/household/:householdId/leave", () => {
    it("offboards user inside a transaction", async () => {
      const dispose = vi.fn();
      const memberDelete = vi.fn().mockResolvedValue(undefined);

      const mockClient = {
        orm: {
          public: {
            Household: {
              where: vi.fn().mockReturnValue({
                first: vi.fn().mockResolvedValue({
                  id: HOUSEHOLD_ID,
                  ownerId: "other-owner",
                }),
              }),
            },
          },
        },
        transaction: vi.fn(async (fn) =>
          fn({
            orm: {
              public: {
                HouseholdMember: {
                  where: vi.fn((q: Record<string, unknown>) =>
                    q.id
                      ? { delete: memberDelete }
                      : {
                          first: vi.fn().mockResolvedValue({
                            id: "m-1",
                            householdId: HOUSEHOLD_ID,
                            userId: "user-1",
                          }),
                        }
                  ),
                },
                Household: {
                  where: vi.fn().mockReturnValue({
                    first: vi.fn().mockResolvedValue({
                      id: HOUSEHOLD_ID,
                      ownerId: "other-owner",
                    }),
                  }),
                },
              },
            },
          })
        ),
      } as unknown as DbClient;

      vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
        db: { client: mockClient },
        isConnected: () => false,
        dispose,
      });

      const res = await leavePostHandler(makeEvent({ householdId: HOUSEHOLD_ID }));
      expect(res).toEqual({ success: true });
      expect(memberDelete).toHaveBeenCalledTimes(1);
      expect(dispose).toHaveBeenCalledTimes(1);
    });
  });

  describe("GET /api/invites/:id", () => {
    it("returns expired when invite expiresAt is in the past", async () => {
      const dispose = vi.fn();
      vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
        db: {
          client: {
            orm: {
              public: {
                HouseholdInvite: {
                  where: vi.fn().mockReturnValue({
                    first: vi.fn().mockResolvedValue({
                      id: INVITE_ID,
                      householdId: TARGET_HOUSEHOLD_ID,
                      householdName: "Target Home",
                      expiresAt: new Date(Date.now() - 1000).toISOString(),
                    }),
                  }),
                },
              },
            },
          } as unknown as DbClient,
        },
        isConnected: () => false,
        dispose,
      });

      const res = await inviteValidateHandler(makeEvent({ id: INVITE_ID }));
      expect(res).toEqual({
        success: true,
        data: { status: "expired" },
      });
    });

    it("returns already_member when user is already in the target household", async () => {
      const dispose = vi.fn();
      vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
        db: {
          client: {
            orm: {
              public: {
                HouseholdInvite: {
                  where: vi.fn().mockReturnValue({
                    first: vi.fn().mockResolvedValue({
                      id: INVITE_ID,
                      householdId: TARGET_HOUSEHOLD_ID,
                      householdName: "Target Home",
                      expiresAt: new Date(Date.now() + 60_000).toISOString(),
                    }),
                  }),
                },
                HouseholdMember: {
                  where: vi.fn().mockReturnValue({
                    all: vi.fn().mockResolvedValue([
                      { id: "m-1", householdId: TARGET_HOUSEHOLD_ID, userId: "user-1" },
                    ]),
                  }),
                },
              },
            },
          } as unknown as DbClient,
        },
        isConnected: () => false,
        dispose,
      });

      const res = await inviteValidateHandler(makeEvent({ id: INVITE_ID }));
      expect(res).toEqual({
        success: true,
        data: { status: "already_member", householdName: "Target Home" },
      });
    });

    it("returns valid with needsConfirmation=true when user has pantry items", async () => {
      const dispose = vi.fn();
      vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
        db: {
          client: {
            orm: {
              public: {
                HouseholdInvite: {
                  where: vi.fn().mockReturnValue({
                    first: vi.fn().mockResolvedValue({
                      id: INVITE_ID,
                      householdId: TARGET_HOUSEHOLD_ID,
                      householdName: "Target Home",
                      expiresAt: new Date(Date.now() + 60_000).toISOString(),
                    }),
                  }),
                },
                HouseholdMember: {
                  where: vi.fn().mockReturnValue({
                    all: vi.fn().mockResolvedValue([
                      { id: "m-1", householdId: HOUSEHOLD_ID, userId: "user-1" },
                    ]),
                  }),
                },
                PantryItem: {
                  where: vi.fn().mockReturnValue({
                    first: vi.fn().mockResolvedValue({ id: "p-1", name: "Milk" }),
                  }),
                },
                Household: {
                  where: vi.fn().mockReturnValue({
                    first: vi.fn().mockResolvedValue({
                      id: HOUSEHOLD_ID,
                      ownerId: "user-1",
                    }),
                  }),
                },
              },
            },
          } as unknown as DbClient,
        },
        isConnected: () => false,
        dispose,
      });

      const res = await inviteValidateHandler(makeEvent({ id: INVITE_ID }));
      expect(res).toEqual({
        success: true,
        data: {
          status: "valid",
          inviteId: INVITE_ID,
          householdId: TARGET_HOUSEHOLD_ID,
          householdName: "Target Home",
          needsConfirmation: true,
          hasOtherMembers: false,
        },
      });
    });
  });

  describe("POST /api/invites/:id/accept", () => {
    it("offboards from current household and joins target household with inviteId", async () => {
      const dispose = vi.fn();
      const oldMemberDelete = vi.fn().mockResolvedValue(undefined);
      const oldHouseholdDelete = vi.fn().mockResolvedValue(undefined);
      const newMemberCreate = vi.fn().mockResolvedValue({});

      const mockClient = {
        orm: {
          public: {
            HouseholdInvite: {
              where: vi.fn().mockReturnValue({
                first: vi.fn().mockResolvedValue({
                  id: INVITE_ID,
                  householdId: TARGET_HOUSEHOLD_ID,
                  householdName: "Target Home",
                  ownerId: "target-owner-1",
                  expiresAt: new Date(Date.now() + 60_000).toISOString(),
                }),
              }),
            },
            HouseholdMember: {
              where: vi.fn().mockReturnValue({
                all: vi.fn().mockResolvedValue([
                  { id: "m-old", householdId: HOUSEHOLD_ID, userId: "user-1" },
                ]),
              }),
            },
          },
        },
        transaction: vi.fn(async (fn) =>
          fn({
            orm: {
              public: {
                HouseholdMember: {
                  where: vi.fn((q: Record<string, unknown>) => {
                    if (q.id) return { delete: oldMemberDelete };
                    if (q.userId) {
                      return {
                        first: vi.fn().mockResolvedValue({
                          id: "m-old",
                          householdId: HOUSEHOLD_ID,
                          userId: "user-1",
                        }),
                      };
                    }
                    return {
                      all: vi.fn().mockResolvedValue([
                        { id: "m-old", householdId: HOUSEHOLD_ID, userId: "user-1" },
                      ]),
                    };
                  }),
                  create: newMemberCreate,
                },
                Household: {
                  where: vi.fn().mockReturnValue({
                    first: vi.fn().mockResolvedValue({
                      id: HOUSEHOLD_ID,
                      ownerId: "user-1",
                    }),
                    delete: oldHouseholdDelete,
                  }),
                },
              },
            },
          })
        ),
      } as unknown as DbClient;

      vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
        db: { client: mockClient },
        isConnected: () => false,
        dispose,
      });

      const res = await inviteAcceptHandler(makeEvent({ id: INVITE_ID }));
      expect(res).toEqual({
        success: true,
        data: { householdId: TARGET_HOUSEHOLD_ID },
      });
      expect(oldMemberDelete).toHaveBeenCalledTimes(1);
      expect(oldHouseholdDelete).toHaveBeenCalledTimes(1);
      expect(newMemberCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          householdId: TARGET_HOUSEHOLD_ID,
          userId: "user-1",
          ownerId: "target-owner-1",
          inviteId: INVITE_ID,
          createdBy: "user-1",
          updatedBy: "user-1",
        })
      );
    });
  });
});
