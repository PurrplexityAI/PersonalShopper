import { describe, it, expect, vi, beforeEach } from "vitest";
import type { H3Event } from "h3";
import * as dbModule from "~~/server/utils/db";
import * as authModule from "~~/server/utils/auth";
import type { DbClient } from "~~/server/utils/prismaClient";
import householdGetHandler from "~~/server/api/household/index.get";

vi.mock("~~/server/utils/auth", { spy: true });
vi.mock("~~/server/utils/db", { spy: true });

describe("GET /api/household", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(authModule, "resolveAuth").mockResolvedValue({ userId: "stub_24601" });
  });

  it("returns existing household summary when user has exactly 1 membership", async () => {
    const existingHouseholdId = "00000000-0000-4000-8000-000000000001";
    const dispose = vi.fn();
    const memberAll = vi
      .fn()
      .mockResolvedValueOnce([
        { id: "m-1", householdId: existingHouseholdId, userId: "stub_24601" },
      ])
      .mockResolvedValueOnce([
        { id: "m-1", householdId: existingHouseholdId, userId: "stub_24601" },
      ]);

    vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: {
        client: {
          orm: {
            public: {
              HouseholdMember: {
                where: vi.fn().mockReturnValue({
                  all: memberAll,
                }),
              },
              Household: {
                where: vi.fn().mockReturnValue({
                  first: vi.fn().mockResolvedValue({
                    id: existingHouseholdId,
                    name: "Alex Ali's household",
                    ownerId: "stub_24601",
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

    const userInfoSpy = vi.spyOn(authModule, "getAuthUserInfo");
    const res = await householdGetHandler({ context: {} } as unknown as H3Event);
    expect(res).toEqual({
      success: true,
      data: {
        householdId: existingHouseholdId,
        name: "Alex Ali's household",
        ownerId: "stub_24601",
        isOwner: true,
        hasOtherMembers: false,
        mcpEnabled: false,
      },
    });
    expect(userInfoSpy).not.toHaveBeenCalled();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("returns guest household summary when user is not the owner", async () => {
    const existingHouseholdId = "00000000-0000-4000-8000-000000000001";
    const dispose = vi.fn();

    vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: {
        client: {
          orm: {
            public: {
              HouseholdMember: {
                where: vi.fn().mockReturnValue({
                  all: vi.fn().mockResolvedValue([
                    { id: "m-2", householdId: existingHouseholdId, userId: "stub_24601" },
                  ]),
                }),
              },
              Household: {
                where: vi.fn().mockReturnValue({
                  first: vi.fn().mockResolvedValue({
                    id: existingHouseholdId,
                    name: "Partner's household",
                    ownerId: "owner_999",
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

    const res = await householdGetHandler({ context: {} } as unknown as H3Event);
    expect(res).toEqual({
      success: true,
      data: {
        householdId: existingHouseholdId,
        name: "Partner's household",
        ownerId: "owner_999",
        isOwner: false,
        hasOtherMembers: true,
        mcpEnabled: false,
      },
    });
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("creates a new household and membership when user has 0 memberships", async () => {
    const dispose = vi.fn();
    const householdCreate = vi.fn().mockResolvedValue({});
    const memberCreate = vi.fn().mockResolvedValue({});

    const mockClient = {
      orm: {
        public: {
          HouseholdMember: {
            where: vi.fn().mockReturnValue({
              all: vi.fn().mockResolvedValue([]),
            }),
          },
        },
      },
      transaction: vi.fn(async (fn) =>
        fn({
          orm: {
            public: {
              Household: { create: householdCreate },
              HouseholdMember: { create: memberCreate },
            },
          },
        })
      ),
    } as unknown as DbClient;

    vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: { client: mockClient },
      isConnected: () => true,
      dispose,
    });

    vi.spyOn(authModule, "getAuthUserInfo").mockResolvedValueOnce({
      sub: "stub_24601",
      name: "Alex Ali",
      email: "alex@example.com",
    });

    const res = await householdGetHandler({ context: {} } as unknown as H3Event);
    expect(res.success).toBe(true);
    expect(res.data.householdId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
    expect(householdCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        id: res.data.householdId,
        name: "Alex Ali's household",
        ownerId: "stub_24601",
        createdBy: "stub_24601",
        updatedBy: "stub_24601",
      })
    );
    expect(memberCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        householdId: res.data.householdId,
        userId: "stub_24601",
        ownerId: "stub_24601",
        createdBy: "stub_24601",
        updatedBy: "stub_24601",
      })
    );
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("falls back to My Household when /userinfo does not return a full name", async () => {
    const dispose = vi.fn();
    const householdCreate = vi.fn().mockResolvedValue({});
    const memberCreate = vi.fn().mockResolvedValue({});

    const mockClient = {
      orm: {
        public: {
          HouseholdMember: {
            where: vi.fn().mockReturnValue({
              all: vi.fn().mockResolvedValue([]),
            }),
          },
        },
      },
      transaction: vi.fn(async (fn) =>
        fn({
          orm: {
            public: {
              Household: { create: householdCreate },
              HouseholdMember: { create: memberCreate },
            },
          },
        })
      ),
    } as unknown as DbClient;

    vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: { client: mockClient },
      isConnected: () => true,
      dispose,
    });
    vi.spyOn(authModule, "getAuthUserInfo").mockResolvedValueOnce(null);

    const res = await householdGetHandler({ context: {} } as unknown as H3Event);
    expect(res.success).toBe(true);
    expect(householdCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        id: res.data.householdId,
        name: "My Household",
      })
    );
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("throws 501 when user has multiple household memberships", async () => {
    const dispose = vi.fn();
    vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: {
        client: {
          orm: {
            public: {
              HouseholdMember: {
                where: vi.fn().mockReturnValue({
                  all: vi.fn().mockResolvedValue([
                    { id: "m-1", householdId: "h-1", userId: "stub_24601" },
                    { id: "m-2", householdId: "h-2", userId: "stub_24601" },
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

    await expect(
      householdGetHandler({ context: {} } as unknown as H3Event)
    ).rejects.toMatchObject({
      statusCode: 501,
    });
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("rejects unauthenticated requests with 401", async () => {
    vi.spyOn(authModule, "resolveAuth").mockResolvedValueOnce({ userId: null });

    await expect(
      householdGetHandler({ context: {} } as unknown as H3Event)
    ).rejects.toMatchObject({
      statusCode: 401,
    });
  });
});
