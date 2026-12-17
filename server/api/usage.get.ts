import { defineApiHandler } from "../utils/apiHandler";
import type { UsageSummaryDto } from "~~/shared/types";

export default defineApiHandler(async (_event, { useSubscription }) => {
  const subscription = await useSubscription({ includeQuota: true });

  const data: UsageSummaryDto = {
    plan: subscription.plan,
    quota: subscription.quota ? subscription.quota.toJSON() : { percentUsed: 0 },
  };

  return {
    success: true,
    data,
  };
});
