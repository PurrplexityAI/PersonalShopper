import type { H3Event } from "h3";
import type { FeatureCode, FeatureUsageEntry, PlanType } from "~~/shared/types";

export interface UsageConfig {
  freeTierMaxQuota: number;
  featureWeights: Readonly<Record<FeatureCode, number>>;
}

/**
 * Resolves usage quota and feature weight configuration from Nuxt runtimeConfig,
 * allowing environment variable overrides (e.g. NUXT_USAGE_FREE_TIER_MAX_QUOTA).
 */
export function getUsageConfig(event?: H3Event): UsageConfig {
  const { usage } = useRuntimeConfig(event);
  return {
    freeTierMaxQuota: Number(usage.freeTierMaxQuota),
    featureWeights: {
      image_recognition: Number(usage.featureWeights.image_recognition),
      auto_completion: Number(usage.featureWeights.auto_completion),
    },
  };
}

/**
 * Returns the configured integer cost weight for a metered feature.
 */
export function getFeatureWeight(feature: FeatureCode, event?: H3Event): number {
  return getUsageConfig(event).featureWeights[feature];
}

export interface BuildFeatureUsageInput {
  billingUserId: string;
  consumingUserId: string;
  householdId?: string | null;
  plan: PlanType | null;
  feature: FeatureCode;
}

/**
 * Pure in-memory helper to construct a FeatureUsage row payload
 * suitable for persisting inside an atomic transaction.
 */
export function buildFeatureUsageEntry(
  input: BuildFeatureUsageInput,
  event?: H3Event
): FeatureUsageEntry {
  return {
    id: crypto.randomUUID(),
    billingUserId: input.billingUserId,
    consumingUserId: input.consumingUserId,
    householdId: input.householdId ?? null,
    plan: input.plan,
    feature: input.feature,
    cost: getFeatureWeight(input.feature, event),
  };
}
