export interface PantryItem {
  id: string;
  householdId?: string;
  name: string; // Must be unique within household (case-insensitive)
  aisle: string | null;
  inStock: boolean;
  quantity: number;
  unit: string;
  frequencyDays: number; // Purchase cadence in days (e.g., 7 = weekly)
  frequencyLabel: string; // E.g., "Weekly (7d)", "Every 2 weeks", "Monthly"
  autoFrequency: boolean; // Controls automated frequency tracking for this item
  lastSuggestedAt: string | null; // Exact timestamp when this item was last displayed in suggestions drawer
  lastPurchasedAt: string | null; // ISO string of when it was last bought
  lastPurchasedAtPrevious: string | null; // Immediate preceding timestamp for single-step rollbacks
  nextDueDate: string | null; // ISO string: lastPurchasedAt + frequencyDays
  inShoppingList: boolean; // True if item is currently on the shopping list
  shoppingListQuantity: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  updatedBy?: string;
}

export type UrgencyLevel = "critical" | "high" | "medium" | "low";

export interface ShoppingSuggestion {
  item: PantryItem;
  reason: string;
  urgency: UrgencyLevel;
  daysRemaining: number; // Negative if overdue, 0 if due today, positive if due soon
}

export type ActiveTab = "shopping" | "pantry";

export type StockFilter = "all" | "in-stock" | "out-of-stock" | "due";

export interface CreatePantryItemDto {
  name: string;
  aisle?: string | null;
  inStock?: boolean;
  quantity?: number;
  unit?: string;
  frequencyDays?: number;
  autoFrequency?: boolean;
  lastSuggestedAt?: string | null;
  lastPurchasedAt?: string | null;
  lastPurchasedAtPrevious?: string | null;
  inShoppingList?: boolean;
  shoppingListQuantity?: number;
  notes?: string;
}

export type UpdatePantryItemDto = Partial<CreatePantryItemDto>;

export interface AddToShoppingListDto {
  quantity?: number;
  aisle?: string | null;
  frequencyDays?: number;
  unit?: string;
  autoAisle?: boolean;
  autoCadence?: boolean;
}

export interface AutoCompletePantryItemResult {
  name: string;
  aisle: string | null;
  frequencyDays: number | null;
}

export interface AutoCompletePantryItemsDto {
  items: string[];
}

export interface AutoCompletePantryItemsResult {
  items: AutoCompletePantryItemResult[];
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface HouseholdSummary {
  householdId: string;
  name: string;
  ownerId: string;
  isOwner: boolean;
  hasOtherMembers: boolean;
  mcpEnabled: boolean;
}

export interface HouseholdInviteDto {
  id: string;
  householdId: string;
  householdName: string;
  expiresAt: string;
}

export type InviteValidationDto =
  | {
      status: "valid";
      inviteId: string;
      householdId: string;
      householdName: string;
      needsConfirmation: boolean;
      hasOtherMembers: boolean;
    }
  | {
      status: "already_member";
      householdName: string;
    }
  | {
      status: "expired";
    }
  | {
      status: "not_found";
    };

export type OnboardingScope = "user" | "household";

export interface OnboardingCompletionDto {
  screenId: string;
  scope: OnboardingScope;
  completedAt: string;
}

export interface CompleteOnboardingRequestDto {
  screenId: string;
  scope: OnboardingScope;
}

export type PlanType = "subscriber";

export type FeatureCode = "image_recognition" | "auto_completion";

export interface SubscriptionRecord {
  userId: string;
  plan: PlanType | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  currentPeriodEnd: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FeatureUsageEntry {
  id: string;
  billingUserId: string;
  consumingUserId: string;
  householdId: string | null;
  plan: PlanType | null;
  feature: FeatureCode;
  cost: number;
  quantity: number;
}

export interface SubscriptionQuotaSerialized {
  percentUsed: number;
}

export interface UsageSummaryDto {
  plan: PlanType | null;
  quota: SubscriptionQuotaSerialized;
}

export interface SubscriptionQuota {
  readonly total: number;
  readonly used: number;
  remaining: () => number;
  asPercentUsed: () => number;
  toJSON: () => SubscriptionQuotaSerialized;
}

export interface ConsumeQuotaResult {
  success: boolean;
  usageId?: string;
  undo: () => Promise<void>;
}

export interface UseSubscriptionOptions {
  includeQuota?: boolean;
}

export interface SubscriptionWithQuota extends SubscriptionRecord {
  quota: SubscriptionQuota | null;
  consumeQuota: (feature: FeatureCode, quantity?: number) => Promise<ConsumeQuotaResult>;
}

export type AiScanActionGroup = "mark_in_stock" | "ignore";

export interface AiScanReconciledItem {
  scanId: string;
  name: string;
  isNew: boolean;
  matchedItemId: string | null;
  group: AiScanActionGroup;
  draft: CreatePantryItemDto;
  inStock: boolean;
  inShoppingList: boolean;
}

export interface AiScanResult {
  items: AiScanReconciledItem[];
}
