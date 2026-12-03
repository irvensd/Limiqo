import { useState } from "react";
import { Redirect } from "expo-router";
import { CaretLeft, CaretRight, PencilSimple } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import LifeToolPage from "@/components/LifeToolPage";
import FilterChoices from "@/components/FilterChoices";
import { SectionLabel } from "@/components/Type";
import { MealEditor, NutritionTargetsEditor } from "@/components/nutrition/NutritionEditors";
import { colors, fonts } from "@/constants/theme";
import { localDateKey } from "@/lib/helpers";
import { groceryList, mealSlots, nutrients, plannedNutrients, type Meal } from "@/lib/nutrition";
import { formatCalendarDay, shiftCalendarDay, weekDates } from "@/lib/schedule";
import { useStore } from "@/lib/store";

const sections = [{ value: "plan", title: "Meal plan" }, { value: "groceries", title: "Groceries" }] as const;
const shortDate = (date: string) => formatCalendarDay(date, { month: "short", day: "numeric" });

export default function NutritionScreen() {
  const { state, now, dispatch } = useStore();
  const today = localDateKey(now);
  const [day, setDay] = useState(today);
  const [section, setSection] = useState<(typeof sections)[number]["value"]>("plan");
  const [targetsOpen, setTargetsOpen] = useState(false);
  const [mealEditor, setMealEditor] = useState<Meal | "new" | null>(null);
  if (!state.user.onboarded) return <Redirect href="/" />;

  const { targets, meals, groceryChecks } = state.nutrition;
  const days = weekDates(day);
  const week = days[0];
  const end = days[6];
  const selectedMeals = meals.filter((meal) => meal.date === day);
  const planned = plannedNutrients(selectedMeals);
  const grocery = section === "groceries" ? groceryList(meals, day) : [];
  const checked = new Set(groceryChecks.filter((item) => item.week === week).map(({ ingredient }) => ingredient));
  const metrics = nutrients.filter(({ key }) => targets[key] !== null || planned[key] !== null);

  return (
    <>
      <LifeToolPage title="Nutrition"
        action={{ label: "Add meal", onPress: () => setMealEditor("new") }}
        attention={section === "plan" ? {
          title: "Meals for " + shortDate(day),
          detail: selectedMeals.length ? `${selectedMeals.length} ${selectedMeals.length === 1 ? "meal" : "meals"} planned for this day.`
            : "Choose a meal to plan for this day.",
        } : {
          title: "Groceries for this week",
          detail: grocery.length ? `${grocery.filter(({ key }) => !checked.has(key)).length} of ${grocery.length} items left to pick up.`
            : "Add ingredients to your meals to build the grocery list.",
        }}>
        <View style={styles.list}>
          <FilterChoices label="Nutrition sections" choices={sections} value={section} onChange={setSection} />
          <View style={styles.week}>
            <View style={styles.row}>
              <Pressable accessibilityRole="button" accessibilityLabel="Previous meal week" style={styles.arrow}
                onPress={() => setDay(shiftCalendarDay(day, -7))}>
                <CaretLeft size={18} color={colors.foreground} />
              </Pressable>
              <Text style={styles.weekTitle}>{shortDate(week)} – {formatCalendarDay(end, { month: "short", day: "numeric", year: "numeric" })}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Next meal week" style={styles.arrow}
                onPress={() => setDay(shiftCalendarDay(day, 7))}>
                <CaretRight size={18} color={colors.foreground} />
              </Pressable>
            </View>
            {section === "plan" ? (
              <View style={styles.days}>
                {days.map((date) => (
                  <Pressable key={date} accessibilityRole="button"
                    accessibilityLabel={formatCalendarDay(date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
                    aria-pressed={day === date} style={[styles.day, day === date && styles.selectedDay]} onPress={() => setDay(date)}>
                    <Text style={day === date ? styles.selectedText : styles.detail}>{formatCalendarDay(date, { weekday: "short" })}</Text>
                    <Text style={day === date ? styles.selectedText : styles.value}>{Number(date.slice(-2))}</Text>
                    <View style={[styles.dot, meals.some((meal) => meal.date === date) && (day === date ? styles.activeDot : styles.mealDot)]} />
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
          {!days.includes(today) ? <ActionChip label="This week" onPress={() => setDay(today)} /> : null}
          {section === "plan" ? (
            <>
              <View style={styles.card}>
                <View style={styles.row}><SectionLabel>Daily targets</SectionLabel><ActionChip label="Set targets" onPress={() => setTargetsOpen(true)} /></View>
                {metrics.length ? (
                  <>
                    <View style={styles.metrics}>
                      {metrics.map(({ key, title, unit }) => (
                        <View key={key} style={styles.metric}>
                          <Text style={styles.detail}>{title}</Text>
                          <Text style={styles.value}>{planned[key] !== null
                            ? String(planned[key]) + (targets[key] === null ? "" : " / " + targets[key]) + " " + unit
                            : String(targets[key]) + " " + unit + " target"}</Text>
                        </View>
                      ))}
                    </View>
                    {nutrients.some(({ key }) => planned[key] !== null) ? <Text style={styles.detail}>Planned amounts use the estimates entered for these meals.</Text> : null}
                  </>
                ) : <Text style={styles.detail}>Set calorie or macro targets to compare with your planned meals.</Text>}
              </View>
              <View style={styles.row}>
                <Text accessibilityRole="header" style={styles.heading}>{formatCalendarDay(day, { weekday: "long", month: "short", day: "numeric" })}</Text>
              </View>
              {!selectedMeals.length ? <Text style={styles.detail}>No meals planned for this day.</Text> : null}
              {mealSlots.map(({ value, title }) => {
                const matching = selectedMeals.filter((meal) => meal.slot === value);
                return matching.length ? (
                  <View key={value} style={styles.mealGroup}>
                    <SectionLabel>{title}</SectionLabel>
                    {matching.map((meal) => (
                      <Pressable key={meal.id} style={[styles.card, styles.row]} accessibilityRole="button"
                        accessibilityLabel={"Edit meal " + meal.title} onPress={() => setMealEditor(meal)}>
                        <View style={styles.meal}>
                          <Text style={styles.heading}>{meal.title}</Text>
                          {meal.ingredients.length ? <Text style={styles.detail}>{meal.ingredients.join(" · ")}</Text> : null}
                        </View>
                        <PencilSimple size={16} color={colors.mutedForeground} />
                      </Pressable>
                    ))}
                  </View>
                ) : null;
              })}
            </>
          ) : (
            <>
              <View style={styles.row}>
                <SectionLabel>Grocery checklist</SectionLabel>
                {grocery.length ? <Text style={styles.detail}>{checked.size} of {grocery.length} checked</Text> : null}
              </View>
              {!grocery.length ? <Text style={styles.detail}>Add ingredients to this week’s meals to build your grocery list.</Text> : (
                <View style={styles.card}>
                  {grocery.map(({ key, name, meals: uses }) => (
                    <Pressable key={key} accessibilityRole="checkbox" accessibilityLabel={name} aria-checked={checked.has(key)}
                      style={styles.groceryRow} onPress={() => void dispatch({ type: "set-grocery-check", week, ingredient: key, checked: !checked.has(key) })}>
                      <View style={[styles.checkbox, checked.has(key) && styles.checkboxDone]}>
                        {checked.has(key) ? <Text style={styles.selectedText}>✓</Text> : null}
                      </View>
                      <View style={styles.meal}>
                        <Text style={checked.has(key) ? [styles.value, styles.checked] : styles.value}>{name}</Text>
                        {uses > 1 ? <Text style={styles.detail}>In {uses} meals</Text> : null}
                      </View>
                    </Pressable>
                  ))}
                </View>
              )}
            </>
          )}
        </View>
      </LifeToolPage>
      {targetsOpen ? <NutritionTargetsEditor onClose={() => setTargetsOpen(false)} /> : null}
      {mealEditor ? <MealEditor meal={mealEditor === "new" ? undefined : mealEditor} day={day}
        onClose={() => setMealEditor(null)} onSave={(date) => { setDay(date); setMealEditor(null); }} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  list: { marginTop: 12, gap: 14 },
  week: { gap: 10 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  weekTitle: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 14, flex: 1, textAlign: "center" },
  arrow: { width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: colors.secondary, borderRadius: 10 },
  days: { flexDirection: "row", gap: 4 },
  day: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3, minHeight: 62, backgroundColor: colors.card, borderRadius: 9 },
  selectedDay: { backgroundColor: colors.primary },
  selectedText: { color: colors.primaryForeground, fontFamily: fonts.medium, fontSize: 13 },
  dot: { width: 4, height: 4, borderRadius: 3 },
  mealDot: { backgroundColor: colors.primary },
  activeDot: { backgroundColor: colors.primaryForeground },
  card: { padding: 14, gap: 8, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metric: { flexGrow: 1, minWidth: 62, gap: 3 },
  mealGroup: { gap: 7 },
  meal: { flex: 1, gap: 4 },
  heading: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 16 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  value: { color: colors.foreground, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  groceryRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10 },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 1, borderColor: colors.mutedForeground, alignItems: "center", justifyContent: "center" },
  checkboxDone: { backgroundColor: colors.primary, borderColor: colors.primary },
  checked: { textDecorationLine: "line-through", color: colors.mutedForeground },
});
