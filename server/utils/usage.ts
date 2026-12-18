import type { H3Event } from "h3";
import type {
  FeatureCode,
  FeatureUsageEntry,
  PlanType,
  SubscriptionQuota,
} from "~~/shared/types";

export interface FeatureConfig {
  weight: number;
  model: string;
}

export interface UsageConfig {
  freeTierMaxQuota: number;
  globalFreeMaxQuota: number;
  planQuotas: Readonly<Record<PlanType, number>>;
  features: Readonly<Record<FeatureCode, FeatureConfig>>;
}

/**
 * Resolves usage quota and feature configuration from Nuxt runtimeConfig,
 * allowing environment variable overrides (e.g. NUXT_USAGE_FREE_TIER_MAX_QUOTA).
 */
export function getUsageConfig(event?: H3Event): UsageConfig {
  const { usage } = useRuntimeConfig(event);
  return {
    freeTierMaxQuota: Number(usage.freeTierMaxQuota),
    globalFreeMaxQuota: Number(usage.globalFreeMaxQuota),
    planQuotas: {
      subscriber: Number(usage.planQuotas.subscriber),
    },
    features: {
      image_recognition: {
        weight: Number(usage.features.image_recognition.weight),
        model: String(usage.features.image_recognition.model ?? ""),
      },
      auto_completion: {
        weight: Number(usage.features.auto_completion.weight),
        model: String(usage.features.auto_completion.model ?? ""),
      },
    },
  };
}

/**
 * Returns the configured integer cost weight for a metered feature.
 */
export function getFeatureWeight(feature: FeatureCode, event?: H3Event): number {
  return getUsageConfig(event).features[feature].weight;
}

/**
 * Returns the configured AI model identifier for a metered feature.
 */
export function getFeatureModel(feature: FeatureCode, event?: H3Event): string {
  return getUsageConfig(event).features[feature].model;
}

export interface CreateSubscriptionQuotaInput {
  plan: PlanType | null;
  userUsed: number;
  globalFreeUsed: number;
  config: UsageConfig;
}

/**
 * Computes the quota telemetry view for a subscription record.
 * - Subscribed users get the configured plan quota total.
 * - Unsubscribed users get the smaller of the per-user free cap or
 *   (current user usage + remaining global free usage).
 * - Usage may exceed total; `remaining()` floors at 0 and `asPercentUsed()`
 *   clamps safely to [0, 1] (returning 1 when total <= 0).
 * - `toJSON()` exposes strictly `{ percentUsed }`.
 */
export function createSubscriptionQuota(
  input: CreateSubscriptionQuotaInput
): SubscriptionQuota {
  const used = Math.max(0, input.userUsed);
  let total: number;

  if (input.plan !== null) {
    total = Math.max(0, input.config.planQuotas[input.plan] ?? 0);
  } else {
    const remainingGlobal = Math.max(
      input.config.globalFreeMaxQuota - Math.max(0, input.globalFreeUsed),
      0
    );
    total = Math.max(0, Math.min(input.config.freeTierMaxQuota, used + remainingGlobal));
  }

  const remaining = () => Math.max(total - used, 0);
  const asPercentUsed = () => {
    if (total <= 0) {
      return 1;
    }
    return Math.min(1, Math.max(0, used / total));
  };

  return {
    total,
    used,
    remaining,
    asPercentUsed,
    toJSON: () => ({ percentUsed: asPercentUsed() }),
  };
}

export interface BuildFeatureUsageInput {
  billingUserId: string;
  consumingUserId: string;
  householdId?: string | null;
  plan: PlanType | null;
  feature: FeatureCode;
  quantity?: number;
}

/**
 * Computes integer cost and integer quantity for a metered feature invocation.
 * Fractional quantities multiply the base feature weight before rounding to an integer.
 */
export function calculateFeatureCost(
  weight: number,
  quantity: number = 1
): { cost: number; quantity: number } {
  const safeQuantity = Number.isFinite(quantity) ? quantity : 1;
  return {
    cost: Math.max(1, Math.round(weight * safeQuantity)),
    quantity: Math.max(1, Math.round(safeQuantity)),
  };
}

/**
 * Pure in-memory helper to construct a FeatureUsage row payload
 * suitable for persisting inside an atomic transaction.
 */
export function buildFeatureUsageEntry(
  input: BuildFeatureUsageInput,
  event?: H3Event
): FeatureUsageEntry {
  const { cost, quantity } = calculateFeatureCost(
    getFeatureWeight(input.feature, event),
    input.quantity ?? 1
  );
  return {
    id: crypto.randomUUID(),
    billingUserId: input.billingUserId,
    consumingUserId: input.consumingUserId,
    householdId: input.householdId ?? null,
    plan: input.plan,
    feature: input.feature,
    cost,
    quantity,
  };
}
