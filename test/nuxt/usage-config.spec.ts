import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { useRuntimeConfig } from "#imports";
import { getUsageConfig, getFeatureWeight, buildFeatureUsageEntry } from "~~/server/utils/usage";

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

  it("exposes default freeTierMaxQuota and featureWeights from nuxt runtimeConfig", () => {
    const config = getUsageConfig();
    expect(config.freeTierMaxQuota).toBe(50);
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
      featureWeights: {
        image_recognition: "10",
        auto_completion: "2",
      },
    };

    const config = getUsageConfig();
    expect(config.freeTierMaxQuota).toBe(120);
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
});
