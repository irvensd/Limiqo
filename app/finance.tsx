import { useCallback, useRef, useState, type ComponentRef } from "react";
import { Redirect, useFocusEffect } from "expo-router";
import { ArrowLeft, CaretLeft, CaretRight, PencilSimple } from "phosphor-react-native";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import PrimaryButton from "@/components/PrimaryButton";
import ScreenHead from "@/components/ScreenHead";
import { SectionLabel, Title } from "@/components/Type";
import { fieldStyles } from "@/components/fields";
import LedgerListSheet, { type LedgerListEditor } from "@/components/finance/LedgerListSheet";
import DebtPayoff from "@/components/finance/DebtPayoff";
import FinanceData from "@/components/finance/FinanceData";
import FinanceOverview from "@/components/finance/FinanceOverview";
import FinanceReminders from "@/components/finance/FinanceReminders";
import FinanceSchedules from "@/components/finance/FinanceSchedules";
import FinanceScheduleSheet, { type FinanceScheduleEditor } from "@/components/finance/FinanceScheduleSheet";
import Forecast from "@/components/finance/Forecast";
import Savings from "@/components/finance/Savings";
import TransactionSheet from "@/components/finance/TransactionSheet";
import { colors, fonts } from "@/constants/theme";
import { formatMoney, monthlyActivity, type Account, type FinanceLedger, type FinanceSchedule, type Transaction, type TransactionKind } from "@/lib/finance/ledger";
import { financeRequiresPassphrase, hasFinanceVault, openFinanceVault } from "@/lib/finance/local";
import { balancesAt } from "@/lib/finance/positions";
import { FinanceConflict, type FinanceSnapshot, type FinanceVault } from "@/lib/finance/vault";
import { recordPayment } from "@/lib/finance/schedules";
import { localDateKey, uid } from "@/lib/helpers";
import { formatCalendarDay } from "@/lib/schedule";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";

const tools = [
  { value: "accounts", title: "Accounts", detail: "Balances and cash accounts" },
  { value: "forecast", title: "Forecast & budgets", detail: "Projected balances and spending limits" },
  { value: "savings", title: "Savings & net worth", detail: "Savings goals, assets, and liabilities" },
  { value: "debts", title: "Debt payoff", detail: "Balances, minimum payments, and payoff plans" },
  { value: "categories", title: "Categories", detail: "Organize income and spending" },
  { value: "data", title: "Import & backup", detail: "CSV and encrypted recovery" },
] as const;
type Section = "overview" | "tools" | "transactions" | "schedules" | (typeof tools)[number]["value"];
type Session = { vault: FinanceVault; snapshot: FinanceSnapshot };
type Mode = "checking" | "setup" | "locked" | "error";

export default function FinanceScreen() {
  const { state, now } = useStore();
  if (!state.user.onboarded) return <Redirect href="/" />;
  return <FinanceWorkspace today={localDateKey(now)} />;
}

function FinanceWorkspace({ today }: { today: string }) {
  const { say } = useUI();
  const [session, setSession] = useState<Session | null>(null);
  const [mode, setMode] = useState<Mode>("checking");
  const [attempt, setAttempt] = useState(0);
  const [passphrase, setPassphrase] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [unlockError, setUnlockError] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [section, setSection] = useState<Section>("overview");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [transaction, setTransaction] = useState<Transaction | "new" | null>(null);
  const [editor, setEditor] = useState<LedgerListEditor | null>(null);
  const [scheduleEditor, setScheduleEditor] = useState<FinanceScheduleEditor | null>(null);
  const generation = useRef(0);
  const saving = useRef(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    setMode("checking");
    setSection("overview");
    setUnlockError("");
    if (financeRequiresPassphrase) {
      void hasFinanceVault().then((exists) => {
        if (active) setMode(exists ? "locked" : "setup");
      }).catch(() => { if (active) setMode("error"); });
    } else {
      void openFinanceVault().then((vault) => {
        if (active) setSession({ vault, snapshot: vault.snapshot });
      }).catch(() => { if (active) setMode("error"); });
    }
    return () => {
      active = false;
      generation.current += 1;
      setSession(null);
      setTransaction(null);
      setEditor(null);
      setScheduleEditor(null);
      setPassphrase("");
      setConfirmation("");
      setUnlocking(false);
    };
  }, [attempt]));

  async function unlock() {
    if (unlocking) return;
    setUnlockError("");
    if (passphrase.length < 12) return setUnlockError("Use at least 12 characters for your passphrase.");
    if (mode === "setup" && confirmation !== passphrase) return setUnlockError("The passphrases must match.");
    const openedAt = generation.current;
    setUnlocking(true);
    try {
      const vault = await openFinanceVault({ passphrase, create: mode === "setup" });
      if (openedAt !== generation.current) return;
      setSession({ vault, snapshot: vault.snapshot });
      setPassphrase("");
      setConfirmation("");
    } catch (error) {
      if (openedAt === generation.current) {
        setUnlockError(error instanceof FinanceConflict ? "Finance changed in another tab. Reopen it and try again."
          : mode === "setup" ? "Finance couldn’t create its encrypted storage." : "Finance couldn’t unlock. Check your passphrase.");
      }
    } finally {
      if (openedAt === generation.current) setUnlocking(false);
    }
  }

  async function save(change: (ledger: FinanceLedger) => FinanceLedger) {
    if (!session || saving.current) throw new Error("Wait for the current Finance action to finish.");
    const context = generation.current;
    const { snapshot, vault } = session;
    saving.current = true;
    try {
      const next = change(snapshot.ledger);
      if (next === snapshot.ledger) return;
      const persisted = await vault.save(snapshot.revision, next).catch((error: unknown) => {
        if (error instanceof FinanceConflict) throw error;
        throw new Error("Finance couldn’t save this change. Try the action again. Your previous entries are still saved.");
      });
      if (context === generation.current) setSession({ vault, snapshot: persisted });
    } finally {
      saving.current = false;
    }
  }

  function openSection(next: Section) {
    if (next === "transactions") setMonth(today.slice(0, 7));
    setSection(next);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }

  function moveMonth(direction: number) {
    const date = new Date(month + "-01T00:00:00Z");
    date.setUTCMonth(date.getUTCMonth() + direction);
    const next = date.toISOString().slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(next)) setMonth(next);
  }

  async function saveList(item: Account, kind: TransactionKind) {
    if (!editor) return;
    await save((book) => {
      const rows = editor.type === "account" ? book.accounts : book.categories.filter((entry) => entry.kind === kind);
      if (rows.some((row) => row.id !== item.id && row.name.toLowerCase() === item.name.toLowerCase())) {
        throw new Error("That name is already in use.");
      }
      function upsert<T extends Account>(list: T[], row: T) {
        return editor?.entry ? list.map((entry) => entry.id === row.id ? row : entry) : [...list, row];
      }
      return editor.type === "account"
        ? { ...book, accounts: upsert(book.accounts, item) }
        : { ...book, categories: upsert(book.categories, { ...item, kind }) };
    });
  }

  async function saveSchedule(item: FinanceSchedule) {
    await save((book) => ({
      ...book,
      schedules: scheduleEditor?.schedule
        ? book.schedules.map((schedule) => schedule.id === item.id ? item : schedule)
        : [...book.schedules, item],
    }));
  }

  const ledger = session?.snapshot.ledger;
  const activity = ledger && section === "transactions" ? monthlyActivity(ledger, month) : null;
  const accountBalances = ledger && section === "accounts" ? balancesAt(ledger, today) : null;
  const accountNames = new Map(ledger?.accounts.map(({ id, name }) => [id, name]));
  const categoryNames = new Map(ledger?.categories.map(({ id, name }) => [id, name]));

  const selectedTool = tools.find(({ value }) => value === section);
  const sectionTitle = selectedTool?.title ?? (section === "tools" ? "Finance tools"
    : section === "transactions" ? "Transactions" : "Paychecks & bills");
  const parentSection = selectedTool ? "tools" : "overview";
  const parentTitle = selectedTool ? "Finance tools" : "Finance overview";

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScrollView ref={scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHead kicker="Life" parent="/(tabs)/life" />
        <Title>Finance</Title>
        {!ledger ? (
          <View style={styles.panel}>
            {mode === "checking" ? <Text style={styles.detail}>Opening Finance…</Text> : null}
            {mode === "error" ? (
              <>
                <Text accessibilityRole="alert" style={styles.detail}>Finance couldn’t open the encrypted ledger. Tap Try again to reopen it.</Text>
                <PrimaryButton label="Try again" showPlus={false} onPress={() => setAttempt(attempt + 1)} />
              </>
            ) : null}
            {mode === "setup" || mode === "locked" ? (
              <>
                <Text style={styles.heading}>{mode === "setup" ? "Set a Finance passphrase" : "Unlock Finance"}</Text>
                <Text style={styles.detail}>
                  {mode === "setup"
                    ? "Your entries are encrypted in this browser. Keep your passphrase to reopen the ledger."
                    : "Enter the passphrase for this browser’s ledger."}
                </Text>
                <Text style={fieldStyles.label}>Finance passphrase</Text>
                <TextInput accessibilityLabel="Finance passphrase" value={passphrase} onChangeText={setPassphrase}
                  secureTextEntry autoCapitalize="none" autoCorrect={false}
                  autoComplete={mode === "setup" ? "new-password" : "current-password"} style={fieldStyles.input} />
                {mode === "setup" ? (
                  <>
                    <Text style={fieldStyles.label}>Confirm Finance passphrase</Text>
                    <TextInput accessibilityLabel="Confirm Finance passphrase" value={confirmation} onChangeText={setConfirmation}
                      secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="new-password" style={fieldStyles.input} />
                  </>
                ) : null}
                {unlockError ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{unlockError}</Text> : null}
                <PrimaryButton label={unlocking ? "Opening…" : mode === "setup" ? "Create encrypted ledger" : "Unlock ledger"}
                  showPlus={false} onPress={() => void unlock()} />
              </>
            ) : null}
          </View>
        ) : (
          <>
            {financeRequiresPassphrase ? (
              <Pressable accessibilityRole="button" style={styles.lock} onPress={() => {
                generation.current += 1;
                setSession(null);
                setTransaction(null);
                setEditor(null);
                setScheduleEditor(null);
                setMode("locked");
                openSection("overview");
              }}><Text style={styles.link}>Lock Finance</Text></Pressable>
            ) : null}
            {section === "overview" ? (
              <FinanceOverview ledger={ledger} today={today}
                onAddAccount={() => setEditor({ type: "account" })}
                onAddTransaction={() => setTransaction("new")}
                onTransactions={() => openSection("transactions")}
                onBills={() => openSection("schedules")}
                onTools={() => openSection("tools")} />
            ) : (
              <View style={styles.sectionNav}>
                <Pressable accessibilityRole="button" accessibilityLabel={"Back to " + parentTitle}
                  style={styles.back} onPress={() => openSection(parentSection)}>
                  <ArrowLeft size={16} color={colors.primary} />
                  <Text style={styles.link}>{parentTitle}</Text>
                </Pressable>
                <Text accessibilityRole="header" style={styles.sectionTitle}>{sectionTitle}</Text>
              </View>
            )}
            {section === "tools" ? (
              <View style={styles.tools}>
                {tools.map(({ value, title, detail }) => (
                  <Pressable key={value} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={detail}
                    style={({ pressed }) => [styles.row, pressed && styles.pressed]} onPress={() => openSection(value)}>
                    <View style={styles.rowMain}>
                      <Text style={styles.heading}>{title}</Text>
                      <Text style={styles.detail}>{detail}</Text>
                    </View>
                    <CaretRight size={16} color={colors.mutedForeground} />
                  </Pressable>
                ))}
              </View>
            ) : activity ? (
              <>
                <View style={styles.panel}>
                  <View style={styles.monthBar}>
                    <Pressable style={styles.arrow} accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => moveMonth(-1)}>
                      <CaretLeft size={18} color={colors.foreground} />
                    </Pressable>
                    <Text accessibilityRole="header" style={styles.heading}>{formatCalendarDay(month + "-01", { month: "long", year: "numeric" })}</Text>
                    <Pressable style={styles.arrow} accessibilityRole="button" accessibilityLabel="Next month" onPress={() => moveMonth(1)}>
                      <CaretRight size={18} color={colors.foreground} />
                    </Pressable>
                  </View>
                  <SectionLabel>Net cash flow · USD</SectionLabel>
                  <Text accessibilityLabel={"Net cash flow " + formatMoney(activity.net)} style={styles.net}>{formatMoney(activity.net)}</Text>
                  <View style={styles.split}>
                    <View style={styles.metric}>
                      <Text style={styles.detail}>Income</Text>
                      <Text accessibilityLabel={"Monthly income " + formatMoney(activity.income)} style={styles.value}>{formatMoney(activity.income)}</Text>
                    </View>
                    <View style={styles.metric}>
                      <Text style={styles.detail}>Expenses</Text>
                      <Text accessibilityLabel={"Monthly expenses " + formatMoney(activity.expenses)} style={styles.value}>{formatMoney(activity.expenses)}</Text>
                    </View>
                  </View>
                </View>
                <View style={styles.sectionHead}>
                  <PrimaryButton label="Add transaction" onPress={() => setTransaction("new")} />
                </View>
                {activity.transactions.length ? activity.transactions.map((item) => (
                  <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={"Edit " + item.title}
                    style={styles.row} onPress={() => setTransaction(item)}>
                    <View style={styles.rowMain}>
                      <Text style={styles.heading}>{item.title}</Text>
                      <Text style={styles.detail}>{formatCalendarDay(item.date, { month: "short", day: "numeric" })} · {categoryNames.get(item.categoryId)} · {accountNames.get(item.accountId)}</Text>
                    </View>
                    <Text style={[styles.value, item.kind === "income" && styles.positive]}>
                      {item.kind === "income" ? "+" : "−"}{formatMoney(item.amountCents)}
                    </Text>
                  </Pressable>
                )) : <Text style={styles.detail}>No transactions for this month.</Text>}
              </>
            ) : section === "debts" ? (
              <DebtPayoff ledger={ledger} today={today} onChange={save} />
            ) : section === "savings" ? (
              <Savings ledger={ledger} today={today} onChange={save} onAccounts={() => openSection("accounts")} />
            ) : section === "forecast" ? (
              <Forecast ledger={ledger} today={today} onChange={save} />
            ) : section === "data" ? (
              <FinanceData ledger={ledger} today={today} onChange={save} />
            ) : section === "schedules" ? (
              <FinanceSchedules ledger={ledger} today={today} onEdit={setScheduleEditor}
                onOpenTransaction={setTransaction} onRecord={async (schedule, dueDate) => {
                  await save((book) => recordPayment(book, schedule.id, dueDate, today, uid("tx")));
                  say(schedule.kind === "income" ? "Paycheck recorded in Transactions." : "Payment recorded in Transactions.");
                }} />
            ) : section === "accounts" || section === "categories" ? (
              <>
                <View style={styles.sectionHead}>
                  <PrimaryButton label={section === "accounts" ? "Add account" : "Add category"} onPress={() =>
                    setEditor(section === "accounts" ? { type: "account" } : { type: "category" })} />
                </View>
                {accountBalances ? (
                  <>
                    <Text style={styles.detail}>Use cash accounts for your forecast and other assets for net worth. Track each debt once, either as a negative account balance or in Debt payoff.</Text>
                    {ledger.accounts.map((item) => (
                      <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={"Edit account " + item.name}
                        style={styles.row} onPress={() => setEditor({ type: "account", entry: item })}>
                        <View style={styles.rowMain}>
                          <Text style={styles.heading}>{item.name}</Text>
                          <Text style={styles.detail}>{item.cashFlow === false ? "Net worth only" : "Included in forecast"}</Text>
                        </View>
                        <Text style={styles.value}>{formatMoney(accountBalances.get(item.id)!)}</Text>
                        <PencilSimple size={16} color={colors.mutedForeground} />
                      </Pressable>
                    ))}
                  </>
                ) : ledger.categories.map((item) => (
                  <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={"Rename category " + item.name}
                    style={styles.row} onPress={() => setEditor({ type: "category", entry: item })}>
                    <View style={styles.rowMain}>
                      <Text style={styles.heading}>{item.name}</Text>
                      <Text style={styles.detail}>{item.kind === "income" ? "Income" : "Expense"}</Text>
                    </View>
                    <PencilSimple size={16} color={colors.mutedForeground} />
                  </Pressable>
                ))}
              </>
            ) : null}
          </>
        )}
      </ScrollView>
      {ledger && transaction ? (
        <TransactionSheet ledger={ledger} transaction={transaction === "new" ? undefined : transaction}
          defaultDate={section === "transactions" && !today.startsWith(month) ? month + "-01" : today} onClose={() => setTransaction(null)}
          onSave={async (item) => {
            await save((book) => ({
              ...book,
              transactions: transaction === "new" ? [item, ...book.transactions]
                : book.transactions.map((entry) => entry.id === item.id ? item : entry),
            }));
            setMonth(item.date.slice(0, 7));
          }}
          onDelete={(id) => save((book) => ({ ...book, transactions: book.transactions.filter((item) => item.id !== id) }))} />
      ) : null}
      {ledger && editor ? <LedgerListSheet editor={editor} today={today} onClose={() => setEditor(null)} onSave={saveList} /> : null}
      {session && scheduleEditor ? <FinanceScheduleSheet editor={scheduleEditor} snapshot={session.snapshot}
        today={today} onClose={() => setScheduleEditor(null)} onSave={saveSchedule} /> : null}
      {session ? <FinanceReminders snapshot={session.snapshot} /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { alignSelf: "center", width: "100%", maxWidth: 720, padding: 24, paddingBottom: 48 },
  panel: { gap: 12, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, marginTop: 20 },
  heading: { color: colors.foreground, fontSize: 16, fontFamily: fonts.semibold, flexShrink: 1 },
  detail: { color: colors.mutedForeground, fontSize: 13, fontFamily: fonts.regular, lineHeight: 19 },
  monthBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  arrow: { width: 44, height: 44, borderRadius: 10, backgroundColor: colors.secondary, alignItems: "center", justifyContent: "center" },
  net: { color: colors.foreground, fontSize: 30, fontFamily: fonts.semibold, fontVariant: ["tabular-nums"] },
  split: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  metric: { minWidth: 116, flex: 1, paddingTop: 12, gap: 4, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  value: { color: colors.foreground, fontSize: 15, fontFamily: fonts.semibold, fontVariant: ["tabular-nums"], flexShrink: 1 },
  positive: { color: colors.primary },
  sectionHead: { marginTop: 24, marginBottom: 12, flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 },
  row: { minHeight: 48, gap: 12, paddingVertical: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  rowMain: { flex: 1, gap: 4 },
  sectionNav: { gap: 2 },
  sectionTitle: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 24 },
  back: { alignSelf: "flex-start", minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 },
  tools: { marginTop: 14, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  pressed: { opacity: 0.76 },
  lock: { alignSelf: "flex-end", minHeight: 44, justifyContent: "center" },
  link: { color: colors.primary, fontSize: 13, fontFamily: fonts.medium },
});
