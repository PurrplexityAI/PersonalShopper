import { describe, it, expect, vi } from "vitest";
import { nextTick } from "vue";
import { mountSuspended } from "@nuxt/test-utils/runtime";
import AisleSelect from "~~/app/components/AisleSelect.vue";
import PantrySortSelect from "~~/app/components/PantrySortSelect.vue";
import ItemModal from "~~/app/components/ItemModal.vue";

describe("AisleSelect component", () => {
  it("renders with default All aisles and grouped UK aisles", async () => {
    const wrapper = await mountSuspended(AisleSelect, {
      props: {
        aisles: ["Fruit & Vegetables", "Bread & Rolls"],
      },
    });

    expect(wrapper.exists()).toBe(true);
    const trigger = wrapper.find("button");
    expect(trigger.exists()).toBe(true);
    expect(wrapper.text()).toContain("All aisles");

    const selectMenu = wrapper.findComponent({ name: "USelectMenu" });
    expect(selectMenu.exists()).toBe(true);
    const groups = selectMenu.props("items") as Array<Array<{ type?: string; label?: string; value?: string | null }>>;
    expect(groups[0]).toEqual([{ label: "All aisles", value: null }]);
    expect(groups[1]).toEqual([
      { type: "label", label: "Fresh Food" },
      { label: "Fruit & Vegetables", value: "Fruit & Vegetables" },
    ]);
    expect(groups[2]).toEqual([
      { type: "label", label: "Bakery" },
      { label: "Bread & Rolls", value: "Bread & Rolls" },
    ]);
  });

  it("hides group headings without matching aisles when searching", async () => {
    const wrapper = await mountSuspended(AisleSelect, {
      props: {
        aisles: ["Fruit & Vegetables", "Bread & Rolls"],
      },
    });

    const trigger = wrapper.find("button");
    await trigger.trigger("click");
    await nextTick();

    const searchInput = document.body.querySelector<HTMLInputElement>("input");
    expect(searchInput).not.toBeNull();
    if (searchInput) {
      searchInput.value = "Bread";
      searchInput.dispatchEvent(new Event("input", { bubbles: true }));
      await nextTick();
    }

    const listboxText = document.body.querySelector("[role='listbox']")?.textContent || "";
    expect(listboxText).toContain("Bakery");
    expect(listboxText).toContain("Bread & Rolls");
    expect(listboxText).not.toContain("Fresh Food");
    expect(listboxText).not.toContain("Fruit & Vegetables");
    wrapper.unmount();
  });

  it("allows custom variant and icon", async () => {
    const wrapper = await mountSuspended(AisleSelect, {
      props: {
        variant: "outline",
        icon: "i-lucide-filter",
      },
    });

    const trigger = wrapper.find("button");
    expect(trigger.exists()).toBe(true);
  });
});

describe("ItemModal component", () => {
  it("defaults aisle to (Not selected), removes custom aisle option, and uses updated notes placeholder", async () => {
    const wrapper = await mountSuspended(ItemModal, {
      props: {
        open: true,
        item: null,
      },
    });
    await nextTick();

    const selectMenu = wrapper.findComponent({ name: "USelectMenu" });
    expect(selectMenu.exists()).toBe(true);
    expect(selectMenu.props("modelValue")).toBeNull();
    const groups = selectMenu.props("items") as Array<Array<{ type?: string; label?: string; value?: string | null }>>;
    expect(groups[0]).toEqual([{ label: "(Not selected)", value: null }]);
    const flatItems = groups.flat();
    expect(flatItems.some((i) => i.value === "__custom__")).toBe(false);
    expect(flatItems.some((i) => i.value === "General")).toBe(false);

    const drawer = wrapper.findComponent({ name: "UDrawer" });
    expect(drawer.exists()).toBe(true);
    expect(document.body.textContent).toContain("Aisle");
    expect(document.body.textContent).not.toContain("Enter new category name");

    const notesInput = document.body.querySelector("input[placeholder='e.g. Brand preference']");
    expect(notesInput).not.toBeNull();
    wrapper.unmount();
  });
});

describe("PantrySortSelect component", () => {
  it("renders with default Alphabetical (A-z)", async () => {
    const wrapper = await mountSuspended(PantrySortSelect, {
      props: {
        showNextDue: true,
      },
    });

    const trigger = wrapper.find("button");
    expect(trigger.exists()).toBe(true);
    expect(wrapper.text()).toContain("Alphabetical (A-z)");
  });

  it("renders when showNextDue is false", async () => {
    const wrapper = await mountSuspended(PantrySortSelect, {
      props: {
        showNextDue: false,
      },
    });

    const trigger = wrapper.find("button");
    expect(trigger.exists()).toBe(true);
    expect(wrapper.text()).toContain("Alphabetical (A-z)");
  });

  it("supports PascalCase ShowNextDue prop", async () => {
    const wrapper = await mountSuspended(PantrySortSelect, {
      props: {
        ShowNextDue: false,
      },
    });

    const trigger = wrapper.find("button");
    expect(trigger.exists()).toBe(true);
    expect(wrapper.text()).toContain("Alphabetical (A-z)");
  });
});

describe("PantryView component", () => {
  it("renders pantry view and displays pantry item cards", async () => {
    const store = usePantryStore();
    store.items = [
      {
        id: "p1",
        name: "Olive Oil",
        aisle: "Oils, Vinegars & Dressings",
        inStock: true,
        quantity: 1,
        unit: "bottle",
        frequencyDays: 30,
        frequencyLabel: "Monthly (30d)",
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

    const wrapper = await mountSuspended((await import("~~/app/components/PantryView.vue")).default);
    expect(wrapper.exists()).toBe(true);
    expect(wrapper.text()).toContain("Olive Oil");
    expect(wrapper.text()).toContain("Oils, Vinegars & Dressings");
    expect(wrapper.findComponent({ name: "PantryItemCard" }).exists()).toBe(true);

    // Verify sentence-cased status filter buttons
    expect(wrapper.text()).toContain("All items");
    expect(wrapper.text()).toContain("In stock");
    expect(wrapper.text()).toContain("Out of stock");
    expect(wrapper.text()).toContain("Due for restock");
    expect(wrapper.text()).not.toContain("All Items");
    expect(wrapper.text()).not.toContain("In Stock (");
  });

  it("resets viewport display to top when filter changes", async () => {
    const scrollToSpy = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const store = usePantryStore();
    await mountSuspended((await import("~~/app/components/PantryView.vue")).default);

    store.searchQuery = "Coffee";
    await nextTick();

    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: "instant" });
    scrollToSpy.mockRestore();
  });

  it("only applies border and shadow to sticky panel when scrolled past top", async () => {
    const wrapper = await mountSuspended((await import("~~/app/components/PantryView.vue")).default);
    const stickyPanel = wrapper.find(".sticky");
    expect(stickyPanel.exists()).toBe(true);
    expect(stickyPanel.classes()).toContain("shadow-none");
    expect(stickyPanel.classes()).toContain("border-transparent");
    expect(stickyPanel.classes()).not.toContain("shadow-xs");
  });
});

describe("AppScreenHeader component", () => {
  it("renders screen title in text-xl and context menu button", async () => {
    const AppScreenHeader = (await import("~~/app/components/AppScreenHeader.vue")).default;
    const wrapper = await mountSuspended(AppScreenHeader, {
      props: {
        title: "Pantry",
      },
    });

    expect(wrapper.find("h1").exists()).toBe(true);
    expect(wrapper.find("h1").text()).toBe("Pantry");
    expect(wrapper.find("h1").classes()).toContain("text-xl");

    const contextBtn = wrapper.find("button[aria-label='Screen context menu']");
    expect(contextBtn.exists()).toBe(true);
  });

  it("includes Share first in default menu items only for household owners", async () => {
    const AppScreenHeader = (await import("~~/app/components/AppScreenHeader.vue")).default;
    const store = usePantryStore();

    store.isOwner = true;
    const ownerWrapper = await mountSuspended(AppScreenHeader, {
      props: { title: "Shopping list" },
    });
    const ownerDropdown = ownerWrapper.findComponent({ name: "UDropdownMenu" });
    const ownerItems = (ownerDropdown.props("items") as Array<Array<{ label: string }>>)[0]!;
    expect(ownerItems.map((i) => i.label)).toEqual(["Share", "Refresh", "Settings"]);

    store.isOwner = false;
    const guestWrapper = await mountSuspended(AppScreenHeader, {
      props: { title: "Shopping list" },
    });
    const guestDropdown = guestWrapper.findComponent({ name: "UDropdownMenu" });
    const guestItems = (guestDropdown.props("items") as Array<Array<{ label: string }>>)[0]!;
    expect(guestItems.map((i) => i.label)).toEqual(["Refresh", "Settings"]);
  });
});
