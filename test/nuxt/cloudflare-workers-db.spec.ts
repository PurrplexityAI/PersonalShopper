import { describe, it, expect, vi, beforeEach } from "vitest";
import type { H3Event } from "h3";
import { Client } from "pg";
import {
  getCloudflareContext,
  getDatabaseUrl,
  closeDb,
  createLazyPrismaClient,
  type DbClient,
} from "~~/server/utils/prismaClient";
import * as dbModule from "~~/server/utils/db";
import * as authModule from "~~/server/utils/auth";
import { defineApiHandler, defineHouseholdApiHandler } from "~~/server/utils/apiHandler";
import { getUsageConfig } from "~~/server/utils/usage";
import type { SubscriptionRecord } from "~~/shared/types";

vi.mock("~~/server/utils/auth", { spy: true });
vi.mock("~~/server/utils/db", { spy: true });

describe("Cloudflare Workers Database Lifecycle & Edge Compatibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(authModule, "resolveAuth").mockResolvedValue({ userId: "auth0|test-user" });
  });

  it("extracts env and ctx from event.context.cloudflare with context.waitUntil", () => {
    const mockWaitUntil = vi.fn();
    const mockEvent = {
      context: {
        cloudflare: {
          env: { NUXT_DATABASE_URL: "postgres://edge-user:pass@edge-host/db" },
          context: { waitUntil: mockWaitUntil },
        },
      },
    } as unknown as H3Event;

    const { env, ctx } = getCloudflareContext(mockEvent);
    expect(env?.NUXT_DATABASE_URL).toBe("postgres://edge-user:pass@edge-host/db");
    expect(ctx?.waitUntil).toBe(mockWaitUntil);
  });

  it("extracts env and ctx when using ctx alias", () => {
    const mockWaitUntil = vi.fn();
    const mockEvent = {
      context: {
        cloudflare: {
          env: { DATABASE_URL: "postgres://edge-fallback/db" },
          ctx: { waitUntil: mockWaitUntil },
        },
      },
    } as unknown as H3Event;

    const { env, ctx } = getCloudflareContext(mockEvent);
    expect(env?.DATABASE_URL).toBe("postgres://edge-fallback/db");
    expect(ctx?.waitUntil).toBe(mockWaitUntil);
  });

  it("resolves database url prioritizing Cloudflare Worker env over process.env", () => {
    const mockEvent = {
      context: {
        cloudflare: {
          env: {
            NUXT_DATABASE_URL: "postgres://worker-env-url/db",
          },
        },
      },
    } as unknown as H3Event;

    const originalProcessEnv = process.env.NUXT_DATABASE_URL;
    try {
      process.env.NUXT_DATABASE_URL = "postgres://process-env-url/db";
      const resolved = getDatabaseUrl(mockEvent);
      expect(resolved).toBe("postgres://worker-env-url/db");
    } finally {
      process.env.NUXT_DATABASE_URL = originalProcessEnv;
    }
  });

  it("falls back to process.env when event has no Cloudflare env", () => {
    const mockEvent = {
      context: {},
    } as unknown as H3Event;

    const originalProcessEnv = process.env.NUXT_DATABASE_URL;
    try {
      process.env.NUXT_DATABASE_URL = "postgres://process-env-url/db";
      const resolved = getDatabaseUrl(mockEvent);
      expect(resolved).toBe("postgres://process-env-url/db");
    } finally {
      process.env.NUXT_DATABASE_URL = originalProcessEnv;
    }
  });

  it("schedules db.close() via ctx.waitUntil on Cloudflare Workers", async () => {
    const waitUntilPromises: Promise<unknown>[] = [];
    const mockWaitUntil = vi.fn((p: Promise<unknown>) => {
      waitUntilPromises.push(p);
    });

    const mockEvent = {
      context: {
        cloudflare: {
          context: { waitUntil: mockWaitUntil },
        },
      },
    } as unknown as H3Event;

    const mockClose = vi.fn().mockResolvedValue(undefined);
    const mockDb = { close: mockClose } as unknown as DbClient;

    closeDb(mockDb, mockEvent);

    expect(mockWaitUntil).toHaveBeenCalledTimes(1);
    expect(mockClose).toHaveBeenCalledTimes(1);

    await Promise.all(waitUntilPromises);
  });

  it("handles db.close() errors in ctx.waitUntil gracefully without uncaught rejection", async () => {
    const waitUntilPromises: Promise<unknown>[] = [];
    const mockWaitUntil = vi.fn((p: Promise<unknown>) => {
      waitUntilPromises.push(p);
    });

    const mockEvent = {
      context: {
        cloudflare: {
          context: { waitUntil: mockWaitUntil },
        },
      },
    } as unknown as H3Event;

    const mockClose = vi.fn().mockRejectedValue(new Error("socket already closed"));
    const mockDb = { close: mockClose } as unknown as DbClient;

    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      closeDb(mockDb, mockEvent);
      expect(mockWaitUntil).toHaveBeenCalledTimes(1);
      await Promise.all(waitUntilPromises);
      expect(consoleSpy).toHaveBeenCalled();
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it("createRequestDb exposes client without connecting eagerly", () => {
    const waitUntilPromises: Promise<unknown>[] = [];
    const mockWaitUntil = vi.fn((p: Promise<unknown>) => {
      waitUntilPromises.push(p);
    });

    const mockEvent = {
      context: {
        cloudflare: {
          context: { waitUntil: mockWaitUntil },
        },
      },
    } as unknown as H3Event;

    const connectSpy = vi.spyOn(Client.prototype, "connect").mockResolvedValue(undefined);
    try {
      const req = dbModule.createRequestDb(mockEvent);
      expect(req.db.client).toBeDefined();
      expect(req.isConnected()).toBe(false);
      expect(connectSpy).not.toHaveBeenCalled();

      // Disposing an unused request DB should be a complete no-op
      req.dispose();
      expect(mockWaitUntil).not.toHaveBeenCalled();
    } finally {
      connectSpy.mockRestore();
    }
  });

  it("createRequestDb sets app.user_id once when the connection opens", async () => {
    const mockEvent = { context: {} } as unknown as H3Event;
    const connectSpy = vi.spyOn(Client.prototype, "connect").mockResolvedValue(undefined);
    const querySpy = vi
      .spyOn(Client.prototype, "query")
      .mockResolvedValue({ rows: [] } as never);
    const endSpy = vi.spyOn(Client.prototype, "end").mockResolvedValue(undefined);

    try {
      const req = dbModule.createRequestDb(mockEvent, {
        userId: "auth0|user-123",
      });
      expect(querySpy).not.toHaveBeenCalled();

      const conn = await req.db.client.runtime().connection();
      await conn.release?.();

      expect(connectSpy).toHaveBeenCalledTimes(1);
      expect(querySpy).toHaveBeenCalledTimes(1);
      expect(querySpy).toHaveBeenCalledWith(
        "SELECT set_config('app.user_id', $1, false)",
        ["auth0|user-123"]
      );

      req.dispose();
    } finally {
      connectSpy.mockRestore();
      querySpy.mockRestore();
      endSpy.mockRestore();
    }
  });

  it("createLazyPrismaClient connects once via interceptor, runs onConnect once, and cleans up via ctx.waitUntil", async () => {
    const waitUntilPromises: Promise<unknown>[] = [];
    const mockWaitUntil = vi.fn((p: Promise<unknown>) => {
      waitUntilPromises.push(p);
    });

    const mockEvent = {
      context: {
        cloudflare: {
          context: { waitUntil: mockWaitUntil },
        },
      },
    } as unknown as H3Event;

    const connectSpy = vi.spyOn(Client.prototype, "connect").mockResolvedValue(undefined);
    const endSpy = vi.spyOn(Client.prototype, "end").mockResolvedValue(undefined);
    const onConnect = vi.fn();

    try {
      const lazy = createLazyPrismaClient(mockEvent, onConnect);
      expect(lazy.isConnected()).toBe(false);
      expect(onConnect).not.toHaveBeenCalled();

      // Trigger connection via Prisma runtime acquisition and direct connect() call
      const runtime = lazy.db.runtime();
      await runtime.connection().then((conn) => conn.release?.());
      await (lazy.db as unknown as { connect: () => Promise<unknown> }).connect().catch(() => {});

      expect(lazy.isConnected()).toBe(true);
      expect(connectSpy).toHaveBeenCalledTimes(1);
      expect(onConnect).toHaveBeenCalledTimes(1);

      lazy.dispose();
      expect(mockWaitUntil).toHaveBeenCalledTimes(1);
      await Promise.all(waitUntilPromises);
      expect(endSpy).toHaveBeenCalledTimes(1);
    } finally {
      connectSpy.mockRestore();
      endSpy.mockRestore();
    }
  });

  it("defineApiHandler provides authenticated auth context and lazy db to handlers", async () => {
    const waitUntilPromises: Promise<unknown>[] = [];
    const mockEvent = {
      context: {
        cloudflare: {
          context: {
            waitUntil: vi.fn((p: Promise<unknown>) => waitUntilPromises.push(p)),
          },
        },
      },
    } as unknown as H3Event;

    const handler = defineApiHandler(async (_event, { userId, db }) => {
      expect(userId).toBe("auth0|test-user");
      expect(db.client).toBeDefined();
      return { ok: true };
    });

    const result = await handler(mockEvent);
    expect(result).toEqual({ ok: true });
    expect(waitUntilPromises).toHaveLength(0);
  });

  it("defineApiHandler rejects unauthenticated requests with 401 by default", async () => {
    vi.spyOn(authModule, "resolveAuth").mockResolvedValueOnce({ userId: null });

    const mockEvent = { context: {} } as unknown as H3Event;
    const inner = vi.fn();
    const handler = defineApiHandler(inner);

    await expect(handler(mockEvent)).rejects.toMatchObject({
      statusCode: 401,
    });
    expect(inner).not.toHaveBeenCalled();
  });

  it("defineApiHandler allows unauthenticated requests when allowAnonymous is true", async () => {
    vi.spyOn(authModule, "resolveAuth").mockResolvedValueOnce({ userId: null });

    const mockEvent = { context: {} } as unknown as H3Event;
    const handler = defineApiHandler(
      async (_event, { userId, db }) => {
        expect(userId).toBeNull();
        expect(db.client).toBeDefined();
        return "anon-ok";
      },
      { allowAnonymous: true }
    );

    await expect(handler(mockEvent)).resolves.toBe("anon-ok");
  });

  it("defineApiHandler disposes lazy db even when the handler throws after opening a connection", async () => {
    const waitUntilPromises: Promise<unknown>[] = [];
    const mockWaitUntil = vi.fn((p: Promise<unknown>) => {
      waitUntilPromises.push(p);
    });
    const mockEvent = {
      context: {
        cloudflare: {
          context: { waitUntil: mockWaitUntil },
        },
      },
    } as unknown as H3Event;

    const connectSpy = vi.spyOn(Client.prototype, "connect").mockResolvedValue(undefined);
    const querySpy = vi
      .spyOn(Client.prototype, "query")
      .mockResolvedValue({ rows: [] } as never);
    const endSpy = vi.spyOn(Client.prototype, "end").mockResolvedValue(undefined);

    try {
      const handler = defineApiHandler(async (_event, { db }) => {
        const conn = await db.client.runtime().connection();
        await conn.release?.();
        throw new Error("Handler exploded");
      });

      await expect(handler(mockEvent)).rejects.toThrow("Handler exploded");
      expect(connectSpy).toHaveBeenCalledTimes(1);
      expect(querySpy).toHaveBeenCalledTimes(1);
      expect(mockWaitUntil).toHaveBeenCalledTimes(1);
      await Promise.all(waitUntilPromises);
      expect(endSpy).toHaveBeenCalledTimes(1);
    } finally {
      connectSpy.mockRestore();
      querySpy.mockRestore();
      endSpy.mockRestore();
    }
  });

  it("defineHouseholdApiHandler rejects missing or invalid householdId with 400", async () => {
    const mockEvent = { context: { params: { householdId: "not-a-uuid" } } } as unknown as H3Event;
    const inner = vi.fn();
    const handler = defineHouseholdApiHandler(inner);

    await expect(handler(mockEvent)).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(inner).not.toHaveBeenCalled();
  });

  it("defineHouseholdApiHandler returns 404 when household does not exist", async () => {
    const householdId = "00000000-0000-4000-8000-000000000999";
    const dispose = vi.fn();
    vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: {
        client: {
          orm: {
            public: {
              Household: {
                where: vi.fn().mockReturnValue({
                  first: vi.fn().mockResolvedValue(null),
                }),
              },
            },
          },
        } as unknown as DbClient,
      },
      isConnected: () => false,
      dispose,
    });

    const mockEvent = { context: { params: { householdId } } } as unknown as H3Event;
    const inner = vi.fn();
    const handler = defineHouseholdApiHandler(inner);

    await expect(handler(mockEvent)).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(inner).not.toHaveBeenCalled();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("defineHouseholdApiHandler provides householdId and pantryRepository when household exists", async () => {
    const householdId = "00000000-0000-4000-8000-000000000001";
    const dispose = vi.fn();
    const createRequestDbSpy = vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: {
        client: {
          orm: {
            public: {
              Household: {
                where: vi.fn().mockReturnValue({
                  first: vi.fn().mockResolvedValue({ id: householdId, name: "My Household" }),
                }),
              },
            },
          },
        } as unknown as DbClient,
      },
      isConnected: () => false,
      dispose,
    });

    const mockEvent = { context: { params: { householdId } } } as unknown as H3Event;
    const handler = defineHouseholdApiHandler(async (_event, ctx) => {
      expect(ctx.userId).toBe("auth0|test-user");
      expect(ctx.householdId).toBe(householdId);
      expect(ctx.db.client).toBeDefined();
      expect(ctx.db.pantryRepository).toBeDefined();
      return { ok: true };
    });

    await expect(handler(mockEvent)).resolves.toEqual({ ok: true });
    expect(createRequestDbSpy).toHaveBeenCalledWith(mockEvent, {
      userId: "auth0|test-user",
    });
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("useSubscription upserts and returns the caller subscription in defineApiHandler", async () => {
    const dispose = vi.fn();
    const subRow: SubscriptionRecord = {
      userId: "auth0|test-user",
      plan: null,
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      currentPeriodEnd: null,
      createdAt: "2026-12-16T00:00:00.000Z",
      updatedAt: "2026-12-16T00:00:00.000Z",
    };
    const first = vi.fn().mockResolvedValue(null);
    const where = vi.fn().mockReturnValue({ first });
    const create = vi.fn().mockResolvedValue(subRow);

    vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: {
        client: {
          orm: {
            public: {
              Subscription: { where, create },
            },
          },
        } as unknown as DbClient,
      },
      isConnected: () => false,
      dispose,
    });

    const mockEvent = { context: {} } as unknown as H3Event;
    const handler = defineApiHandler(async (_event, ctx) => {
      const s1 = await ctx.useSubscription();
      const s2 = await ctx.useSubscription();
      expect(s1).toMatchObject(subRow);
      expect(s1.quota).toBeNull();
      expect(typeof s1.consumeQuota).toBe("function");
      expect(s2).toMatchObject(subRow);
      expect(s2.quota).toBeNull();
      return { ok: true };
    });

    await expect(handler(mockEvent)).resolves.toEqual({ ok: true });
    expect(where).toHaveBeenCalledTimes(1);
    expect(where).toHaveBeenCalledWith({ userId: "auth0|test-user" });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({ userId: "auth0|test-user" });
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("useSubscription throws an Error when called on an anonymous request", async () => {
    vi.spyOn(authModule, "resolveAuth").mockResolvedValueOnce({ userId: null });
    const dispose = vi.fn();
    vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: { client: {} as unknown as DbClient },
      isConnected: () => false,
      dispose,
    });

    const mockEvent = { context: {} } as unknown as H3Event;
    const handler = defineApiHandler(
      async (_event, ctx) => {
        await ctx.useSubscription();
      },
      { allowAnonymous: true }
    );

    await expect(handler(mockEvent)).rejects.toThrow("useSubscription requires an authenticated user");
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("useSubscription in defineHouseholdApiHandler resolves the household owner subscription", async () => {
    const householdId = "00000000-0000-4000-8000-000000000001";
    const ownerSub: SubscriptionRecord = {
      userId: "auth0|household-owner",
      plan: "subscriber",
      stripeCustomerId: "cus_123",
      stripeSubscriptionId: "sub_123",
      currentPeriodEnd: "2027-01-16T00:00:00.000Z",
      createdAt: "2026-12-16T00:00:00.000Z",
      updatedAt: "2026-12-16T00:00:00.000Z",
    };
    const dispose = vi.fn();
    const subFirst = vi.fn().mockResolvedValue(ownerSub);
    const subWhere = vi.fn().mockReturnValue({ first: subFirst });
    const subCreate = vi.fn();

    vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: {
        client: {
          orm: {
            public: {
              Household: {
                where: vi.fn().mockReturnValue({
                  first: vi.fn().mockResolvedValue({
                    id: householdId,
                    name: "Shared Household",
                    ownerId: "auth0|household-owner",
                  }),
                }),
              },
              Subscription: {
                where: subWhere,
                create: subCreate,
              },
            },
          },
        } as unknown as DbClient,
      },
      isConnected: () => false,
      dispose,
    });

    const mockEvent = { context: { params: { householdId } } } as unknown as H3Event;
    const handler = defineHouseholdApiHandler(async (_event, ctx) => {
      expect(ctx.userId).toBe("auth0|test-user");
      const sub = await ctx.useSubscription();
      expect(sub).toMatchObject(ownerSub);
      expect(sub.quota).toBeNull();
      return { plan: sub.plan };
    });

    await expect(handler(mockEvent)).resolves.toEqual({ plan: "subscriber" });
    expect(subWhere).toHaveBeenCalledWith({ userId: "auth0|household-owner" });
    expect(subCreate).not.toHaveBeenCalled();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("useSubscription with includeQuota: true computes quota for subscribed household owner and serializes strictly to percentUsed", async () => {
    const householdId = "00000000-0000-4000-8000-000000000001";
    const ownerSub: SubscriptionRecord = {
      userId: "auth0|household-owner",
      plan: "subscriber",
      stripeCustomerId: "cus_123",
      stripeSubscriptionId: "sub_123",
      currentPeriodEnd: "2027-01-16T00:00:00.000Z",
      createdAt: "2026-12-16T00:00:00.000Z",
      updatedAt: "2026-12-16T00:00:00.000Z",
    };
    const dispose = vi.fn();
    const rawSqlCalls: Array<{ sql: string; params: unknown[] }> = [];
    const query = vi.fn().mockResolvedValue([{ userUsed: 250, globalFreeUsed: 0 }]);

    vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: {
        client: {
          orm: {
            public: {
              Household: {
                where: vi.fn().mockReturnValue({
                  first: vi.fn().mockResolvedValue({
                    id: householdId,
                    name: "Shared Household",
                    ownerId: "auth0|household-owner",
                  }),
                }),
              },
              Subscription: {
                where: vi.fn().mockReturnValue({ first: vi.fn().mockResolvedValue(ownerSub) }),
              },
            },
          },
          raw: {
            sql: (strings: TemplateStringsArray, ...params: unknown[]) => {
              const plan = { sql: strings.join("?"), params };
              rawSqlCalls.push(plan);
              return {
                returnsRow: () => ({
                  build: () => plan,
                }),
              };
            },
          },
          runtime: () => ({ query }),
        } as unknown as DbClient,
      },
      isConnected: () => false,
      dispose,
    });

    const usageConfig = getUsageConfig();
    const subscriberTotal = usageConfig.planQuotas.subscriber!;
    const mockEvent = { context: { params: { householdId } } } as unknown as H3Event;
    const handler = defineHouseholdApiHandler(async (_event, ctx) => {
      const sub = await ctx.useSubscription({ includeQuota: true });
      expect(sub.quota).not.toBeNull();
      expect(sub.quota!.total).toBe(subscriberTotal);
      expect(sub.quota!.used).toBe(250);
      expect(sub.quota!.remaining()).toBe(subscriberTotal - 250);
      expect(sub.quota!.asPercentUsed()).toBe(250 / subscriberTotal);
      expect(sub.quota!.toJSON()).toEqual({ percentUsed: 250 / subscriberTotal });
      expect(JSON.parse(JSON.stringify(sub.quota))).toEqual({
        percentUsed: 250 / subscriberTotal,
      });
      return sub.quota;
    });

    await expect(handler(mockEvent)).resolves.toMatchObject({ total: subscriberTotal, used: 250 });
    expect(rawSqlCalls).toHaveLength(1);
    expect(rawSqlCalls[0]!.sql).toContain("public.get_feature_usage_totals");
    expect(rawSqlCalls[0]!.params).toEqual(["auth0|household-owner", householdId, "subscriber"]);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("useSubscription with includeQuota: true clamps unsubscribed total by remaining global free usage", async () => {
    const freeSub: SubscriptionRecord = {
      userId: "auth0|test-user",
      plan: null,
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      currentPeriodEnd: null,
      createdAt: "2026-12-16T00:00:00.000Z",
      updatedAt: "2026-12-16T00:00:00.000Z",
    };
    const usageConfig = getUsageConfig();
    const remainingGlobal = 8;
    const globalFreeUsed = usageConfig.globalFreeMaxQuota - remainingGlobal;
    const expectedTotal = Math.min(usageConfig.freeTierMaxQuota, 10 + remainingGlobal);
    const dispose = vi.fn();
    const query = vi.fn().mockResolvedValue([{ userUsed: 10, globalFreeUsed }]);

    vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: {
        client: {
          orm: {
            public: {
              Subscription: {
                where: vi.fn().mockReturnValue({ first: vi.fn().mockResolvedValue(freeSub) }),
              },
            },
          },
          raw: {
            sql: () => ({
              returnsRow: () => ({
                build: () => ({}),
              }),
            }),
          },
          runtime: () => ({ query }),
        } as unknown as DbClient,
      },
      isConnected: () => false,
      dispose,
    });

    const mockEvent = { context: {} } as unknown as H3Event;
    const handler = defineApiHandler(async (_event, ctx) => {
      const sub = await ctx.useSubscription({ includeQuota: true });
      // total = min(freeTierMaxQuota, userUsed + remainingGlobal)
      expect(sub.quota!.total).toBe(expectedTotal);
      expect(sub.quota!.used).toBe(10);
      expect(sub.quota!.remaining()).toBe(expectedTotal - 10);
      expect(sub.quota!.asPercentUsed()).toBeCloseTo(10 / expectedTotal);
      return { ok: true };
    });

    await expect(handler(mockEvent)).resolves.toEqual({ ok: true });
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("consumeQuota atomically records usage and returns an idempotent undo helper", async () => {
    const freeSub: SubscriptionRecord = {
      userId: "auth0|test-user",
      plan: null,
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      currentPeriodEnd: null,
      createdAt: "2026-12-16T00:00:00.000Z",
      updatedAt: "2026-12-16T00:00:00.000Z",
    };
    const createdUsageId = "11111111-1111-4111-8111-111111111111";
    const dispose = vi.fn();
    const rawSqlCalls: Array<{ sql: string; params: unknown[] }> = [];
    const query = vi
      .fn()
      .mockResolvedValueOnce([{ success: true, usageId: createdUsageId }])
      .mockResolvedValueOnce([{ undone: true }])
      .mockResolvedValueOnce([{ success: false, usageId: null }]);

    vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: {
        client: {
          orm: {
            public: {
              Subscription: {
                where: vi.fn().mockReturnValue({ first: vi.fn().mockResolvedValue(freeSub) }),
              },
            },
          },
          raw: {
            sql: (strings: TemplateStringsArray, ...params: unknown[]) => {
              const plan = { sql: strings.join("?"), params };
              rawSqlCalls.push(plan);
              return {
                returnsRow: () => ({
                  build: () => plan,
                }),
              };
            },
          },
          runtime: () => ({ query }),
        } as unknown as DbClient,
      },
      isConnected: () => false,
      dispose,
    });

    const mockEvent = { context: {} } as unknown as H3Event;
    const handler = defineApiHandler(async (_event, ctx) => {
      const sub = await ctx.useSubscription();
      const firstResult = await sub.consumeQuota("image_recognition");
      expect(firstResult.success).toBe(true);
      expect(firstResult.usageId).toBe(createdUsageId);

      // Calling undo twice only executes undo_feature_quota once
      await firstResult.undo();
      await firstResult.undo();

      const secondResult = await sub.consumeQuota("auto_completion");
      expect(secondResult.success).toBe(false);
      expect(secondResult.usageId).toBeUndefined();
      // Undo on failed consumption is a safe no-op
      await secondResult.undo();

      return { ok: true };
    });

    const usageConfig = getUsageConfig();
    await expect(handler(mockEvent)).resolves.toEqual({ ok: true });
    expect(rawSqlCalls).toHaveLength(3);
    expect(rawSqlCalls[0]!.sql).toContain("public.consume_feature_quota");
    expect(rawSqlCalls[0]!.params).toEqual([
      "auth0|test-user",
      "",
      "image_recognition",
      usageConfig.features.image_recognition.weight,
      usageConfig.freeTierMaxQuota,
      usageConfig.globalFreeMaxQuota,
      JSON.stringify(usageConfig.planQuotas),
      1,
    ]);
    expect(rawSqlCalls[1]!.sql).toContain("public.undo_feature_quota");
    expect(rawSqlCalls[1]!.params).toEqual([createdUsageId]);
    expect(rawSqlCalls[2]!.sql).toContain("public.consume_feature_quota");
    expect(rawSqlCalls[2]!.params).toEqual([
      "auth0|test-user",
      "",
      "auto_completion",
      usageConfig.features.auto_completion.weight,
      usageConfig.freeTierMaxQuota,
      usageConfig.globalFreeMaxQuota,
      JSON.stringify(usageConfig.planQuotas),
      1,
    ]);
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});
