export interface AisleGroup {
  label: string;
  aisles: readonly string[];
}

export const UK_AISLE_GROUPS: readonly AisleGroup[] = [
  {
    label: "Fresh Food",
    aisles: [
      "Fruit & Vegetables",
      "Salad & Fresh Herbs",
      "Meat & Poultry",
      "Fish & Seafood",
      "Cooked Meats, Olives & Dips",
      "Ready Meals & Pizza",
      "Fresh Soup, Pasta & Sauces",
      "Milk, Butter & Eggs",
      "Cheese",
      "Yoghurts & Chilled Desserts",
      "Fruit Juice & Smoothies",
    ],
  },
  {
    label: "Bakery",
    aisles: [
      "Bread & Rolls",
      "Crumpets, Muffins & Pancakes",
      "Croissants, Brioche & Pastries",
      "Cakes, Tarts & Pies",
      "Free From Bakery",
    ],
  },
  {
    label: "Food Cupboard",
    aisles: [
      "Tins, Cans & Packets",
      "Pasta, Rice & Noodles",
      "Cooking Sauces & Meal Kits",
      "World Foods",
      "Oils, Vinegars & Dressings",
      "Herbs, Spices & Seasonings",
      "Condiments & Table Sauces",
      "Pickles, Chutneys & Olives",
      "Cereals & Cereal Bars",
      "Jams, Honey & Spreads",
      "Biscuits & Crackers",
      "Crisps, Nuts & Popcorn",
      "Chocolate & Sweets",
      "Home Baking & Sugar",
      "Desserts, Custard & Jelly",
      "Tea, Coffee & Hot Drinks",
    ],
  },
  {
    label: "Frozen",
    aisles: [
      "Frozen Chips, Potatoes & Onion Rings",
      "Frozen Vegetables, Herbs & Fruit",
      "Frozen Meat & Poultry",
      "Frozen Fish & Seafood",
      "Frozen Pizza & Garlic Bread",
      "Frozen Ready Meals & Pies",
      "Frozen Vegetarian & Vegan",
      "Ice Cream, Lollies & Desserts",
    ],
  },
  {
    label: "Drinks",
    aisles: [
      "Fizzy Drinks",
      "Squash & Cordials",
      "Water",
      "Juices & Juice Drinks",
      "Energy & Sports Drinks",
      "Mixers & Adult Soft Drinks",
    ],
  },
  {
    label: "Beer, Wine & Spirits",
    aisles: [
      "Beer & Cider",
      "Red, White & Rosé Wine",
      "Champagne & Sparkling Wine",
      "Spirits & Liqueurs",
      "Low & No Alcohol",
    ],
  },
  {
    label: "Health & Beauty",
    aisles: [
      "Shower, Bath & Soap",
      "Haircare & Styling",
      "Skincare & Cosmetics",
      "Dental & Oral Care",
      "Deodorants & Fragrances",
      "Shaving & Grooming",
      "Period Care & Incontinence",
      "Medicines, Vitamins & First Aid",
    ],
  },
  {
    label: "Baby & Toddler",
    aisles: [
      "Nappies & Wipes",
      "Baby Milk & Formula",
      "Baby Food & Snacks",
      "Baby Toiletries & Bathing",
    ],
  },
  {
    label: "Pets",
    aisles: [
      "Dog Food & Treats",
      "Cat Food & Treats",
      "Cat Litter & Pet Accessories",
      "Small Animal, Bird & Fish",
    ],
  },
  {
    label: "Household",
    aisles: [
      "Laundry & Fabric Care",
      "Washing Up & Dishwasher",
      "Kitchen & Bathroom Cleaners",
      "Toilet Roll, Kitchen Towel & Tissues",
      "Bin Bags, Foil & Food Storage",
      "Air Fresheners & Home Fragrance",
      "Batteries, Lightbulbs & DIY",
    ],
  },
  {
    label: "Home & Entertainment",
    aisles: [
      "Kitchenware & Dining",
      "Home Furnishings & Bedding",
      "Cards, Gift Wrap & Stationery",
      "Toys, Books & Magazines",
      "Clothing & Accessories",
    ],
  },
] as const;

export const UK_SUPERMARKET_AISLES: readonly string[] = UK_AISLE_GROUPS.flatMap(
  (group) => group.aisles
);

export interface AisleSelectItem {
  type?: "label" | "separator" | "item";
  label?: string;
  value?: string | null;
}

/**
 * Builds grouped SelectMenu items (`AisleSelectItem[][]`) so Nuxt UI's `filterGroups`
 * hides section headings when none of their child aisles match the search query.
 */
export function buildAisleSelectItems(
  firstOption?: { label: string; value: null },
  aisles?: readonly string[]
): AisleSelectItem[][] {
  const groups: AisleSelectItem[][] = [];
  if (firstOption) {
    groups.push([{ label: firstOption.label, value: firstOption.value }]);
  }

  const allowedSet = aisles ? new Set(aisles) : null;
  const knownSet = new Set(UK_SUPERMARKET_AISLES);

  for (const group of UK_AISLE_GROUPS) {
    const groupAisles = allowedSet
      ? group.aisles.filter((a) => allowedSet.has(a))
      : group.aisles;
    if (groupAisles.length === 0) continue;

    groups.push([
      { type: "label", label: group.label },
      ...groupAisles.map((aisle) => ({ label: aisle, value: aisle })),
    ]);
  }

  if (aisles) {
    const extraAisles = aisles.filter((a) => a && !knownSet.has(a));
    if (extraAisles.length > 0) {
      groups.push([
        { type: "label", label: "Other" },
        ...extraAisles.map((aisle) => ({ label: aisle, value: aisle })),
      ]);
    }
  }

  return groups;
}
