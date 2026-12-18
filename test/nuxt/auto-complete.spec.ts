import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mountSuspended } from "@nuxt/test-utils/runtime";
import { nextTick } from "vue";
import { useRuntimeConfig } from "#imports";
import {
  buildAutoCompleteSystemPrompt,
  parseAutoCompleteResponse,
  meteredAutoCompletePantryItem,
  meteredAutoCompletePantryItems,
} from "~~/server/utils/autoComplete";
import {
  isAiServiceUnavailableError,
  logAiUsage,
  withAiRetry,
} from "~~/server/utils/ai";
import UsageLimitAlert from "~~/app/components/UsageLimitAlert.vue";
import ItemModal from "~~/app/components/ItemModal.vue";
import type { SubscriptionWithQuota } from "~~/shared/types";
import { usePantryStore } from "~~/app/stores/pantry";

function createMockSubscription(
  consumeQuota: SubscriptionWithQuota["consumeQuota"]
): SubscriptionWithQuota {
  return {
    userId: "auth0|user",
    plan: null,
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    currentPeriodEnd: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    quota: null,
    consumeQuota,
  };
}

describe("auto-completion server helpers", () => {
  it("builds a system prompt containing selectable aisles and standard cadences", async () => {
    const prompt = await buildAutoCompleteSystemPrompt();
    expect(prompt).toContain("Milk, Butter & Eggs");
    expect(prompt).toContain("Weekly (7d)");
    expect(prompt).toContain("never invent a custom number");
  });

  it("parses valid batch aisles and standard cadences aligned to requested names", () => {
    const parsed = parseAutoCompleteResponse(
      JSON.stringify({
        items: [
          { name: "whole milk", aisle: "Milk, Butter & Eggs", frequencyDays: 7 },
          { name: "Porridge Oats", aisle: "Cereals & Cereal Bars", frequencyDays: 14 },
        ],
      }),
      ["Whole Milk", "Porridge Oats", "Missing From Response"]
    );
    expect(parsed).toEqual([
      { name: "Whole Milk", aisle: "Milk, Butter & Eggs", frequencyDays: 7 },
      { name: "Porridge Oats", aisle: "Cereals & Cereal Bars", frequencyDays: 14 },
      { name: "Missing From Response", aisle: null, frequencyDays: null },
    ]);
  });

  it("returns nulls when aisle is empty or not in selectable aisles", () => {
    expect(
      parseAutoCompleteResponse(
        JSON.stringify({ items: [{ name: "Mystery", aisle: null, frequencyDays: 7 }] })
      )
    ).toEqual([{ name: "Mystery", aisle: null, frequencyDays: null }]);

    expect(
      parseAutoCompleteResponse(
        JSON.stringify({ items: [{ name: "Mystery", aisle: "Not A Real Aisle", frequencyDays: 7 }] })
      )
    ).toEqual([{ name: "Mystery", aisle: null, frequencyDays: null }]);
  });

  it("rejects non-standard custom cadences", () => {
    expect(
      parseAutoCompleteResponse(
        JSON.stringify({ items: [{ name: "Milk", aisle: "Milk, Butter & Eggs", frequencyDays: 11 }] })
      )
    ).toEqual([{ name: "Milk", aisle: "Milk, Butter & Eggs", frequencyDays: null }]);
  });

  describe("meteredAutoCompletePantryItem", () => {
    let originalAi: ReturnType<typeof useRuntimeConfig>["ai"] | undefined;

    beforeEach(() => {
      originalAi = structuredClone(useRuntimeConfig().ai);
    });

    afterEach(() => {
      if (originalAi) {
        useRuntimeConfig().ai = structuredClone(originalAi);
      }
      vi.restoreAllMocks();
    });

    it("throws 429 when quota is exhausted", async () => {
      const undo = vi.fn(async () => {});
      const useSubscription = vi.fn(async () =>
        createMockSubscription(vi.fn(async () => ({ success: false, undo })))
      );

      await expect(
        meteredAutoCompletePantryItem({
          itemName: "Whole Milk",
          useSubscription,
        })
      ).rejects.toMatchObject({ statusCode: 429 });

      expect(undo).not.toHaveBeenCalled();
    });

    it("rolls back quota via undo() when AI configuration is missing or fails", async () => {
      useRuntimeConfig().ai.apiKey = "";
      const undo = vi.fn(async () => {});
      const useSubscription = vi.fn(async () =>
        createMockSubscription(
          vi.fn(async () => ({ success: true, usageId: "usage-1", undo }))
        )
      );

      await expect(
        meteredAutoCompletePantryItem({
          itemName: "Whole Milk",
          useSubscription,
        })
      ).rejects.toMatchObject({ statusCode: 500 });

      expect(undo).toHaveBeenCalledTimes(1);
    });

    it("consumes quota with quantity equal to deduplicated item count in batch mode", async () => {
      useRuntimeConfig().ai.apiKey = "";
      const undo = vi.fn(async () => {});
      const consumeQuota = vi.fn(async () => ({ success: true, usageId: "usage-batch", undo }));
      const useSubscription = vi.fn(async () => createMockSubscription(consumeQuota));

      await expect(
        meteredAutoCompletePantryItems({
          itemNames: ["Whole Milk", "whole milk", "Porridge Oats", "Bananas"],
          useSubscription,
        })
      ).rejects.toMatchObject({ statusCode: 500 });

      expect(consumeQuota).toHaveBeenCalledWith("auto_completion", 3);
      expect(undo).toHaveBeenCalledTimes(1);
    });
  });

  describe("logAiUsage", () => {
    let originalAi: ReturnType<typeof useRuntimeConfig>["ai"] | undefined;

    beforeEach(() => {
      originalAi = structuredClone(useRuntimeConfig().ai);
    });

    afterEach(() => {
      if (originalAi) {
        useRuntimeConfig().ai = structuredClone(originalAi);
      }
      vi.restoreAllMocks();
    });

    it("does not log when ai.logUsage is false", () => {
      useRuntimeConfig().ai.logUsage = false;
      const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

      logAiUsage({
        feature: "auto_completion",
        model: "gemini-2.5-flash-lite",
        usage: { prompt_tokens: 100, completion_tokens: 12, total_tokens: 112 },
      });

      expect(infoSpy).not.toHaveBeenCalled();
    });

    it("logs usage metadata when ai.logUsage is enabled", () => {
      useRuntimeConfig().ai.logUsage = true;
      const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

      logAiUsage({
        feature: "auto_completion",
        model: "gemini-2.5-flash-lite",
        usage: { prompt_tokens: 100, completion_tokens: 12, total_tokens: 112 },
      });

      expect(infoSpy).toHaveBeenCalledWith(
        "[AI Usage]",
        JSON.stringify({
          feature: "auto_completion",
          model: "gemini-2.5-flash-lite",
          usage: { prompt_tokens: 100, completion_tokens: 12, total_tokens: 112 },
        })
      );
    });
  });

  describe("withAiRetry", () => {
    it("identifies upstream 503 errors accurately", () => {
      expect(isAiServiceUnavailableError({ status: 503 })).toBe(true);
      expect(isAiServiceUnavailableError({ statusCode: 503 })).toBe(true);
      expect(
        isAiServiceUnavailableError({
          message: "503 [{\"error\":{\"code\":503,\"status\":\"UNAVAILABLE\"}}]",
        })
      ).toBe(true);
      expect(
        isAiServiceUnavailableError({
          error: [{ error: { code: 503, status: "UNAVAILABLE" } }],
        })
      ).toBe(true);

      expect(isAiServiceUnavailableError({ status: 500 })).toBe(false);
      expect(isAiServiceUnavailableError({ status: 429 })).toBe(false);
      expect(isAiServiceUnavailableError(new Error("Network error"))).toBe(false);
    });

    it("retries 503 up to 3 attempts with >=1s backoff plus jitter and succeeds", async () => {
      const delays: number[] = [];
      const sleep = vi.fn(async (ms: number) => {
        delays.push(ms);
      });
      const op = vi
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce({ status: 503 })
        .mockRejectedValueOnce({ statusCode: 503 })
        .mockResolvedValueOnce("ok");

      const result = await withAiRetry(op, {
        sleep,
        random: () => 0.5,
      });

      expect(result).toBe("ok");
      expect(op).toHaveBeenCalledTimes(3);
      expect(delays).toEqual([1250, 2250]);
    });

    it("throws after 3 failed 503 attempts and does not retry non-503 errors", async () => {
      const sleep = vi.fn(async () => {});
      const err503 = { status: 503, message: "503 UNAVAILABLE" };
      const failingOp = vi.fn<() => Promise<string>>().mockRejectedValue(err503);

      await expect(withAiRetry(failingOp, { sleep })).rejects.toEqual(err503);
      expect(failingOp).toHaveBeenCalledTimes(3);
      expect(sleep).toHaveBeenCalledTimes(2);

      sleep.mockClear();
      const err400 = { status: 400, message: "Bad request" };
      const badReqOp = vi.fn<() => Promise<string>>().mockRejectedValue(err400);

      await expect(withAiRetry(badReqOp, { sleep })).rejects.toEqual(err400);
      expect(badReqOp).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
    });
  });
});

describe("UsageLimitAlert component", () => {
  it("renders usage limit message and 1st of next month reset date", async () => {
    const wrapper = await mountSuspended(UsageLimitAlert);
    expect(wrapper.text()).toContain("You've hit your usage limit.");
    expect(wrapper.text()).toMatch(/Your limit resets 1st [A-Z][a-z]+/);
  });
});

describe("ItemModal auto-complete UI", () => {
  it("disables sparkle button when item name is empty and enables when filled", async () => {
    const store = usePantryStore();
    store.householdId = "00000000-0000-4000-8000-000000000001";

    const wrapper = await mountSuspended(ItemModal, {
      props: {
        open: true,
        item: null,
        defaultName: "",
      },
      global: {
        stubs: {
          UDrawer: {
            template: "<div><slot name='body' /><slot name='footer' /></div>",
          },
        },
      },
    });
    await nextTick();

    const sparkleBtn = wrapper.find(
      "button[aria-label='Auto-complete category and expected purchase frequency']"
    );
    expect(sparkleBtn.exists()).toBe(true);
    expect((sparkleBtn.element as HTMLButtonElement).disabled).toBe(true);

    const input = wrapper.find("input[placeholder*='Greek Yogurt']");
    await input.setValue("Whole Milk");
    await nextTick();
    expect((sparkleBtn.element as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows UsageLimitAlert when auto-complete hits 429 and manual alert on no_match", async () => {
    const store = usePantryStore();
    store.householdId = "00000000-0000-4000-8000-000000000001";

    const spy = vi.spyOn(store, "autoCompletePantryItem").mockResolvedValueOnce({ status: "limit" });

    const wrapper = await mountSuspended(ItemModal, {
      props: {
        open: true,
        item: null,
        defaultName: "Whole Milk",
      },
      global: {
        stubs: {
          UDrawer: {
            template: "<div><slot name='body' /><slot name='footer' /></div>",
          },
        },
      },
    });
    await nextTick();

    const sparkleBtn = wrapper.find(
      "button[aria-label='Auto-complete category and expected purchase frequency']"
    );
    await sparkleBtn.trigger("click");
    await nextTick();

    expect(spy).toHaveBeenCalledWith("Whole Milk");
    expect(wrapper.text()).toContain("You've hit your usage limit.");

    spy.mockResolvedValueOnce({ status: "no_match" });
    await sparkleBtn.trigger("click");
    await nextTick();

    expect(wrapper.text()).toContain("Sorry, we weren't sure where we might find that product.");
    expect(wrapper.text()).toContain("Please select manually.");
  });
});
