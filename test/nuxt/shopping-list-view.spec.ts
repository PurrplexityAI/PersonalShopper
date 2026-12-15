import { describe, it, expect } from "vitest";
import { mountSuspended, registerEndpoint } from "@nuxt/test-utils/runtime";
import { nextTick } from "vue";
import ShoppingListView from "~~/app/components/ShoppingListView.vue";
import { usePantryStore } from "~~/app/stores/pantry";
import { ONBOARDING_LAST_CHECKED_KEY } from "~~/app/stores/onboarding";
import type { PantryItem } from "~~/shared/types";

describe("ShoppingListView component", () => {

  const item1: PantryItem = {
    id: "item-1",
    name: "Almond Butter",
    aisle: "Jams, Honey & Spreads",
    inStock: false,
    quantity: 1,
    unit: "jar",
    frequencyDays: 14,
    frequencyLabel: "Every 2 weeks",
    autoFrequency: true,
    lastSuggestedAt: null,
    lastPurchasedAt: "2026-09-01T12:00:00.000Z",
    lastPurchasedAtPrevious: null,
    nextDueDate: "2026-09-15T12:00:00.000Z",
    inShoppingList: true,
    shoppingListQuantity: 1,
    notes: "Crunchy only",
    createdAt: "2026-09-01T12:00:00.000Z",
    updatedAt: "2026-09-01T12:00:00.000Z",
  };

  it("renders 'Shopping list' as section header", async () => {
    const wrapper = await mountSuspended(ShoppingListView);
    expect(wrapper.text()).toContain("Shopping list");
    expect(wrapper.text()).not.toContain("Next Shop List");
  });

  it("renders shopping list items using ShoppingListItemCard", async () => {
    const wrapper = await mountSuspended(ShoppingListView);
    const store = usePantryStore();
    store.items = [item1];
    await nextTick();

    expect(wrapper.text()).toContain("Almond Butter");
    expect(wrapper.text()).toContain("Jams, Honey & Spreads");
    expect(wrapper.text()).toContain("• Crunchy only");
  });

  describe("Purchased this trip section", () => {
    it("does not render when sessionPurchased is empty", async () => {
      const wrapper = await mountSuspended(ShoppingListView);
      const store = usePantryStore();
      store.items = [item1];
      store.sessionPurchased = [];
      await nextTick();

      expect(wrapper.text()).not.toContain("Purchased this trip");
    });

    it("renders ghost button with count badge and items when sessionPurchased has items", async () => {
      const wrapper = await mountSuspended(ShoppingListView);
      const store = usePantryStore();
      store.items = [item1];
      store.sessionPurchased = [
        { id: "item-1", name: "Almond Butter", timestamp: "12:00" },
      ];
      await nextTick();

      expect(wrapper.text()).toContain("Purchased this trip");
      expect(wrapper.text()).toContain("Clear");

      // Verify count badge shows 1
      const purchasedSection = wrapper.find(".mt-6");
      expect(purchasedSection.exists()).toBe(true);
      expect(purchasedSection.text()).toContain("1");
    });
  });

  describe("Desktop flex footer layout & add item UI", () => {
    it("renders the desktop bottom add bar as an in-flow footer with bg-muted and bottom padding", async () => {
      const wrapper = await mountSuspended(ShoppingListView);
      const addRegion = wrapper.find(".hidden.sm\\:block.shrink-0");
      expect(addRegion.exists()).toBe(true);
      expect(addRegion.classes()).toContain("bg-muted");
      expect(addRegion.classes()).toContain("pt-4");
      expect(addRegion.classes()).toContain("pb-6");
    });

    it("configures UInputMenu with search type and autocomplete off to prevent browser autofill", async () => {
      const wrapper = await mountSuspended(ShoppingListView);
      const desktopInput = wrapper.find(".hidden.sm\\:block input");
      expect(desktopInput.exists()).toBe(true);
      expect(desktopInput.attributes("type")).toBe("search");
      expect(desktopInput.attributes("autocomplete")).toBe("off");
    });

    it("renders shopping list title and items in scrollable container with mobile bottom clearance", async () => {
      const wrapper = await mountSuspended(ShoppingListView);
      const scrollRegion = wrapper.find(".pb-36");
      expect(scrollRegion.exists()).toBe(true);
      expect(wrapper.text()).toContain("Shopping list");
    });
  });

  describe("Suggestions Drawer & Buttons", () => {
    it("renders lightbulb button in desktop title actions slot with tooltip 'Suggestions' and soft variant", async () => {
      const wrapper = await mountSuspended(ShoppingListView);
      const lightbulbBtn = wrapper.find("button[aria-label='Suggestions']");
      expect(lightbulbBtn.exists()).toBe(true);
      expect(lightbulbBtn.attributes("title")).toBe("Suggestions");

      const icon = lightbulbBtn.findComponent({ name: "UIcon" });
      expect(icon.exists()).toBe(true);
      expect(icon.props("name")).toBe("i-lucide-lightbulb");
    });

    it("renders mobile floating Suggestions button and FAB in a unified centered action bar", async () => {
      const wrapper = await mountSuspended(ShoppingListView);
      const mobileBtn = wrapper.findAll("button").find((b) => b.text().includes("Suggestions"));
      expect(mobileBtn).toBeDefined();
      expect(mobileBtn?.classes()).toContain("rounded-full");

      const fabBtn = wrapper.find("button[aria-label='Add Shopping Item']");
      expect(fabBtn.exists()).toBe(true);
      expect(fabBtn.classes()).toContain("rounded-full");
    });

    it("auto-opens desktop suggestions drawer on first session entry when suggestions exist and labels it 'Do you need?'", async () => {
      localStorage.setItem(ONBOARDING_LAST_CHECKED_KEY, String(Date.now()));
      const store = usePantryStore();
      const householdId = "00000000-0000-4000-8000-000000000001";
      store.setHouseholdId(householdId);
      registerEndpoint(`/api/household/${householdId}/shopping-list/suggestions/mark-suggested`, () => ({ success: true, count: 1 }));
      store.hasCheckedSuggestionsSession = false;
      store.items = [
        {
          id: "sug-item-auto",
          name: "Organic Milk",
          aisle: "Milk, Butter & Eggs",
          inStock: false,
          quantity: 1,
          unit: "bottle",
          frequencyDays: 7,
          frequencyLabel: "Weekly (7d)",
          autoFrequency: true,
          lastSuggestedAt: null,
          lastPurchasedAt: null,
          lastPurchasedAtPrevious: null,
          nextDueDate: null,
          inShoppingList: false,
          shoppingListQuantity: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ];

      const originalWidth = window.innerWidth;
      window.innerWidth = 1024;
      try {
        const wrapper = await mountSuspended(ShoppingListView);
        expect(store.hasCheckedSuggestionsSession).toBe(true);
        const drawers = wrapper.findAllComponents({ name: "UDrawer" });
        const sugDrawer = drawers.find((d) => d.props("title") === "Do you need?");
        expect(sugDrawer).toBeDefined();
        expect(sugDrawer?.props("title")).toBe("Do you need?");
      } finally {
        window.innerWidth = originalWidth;
      }
    });

    it("closes desktop suggestions drawer when pantry item editor modal is triggered", async () => {
      const store = usePantryStore();
      const originalWidth = window.innerWidth;
      window.innerWidth = 1024;
      try {
        const wrapper = await mountSuspended(ShoppingListView);
        const lightbulbBtn = wrapper.find("button[aria-label='Suggestions']");
        // Open drawer
        await lightbulbBtn.trigger("click");
        const drawersBefore = wrapper.findAllComponents({ name: "UDrawer" });
        const desktopDrawer = drawersBefore.find((d) => d.props("title") === "Do you need?");
        expect(desktopDrawer?.props("open")).toBe(true);

        // User opens item editor
        store.isItemModalOpen = true;
        await nextTick();

        // Suggestions drawer should be closed
        expect(desktopDrawer?.props("open")).toBe(false);
      } finally {
        window.innerWidth = originalWidth;
      }
    });

    it("triggers SFT anomaly modal when adding an existing pantry item manually via input bar", async () => {
      const store = usePantryStore();
      const testItem: PantryItem = {
        id: "pantry-item-sft",
        name: "Coffee Beans",
        aisle: "Tea, Coffee & Hot Drinks",
        inStock: true,
        quantity: 1,
        unit: "bag",
        frequencyDays: 30,
        frequencyLabel: "Monthly (30d)",
        autoFrequency: true,
        lastSuggestedAt: null,
        lastPurchasedAt: new Date().toISOString(),
        lastPurchasedAtPrevious: null,
        nextDueDate: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
        inShoppingList: false,
        shoppingListQuantity: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      store.items = [testItem];

      const wrapper = await mountSuspended(ShoppingListView);
      const desktopInput = wrapper.find(".hidden.sm\\:block input");
      await desktopInput.setValue("Coffee Beans");
      await desktopInput.trigger("keydown.enter");
      await nextTick();

      // Anomaly modal should now be open for Coffee Beans
      const anomalyModal = wrapper.findComponent({ name: "AnomalyModal" });
      expect(anomalyModal.exists()).toBe(true);
      expect(anomalyModal.props("open")).toBe(true);
      expect(anomalyModal.props("anomalyType")).toBe("low");
      expect(anomalyModal.props("item")?.name).toBe("Coffee Beans");
    });
  });
});

