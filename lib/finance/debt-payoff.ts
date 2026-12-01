import type { Debt } from "./ledger";

export const payoffHorizonMonths = 600;
export type PayoffMethod = "snowball" | "avalanche";

function monthlyInterest(balance: bigint, basisPoints: bigint): bigint {
  // APR is in hundredths of a percent. Round the monthly charge to the nearest cent.
  return (balance * basisPoints + 60000n) / 120000n;
}

export function monthlyDebtPayment(debts: Debt[], extraPaymentCents: number): bigint {
  return debts.reduce((total, debt) => total + (debt.balanceCents > 0 ? BigInt(debt.minimumCents) : 0n), BigInt(extraPaymentCents));
}

export function estimateDebtPayoff(debts: Debt[], extraPaymentCents: number, asOf: string, method: PayoffMethod) {
  const order = debts.filter((debt) => debt.balanceCents > 0).sort((a, b) =>
    (method === "avalanche" ? b.aprBasisPoints - a.aprBasisPoints : 0)
    || a.balanceCents - b.balanceCents || a.id.localeCompare(b.id));
  const monthlyPayment = monthlyDebtPayment(order, extraPaymentCents);
  const balances = order.map(({ balanceCents, minimumCents, aprBasisPoints }) => ({
    balance: BigInt(balanceCents), minimum: BigInt(minimumCents), apr: BigInt(aprBasisPoints),
  }));
  const firstTarget = order[0]?.name ?? null;
  if (!balances.length) return { months: 0, paidOffBy: asOf, interestCents: 0n, firstTarget };
  if (monthlyPayment === 0n) return { months: null, paidOffBy: null, interestCents: null, firstTarget };

  let interestCents = 0n;
  for (let month = 1; month <= payoffHorizonMonths; month += 1) {
    let remaining = monthlyPayment;
    for (const debt of balances) {
      const charge = monthlyInterest(debt.balance, debt.apr);
      debt.balance += charge;
      interestCents += charge;
      const payment = debt.minimum < debt.balance ? debt.minimum : debt.balance;
      debt.balance -= payment;
      remaining -= payment;
    }
    for (const debt of balances) {
      if (remaining === 0n) break;
      const payment = remaining < debt.balance ? remaining : debt.balance;
      debt.balance -= payment;
      remaining -= payment;
    }
    if (balances.every(({ balance }) => balance === 0n)) {
      const date = new Date(asOf.slice(0, 7) + "-01T00:00:00Z");
      date.setUTCMonth(date.getUTCMonth() + month);
      return { months: month, paidOffBy: date.toISOString().split("T")[0], interestCents, firstTarget };
    }
  }
  return { months: null, paidOffBy: null, interestCents: null, firstTarget };
}
