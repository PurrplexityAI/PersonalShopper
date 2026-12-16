import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { useRuntimeConfig } from "#imports";
import {
  getUsageConfig,
  getFeatureWeight,
  buildFeatureUsageEntry,
  createSubscriptionQuota,
} from "~~/server/utils/usage";

describe("usage runtime configuration", () => {
  let originalUsage: ReturnType<typeof useRuntimeConfig>["usage"] | undefined;

  beforeEach(() => {
    originalUsage = structuredClone(useRuntimeConfig().usage);
  });

  afterEach(() => {
    if (originalUsage) {
      const runtimeConfig = useRuntimeConfig();
      runtimeConfig.usage = structuredClone(originalUsage);
    }
  });

  it("exposes default quotas and featureWeights from nuxt runtimeConfig", () => {
    const config = getUsageConfig();
    expect(config.freeTierMaxQuota).toBe(50);
    expect(config.globalFreeMaxQuota).toBe(5000);
    expect(config.planQuotas).toEqual({
      subscriber: 1000,
    });
    expect(config.featureWeights).toEqual({
      image_recognition: 5,
      auto_completion: 1,
    });
    expect(getFeatureWeight("image_recognition")).toBe(5);
    expect(getFeatureWeight("auto_completion")).toBe(1);
  });

  it("coerces string environment overrides from runtimeConfig", () => {
    const runtimeConfig = useRuntimeConfig();
    (runtimeConfig.usage as unknown as Record<string, unknown>) = {
      freeTierMaxQuota: "120",
      globalFreeMaxQuota: "10000",
      planQuotas: {
        subscriber: "2500",
      },
      featureWeights: {
        image_recognition: "10",
        auto_completion: "2",
      },
    };

    const config = getUsageConfig();
    expect(config.freeTierMaxQuota).toBe(120);
    expect(config.globalFreeMaxQuota).toBe(10000);
    expect(config.planQuotas.subscriber).toBe(2500);
    expect(config.featureWeights.image_recognition).toBe(10);
    expect(config.featureWeights.auto_completion).toBe(2);
  });

  it("builds an in-memory FeatureUsageEntry with configured weight", () => {
    const entry = buildFeatureUsageEntry({
      billingUserId: "auth0|owner",
      consumingUserId: "auth0|guest",
      householdId: "00000000-0000-4000-8000-000000000001",
      plan: "subscriber",
      feature: "image_recognition",
    });

    expect(entry).toMatchObject({
      billingUserId: "auth0|owner",
      consumingUserId: "auth0|guest",
      householdId: "00000000-0000-4000-8000-000000000001",
      plan: "subscriber",
      feature: "image_recognition",
      cost: 5,
    });
    expect(entry.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
  });

  describe("createSubscriptionQuota", () => {
    it("uses planQuotas for subscribed users", () => {
      const config = getUsageConfig();
      const quota = createSubscriptionQuota({
        plan: "subscriber",
        userUsed: 200,
        globalFreeUsed: 4999,
        config,
      });

      expect(quota.total).toBe(1000);
      expect(quota.used).toBe(200);
      expect(quota.remaining()).toBe(800);
      expect(quota.asPercentUsed()).toBe(0.2);
      expect(quota.toJSON()).toEqual({ percentUsed: 0.2 });
    });

    it("clamps over-quota usage safely to remaining = 0 and percentUsed = 1", () => {
      const config = getUsageConfig();
      const quota = createSubscriptionQuota({
        plan: null,
        userUsed: 75,
        globalFreeUsed: 100,
        config,
      });

      expect(quota.total).toBe(50);
      expect(quota.used).toBe(75);
      expect(quota.remaining()).toBe(0);
      expect(quota.asPercentUsed()).toBe(1);
      expect(quota.toJSON()).toEqual({ percentUsed: 1 });
    });

    it("handles total = 0 safely without NaN when global free quota is exhausted", () => {
      const config = getUsageConfig();
      const quota = createSubscriptionQuota({
        plan: null,
        userUsed: 0,
        globalFreeUsed: 5000,
        config,
      });

      expect(quota.total).toBe(0);
      expect(quota.used).toBe(0);
      expect(quota.remaining()).toBe(0);
      expect(quota.asPercentUsed()).toBe(1);
      expect(quota.toJSON()).toEqual({ percentUsed: 1 });
    });
  });
});
