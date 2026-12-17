import { describe, it, expect, vi, beforeEach } from "vitest";
import type { H3Event } from "h3";
import { mountSuspended, registerEndpoint } from "@nuxt/test-utils/runtime";
import * as dbModule from "~~/server/utils/db";
import * as authModule from "~~/server/utils/auth";
import type { DbClient } from "~~/server/utils/prismaClient";
import usageGetHandler from "~~/server/api/usage.get";
import { getUsageConfig } from "~~/server/utils/usage";
import UsagePage from "~~/app/pages/settings/usage.vue";
import type { SubscriptionRecord, UsageSummaryDto } from "~~/shared/types";

vi.mock("~~/server/utils/auth", { spy: true });
vi.mock("~~/server/utils/db", { spy: true });

describe("GET /api/usage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(authModule, "resolveAuth").mockResolvedValue({ userId: "auth0|test-user" });
  });

  it("returns plan and serialized quota percentUsed without leaking raw totals", async () => {
    const subRecord: SubscriptionRecord = {
      userId: "auth0|test-user",
      plan: null,
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      currentPeriodEnd: null,
      createdAt: "2026-12-16T00:00:00.000Z",
      updatedAt: "2026-12-16T00:00:00.000Z",
    };
    const dispose = vi.fn();
    const query = vi.fn().mockResolvedValue([{ userUsed: 15, globalFreeUsed: 100 }]);

    vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: {
        client: {
          orm: {
            public: {
              Subscription: {
                where: vi.fn().mockReturnValue({ first: vi.fn().mockResolvedValue(subRecord) }),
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

    const expectedPercentUsed = 15 / getUsageConfig().freeTierMaxQuota;
    const res = await usageGetHandler({ context: {} } as unknown as H3Event);
    expect(res).toEqual({
      success: true,
      data: {
        plan: null,
        quota: {
          percentUsed: expectedPercentUsed,
        },
      },
    });
    expect(Object.keys(res.data.quota)).toEqual(["percentUsed"]);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("rejects unauthenticated requests with 401", async () => {
    vi.spyOn(authModule, "resolveAuth").mockResolvedValueOnce({ userId: null });

    await expect(
      usageGetHandler({ context: {} } as unknown as H3Event)
    ).rejects.toMatchObject({
      statusCode: 401,
    });
  });
});

describe("Usage Settings Page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders explainer, Current usage card, 2xl neutral progress bar, and reset label", async () => {
    registerEndpoint("/api/usage", () => ({
      success: true,
      data: {
        plan: null,
        quota: {
          percentUsed: 0.42,
        },
      } satisfies UsageSummaryDto,
    }));

    const wrapper = await mountSuspended(UsagePage);

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain("Current usage");
    });

    expect(wrapper.text()).toContain("Usage");
    expect(wrapper.text()).toContain(
      "Your plan's limits determine how much you can use AI features in Personal Shopper over time."
    );
    expect(wrapper.text()).toMatch(/42% used\. Resets 1st [A-Z][a-z]+\./);

    const progress = wrapper.find("[role='progressbar']");
    expect(progress.exists()).toBe(true);
    expect(progress.attributes("aria-valuenow")).toBe("42");
    expect(progress.classes()).toContain("h-5");
    const indicator = progress.find("[data-slot='indicator']");
    expect(indicator.exists()).toBe(true);
    expect(indicator.classes()).toContain("bg-inverted");
  });

  it("shows error state on failure and retries loading", async () => {
    let shouldFail = true;
    registerEndpoint("/api/usage", () => {
      if (shouldFail) {
        return { success: false, data: null };
      }
      return {
        success: true,
        data: {
          plan: "subscriber",
          quota: {
            percentUsed: 0.1,
          },
        } satisfies UsageSummaryDto,
      };
    });

    const wrapper = await mountSuspended(UsagePage);

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain("Unable to load usage");
    });

    shouldFail = false;
    const retryBtn = wrapper.findAll("button").find((b) => b.text().includes("Retry"));
    expect(retryBtn).toBeDefined();
    await retryBtn!.trigger("click");

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain("Current usage");
    });
    expect(wrapper.text()).toMatch(/10% used\. Resets 1st [A-Z][a-z]+\./);
  });
});
