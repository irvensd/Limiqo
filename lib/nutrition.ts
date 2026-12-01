import { weekDates } from "./schedule";
import { isDateKey } from "./task-timing";

export const nutrients = [
  { key: "calories", title: "Calories", unit: "kcal" },
  { key: "protein", title: "Protein", unit: "g" },
  { key: "carbs", title: "Carbs", unit: "g" },
  { key: "fat", title: "Fat", unit: "g" },
] as const;
export type Nutrients = Record<(typeof nutrients)[number]["key"], number | null>;

export const mealSlots = [
  { value: "breakfast", title: "Breakfast" }, { value: "lunch", title: "Lunch" },
  { value: "dinner", title: "Dinner" }, { value: "snack", title: "Snack" },
] as const;
export type Meal = {
  id: string;
  title: string;
  date: string;
  slot: (typeof mealSlots)[number]["value"];
  ingredients: string[];
  nutrition: Nutrients;
};
export type GroceryCheck = { week: string; ingredient: string };
export type Nutrition = { targets: Nutrients; meals: Meal[]; groceryChecks: GroceryCheck[] };

export function emptyNutrients(): Nutrients {
  return { calories: null, protein: null, carbs: null, fat: null };
}

export function emptyNutrition(): Nutrition {
  return { targets: emptyNutrients(), meals: [], groceryChecks: [] };
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid Nutrition data.");
  return value as Record<string, unknown>;
}

function text(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim() || value.length > 160) throw new Error("Enter " + label + ".");
  return value.trim();
}

function rows<T>(value: unknown, read: (entry: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new Error("Invalid Nutrition list.");
  return value.map(read);
}

export function readNutrients(value: unknown): Nutrients {
  const row = record(value);
  const amounts = emptyNutrients();
  for (const { key, title } of nutrients) {
    const amount = row[key];
    if (amount !== null && (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount < 0)) {
      throw new Error(title + " must be a nonnegative whole number.");
    }
    amounts[key] = amount;
  }
  return amounts;
}

function ingredientKey(name: string) {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

export function readMeal(value: unknown): Meal {
  const row = record(value);
  if (!isDateKey(row.date)) throw new Error("Enter a meal date in YYYY-MM-DD format.");
  const slot = mealSlots.find(({ value }) => value === row.slot)?.value;
  if (!slot) throw new Error("Choose a meal type.");
  const seen = new Set<string>();
  const ingredients = rows(row.ingredients, (entry) => text(entry, "an ingredient name")).filter((name) => {
    const key = ingredientKey(name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { id: text(row.id, "a meal ID"), title: text(row.title, "a meal name"), date: row.date, slot, ingredients, nutrition: readNutrients(row.nutrition) };
}

export function readNutrition(value: unknown): Nutrition {
  if (value === undefined) return emptyNutrition();
  const row = record(value);
  const meals = rows(row.meals, readMeal);
  if (new Set(meals.map(({ id }) => id)).size !== meals.length) throw new Error("Duplicate meal record.");
  const groceryChecks = rows(row.groceryChecks, (entry): GroceryCheck => {
    const item = record(entry);
    if (!isDateKey(item.week) || weekDates(item.week)[0] !== item.week) throw new Error("Invalid grocery week.");
    if (typeof item.ingredient !== "string" || !item.ingredient.trim()) throw new Error("Invalid grocery ingredient.");
    return { week: item.week, ingredient: ingredientKey(item.ingredient) };
  });
  return reconcileGroceryChecks({ targets: readNutrients(row.targets), meals, groceryChecks });
}

export function plannedNutrients(meals: Meal[]): Nutrients {
  const totals = emptyNutrients();
  for (const meal of meals) {
    for (const { key } of nutrients) {
      const amount = meal.nutrition[key];
      if (amount !== null) totals[key] = (totals[key] ?? 0) + amount;
    }
  }
  return totals;
}

export function groceryList(meals: Meal[], day: string) {
  const days = weekDates(day);
  const items = new Map<string, { key: string; name: string; meals: number }>();
  for (const meal of meals) {
    if (meal.date < days[0] || meal.date > days[6]) continue;
    for (const name of meal.ingredients) {
      const key = ingredientKey(name);
      const existing = items.get(key);
      if (existing) existing.meals += 1;
      else items.set(key, { key, name, meals: 1 });
    }
  }
  return [...items.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function reconcileGroceryChecks(nutrition: Nutrition): Nutrition {
  const weekKeys = new Map<string, Set<string>>();
  const seen = new Set<string>();
  const groceryChecks = nutrition.groceryChecks.filter(({ week, ingredient }) => {
    const check = week + ":" + ingredient;
    if (seen.has(check)) return false;
    seen.add(check);
    let keys = weekKeys.get(week);
    if (!keys) {
      keys = new Set(groceryList(nutrition.meals, week).map(({ key }) => key));
      weekKeys.set(week, keys);
    }
    return keys.has(ingredient);
  });
  return groceryChecks.length === nutrition.groceryChecks.length ? nutrition : { ...nutrition, groceryChecks };
}
