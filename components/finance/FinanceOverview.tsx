import { CalendarBlank, CaretRight, Stack, Wallet } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import PrimaryButton from "@/components/PrimaryButton";
import { colors, fonts } from "@/constants/theme";
import { formatMoney, monthlyActivity, type FinanceLedger } from "@/lib/finance/ledger";
import { cashPositionAt } from "@/lib/finance/positions";
import { nextPayment, recordedPayments } from "@/lib/finance/schedules";
import { formatCalendarDay } from "@/lib/schedule";
import { financeStyles } from "./styles";

const shortDate = { month: "short", day: "numeric" } as const;

export default function FinanceOverview({ ledger, today, onAddAccount, onAddTransaction, onTransactions, onBills, onTools }: {
  ledger: FinanceLedger;
  today: string;
  onAddAccount: () => void;
  onAddTransaction: () => void;
  onTransactions: () => void;
  onBills: () => void;
  onTools: () => void;
}) {
  const { accountIds, balance } = cashPositionAt(ledger, today);
  const { expenses } = monthlyActivity(ledger, today.slice(0, 7), today);
  const payments = recordedPayments(ledger);
  const bills = ledger.schedules.filter((schedule) => schedule.kind === "expense")
    .flatMap((schedule) => {
      const due = nextPayment(schedule, payments.get(schedule.id));
      return due ? [{ schedule, due }] : [];
    })
    .sort((a, b) => a.due.localeCompare(b.due) || a.schedule.title.localeCompare(b.schedule.title))
    .slice(0, 3);
  const [firstAccount] = ledger.accounts;
  // The ledger starts with a Cash account so existing capture and import flows can use it immediately.
  const needsAccount = ledger.accounts.length === 1 && firstAccount?.id === "cash" && firstAccount.name === "Cash"
    && firstAccount.cashFlow === undefined && !firstAccount.balance && !ledger.transactions.length && !ledger.schedules.length;

  return (
    <View style={styles.overview}>
      <View style={[financeStyles.panel, styles.hero]}>
        <View style={styles.header}>
          <View style={styles.glyph}><Wallet size={20} color={colors.primary} /></View>
          <Text accessibilityRole="header" style={financeStyles.heading}>Available cash</Text>
        </View>
        {needsAccount ? (
          <Text style={financeStyles.detail}>Add a checking or cash account to see what you have available.</Text>
        ) : accountIds.size ? (
          <>
            <Text accessibilityLabel={"Available cash " + formatMoney(balance)} style={styles.balance}>{formatMoney(balance)}</Text>
            <Text style={financeStyles.detail}>Cash account balances as of {formatCalendarDay(today, shortDate)} · USD</Text>
          </>
        ) : (
          <Text style={financeStyles.detail}>Add a cash account to see your available balance.</Text>
        )}
        <View style={styles.primary}>
          <PrimaryButton label={needsAccount ? "Add an account" : "Add transaction"}
            onPress={needsAccount ? onAddAccount : onAddTransaction} />
        </View>
      </View>

      <View style={financeStyles.panel}>
        <View style={styles.header}>
          <View style={styles.glyph}><CalendarBlank size={20} color={colors.primary} /></View>
          <Text accessibilityRole="header" style={financeStyles.heading}>Upcoming bills</Text>
        </View>
        {bills.length ? bills.map(({ schedule, due }) => (
          <View key={schedule.id} style={styles.bill}>
            <View style={financeStyles.rowMain}>
              <Text style={financeStyles.value}>{schedule.title}</Text>
              <Text style={due < today ? financeStyles.alert : financeStyles.detail}>
                {due < today ? "Overdue · " + formatCalendarDay(due, shortDate)
                  : due === today ? "Due today" : "Due " + formatCalendarDay(due, shortDate)}
              </Text>
            </View>
            <Text style={styles.billAmount}>{formatMoney(schedule.amountCents)}</Text>
          </View>
        )) : <Text style={financeStyles.detail}>No unpaid bills scheduled.</Text>}
        <OverviewLink title="Paychecks & bills" onPress={onBills} />
      </View>

      <View style={financeStyles.panel}>
        <Text accessibilityRole="header" style={financeStyles.heading}>This month’s spending</Text>
        <Text accessibilityLabel={"This month’s spending " + formatMoney(expenses)} style={financeStyles.headline}>
          {formatMoney(expenses)}
        </Text>
        <Text style={financeStyles.detail}>{formatCalendarDay(today, { month: "long", year: "numeric" })} through {formatCalendarDay(today, shortDate)}</Text>
        <OverviewLink title="Transactions" onPress={onTransactions} />
      </View>

      <Pressable accessibilityRole="button" accessibilityLabel="Finance tools" onPress={onTools}
        style={({ pressed }) => [styles.tools, pressed && styles.pressed]}>
        <View style={styles.glyph}><Stack size={20} color={colors.primary} /></View>
        <View style={financeStyles.rowMain}>
          <Text style={financeStyles.heading}>Finance tools</Text>
          <Text style={financeStyles.detail}>Accounts, budgets, savings, debt, and backups</Text>
        </View>
        <CaretRight size={16} color={colors.mutedForeground} />
      </Pressable>
    </View>
  );
}

function OverviewLink({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <Text style={styles.linkLabel}>{title}</Text>
      <CaretRight size={14} color={colors.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  overview: { marginTop: 8, gap: 12 },
  hero: { borderRadius: 20, padding: 18 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  glyph: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.secondary, alignItems: "center", justifyContent: "center" },
  balance: { color: colors.primary, fontFamily: fonts.semibold, fontVariant: ["tabular-nums"], fontSize: 34 },
  primary: { marginTop: 4 },
  bill: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  billAmount: { color: colors.foreground, fontFamily: fonts.semibold, fontVariant: ["tabular-nums"], fontSize: 15, flexShrink: 1 },
  link: { minHeight: 44, flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  linkLabel: { color: colors.primary, fontFamily: fonts.medium, fontSize: 14 },
  tools: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 4, paddingVertical: 10 },
  pressed: { opacity: 0.76 },
});
