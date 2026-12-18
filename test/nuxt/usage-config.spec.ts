import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { useRuntimeConfig } from "#imports";
import {
  getUsageConfig,
  getFeatureWeight,
  getFeatureModel,
  calculateFeatureCost,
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

  it("exposes default quotas and features from nuxt runtimeConfig", () => {
    const runtimeUsage = useRuntimeConfig().usage;
    const config = getUsageConfig();
    expect(config.freeTierMaxQuota).toBe(Number(runtimeUsage.freeTierMaxQuota));
    expect(config.globalFreeMaxQuota).toBe(Number(runtimeUsage.globalFreeMaxQuota));
    expect(config.planQuotas).toEqual({
      subscriber: Number(runtimeUsage.planQuotas.subscriber),
    });
    const runtimeFeatures = runtimeUsage.features;
    expect(config.features).toEqual({
      image_recognition: {
        weight: Number(runtimeFeatures.image_recognition.weight),
        model: String(runtimeFeatures.image_recognition.model ?? ""),
      },
      auto_completion: {
        weight: Number(runtimeFeatures.auto_completion.weight),
        model: String(runtimeFeatures.auto_completion.model ?? ""),
      },
    });
    expect(getFeatureWeight("image_recognition")).toBe(
      Number(runtimeFeatures.image_recognition.weight)
    );
    expect(getFeatureWeight("auto_completion")).toBe(
      Number(runtimeFeatures.auto_completion.weight)
    );
    expect(getFeatureModel("auto_completion")).toBe(
      String(runtimeFeatures.auto_completion.model ?? "")
    );
  });

  it("coerces string environment overrides from runtimeConfig", () => {
    const runtimeConfig = useRuntimeConfig();
    (runtimeConfig.usage as unknown as Record<string, unknown>) = {
      freeTierMaxQuota: "120",
      globalFreeMaxQuota: "10000",
      planQuotas: {
        subscriber: "2500",
      },
      features: {
        image_recognition: { weight: "10", model: "gemini-2.5-flash" },
        auto_completion: { weight: "2", model: "gemini-2.5-flash-lite" },
      },
    };

    const config = getUsageConfig();
    expect(config.freeTierMaxQuota).toBe(120);
    expect(config.globalFreeMaxQuota).toBe(10000);
    expect(config.planQuotas.subscriber).toBe(2500);
    expect(config.features.image_recognition.weight).toBe(10);
    expect(config.features.auto_completion.weight).toBe(2);
    expect(config.features.image_recognition.model).toBe("gemini-2.5-flash");
  });

  it("builds an in-memory FeatureUsageEntry with configured weight", () => {
    const expectedWeight = getFeatureWeight("image_recognition");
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
      cost: expectedWeight,
      quantity: 1,
    });
    expect(entry.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
  });

  it("multiplies weight by fractional quantity and rounds cost and quantity to integers", () => {
    expect(calculateFeatureCost(1, 1 + (10 - 1) * 0.3)).toEqual({
      cost: 4,
      quantity: 4,
    });
    expect(calculateFeatureCost(2, 1.3)).toEqual({
      cost: 3,
      quantity: 1,
    });

    const entry = buildFeatureUsageEntry({
      billingUserId: "auth0|owner",
      consumingUserId: "auth0|guest",
      plan: null,
      feature: "auto_completion",
      quantity: 2.6,
    });
    expect(entry.cost).toBe(3);
    expect(entry.quantity).toBe(3);
  });

  describe("createSubscriptionQuota", () => {
    it("uses planQuotas for subscribed users", () => {
      const config = getUsageConfig();
      const subscriberTotal = config.planQuotas.subscriber!;
      const userUsed = Math.floor(subscriberTotal * 0.2);
      const quota = createSubscriptionQuota({
        plan: "subscriber",
        userUsed,
        globalFreeUsed: config.globalFreeMaxQuota - 1,
        config,
      });

      expect(quota.total).toBe(subscriberTotal);
      expect(quota.used).toBe(userUsed);
      expect(quota.remaining()).toBe(subscriberTotal - userUsed);
      expect(quota.asPercentUsed()).toBe(userUsed / subscriberTotal);
      expect(quota.toJSON()).toEqual({ percentUsed: userUsed / subscriberTotal });
    });

    it("clamps over-quota usage safely to remaining = 0 and percentUsed = 1", () => {
      const config = getUsageConfig();
      const freeTotal = config.freeTierMaxQuota;
      const overUsed = freeTotal + 25;
      const quota = createSubscriptionQuota({
        plan: null,
        userUsed: overUsed,
        globalFreeUsed: Math.min(100, config.globalFreeMaxQuota),
        config,
      });

      expect(quota.total).toBe(freeTotal);
      expect(quota.used).toBe(overUsed);
      expect(quota.remaining()).toBe(0);
      expect(quota.asPercentUsed()).toBe(1);
      expect(quota.toJSON()).toEqual({ percentUsed: 1 });
    });

    it("handles total = 0 safely without NaN when global free quota is exhausted", () => {
      const config = getUsageConfig();
      const quota = createSubscriptionQuota({
        plan: null,
        userUsed: 0,
        globalFreeUsed: config.globalFreeMaxQuota,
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
