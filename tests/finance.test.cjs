const assert = require("node:assert/strict");
const { createCipheriv, createDecipheriv, randomBytes } = require("node:crypto");
const { test } = require("node:test");
const { createLedger, formatMoney, monthlyActivity, parseCents, readLedger } = require("../.test-build/finance/ledger.js");
const { FinanceConflict, openEncryptedLedger } = require("../.test-build/finance/vault.js");
const { financeReminders, nextPayment, paymentDate, recordedPayments, recordPayment } = require("../.test-build/finance/schedules.js");
const { estimateDebtPayoff, monthlyDebtPayment } = require("../.test-build/finance/debt-payoff.js");

function entry(id, kind, amountCents, fields = {}) {
  return {
    id, kind, amountCents, title: id, date: "2026-12-01",
    accountId: "cash", categoryId: kind === "income" ? "paycheck" : "groceries", ...fields,
  };
}

test("USD entry and monthly totals preserve exact cents, including large totals", () => {
  assert.equal(parseCents("1250.10"), 125010);
  assert.equal(parseCents(".05"), 5);
  assert.equal(parseCents("90071992547409.91"), Number.MAX_SAFE_INTEGER);
  for (const invalid of ["", "0", "-12", "12.001", "1e4", "90071992547409.92"]) assert.equal(parseCents(invalid), null);
  const book = { ...createLedger(), transactions: [
    entry("December paycheck", "income", 125010),
    entry("December groceries", "expense", 4505),
    entry("January paycheck", "income", 25000, { date: "2027-01-01" }),
  ] };
  const month = monthlyActivity(book, "2026-12");
  assert.equal(formatMoney(month.income), "$1,250.10");
  assert.equal(formatMoney(month.expenses), "$45.05");
  assert.equal(formatMoney(month.net), "$1,205.05");
  assert.equal(formatMoney(monthlyActivity(book, "2027-01").net), "$250.00");
  assert.equal(formatMoney(-5n), "-$0.05");
  const large = monthlyActivity({ ...book, transactions: [
    entry("a", "income", Number.MAX_SAFE_INTEGER), entry("b", "income", 2),
  ] }, "2026-12");
  assert.equal(large.income, 9007199254740993n);
});

test("the Finance ledger validates account links, category types, dates and duplicate IDs", () => {
  const book = createLedger();
  const checked = (transactions) => readLedger({ ...book, transactions });
  assert.throws(() => checked([entry("unknown account", "expense", 10, { accountId: "missing" })]), /Invalid Finance transaction/);
  assert.throws(() => checked([entry("wrong category", "income", 10, { categoryId: "groceries" })]), /Invalid Finance transaction/);
  assert.throws(() => checked([entry("invalid date", "expense", 10, { date: "2026-02-30" })]), /Invalid Finance transaction/);
  assert.throws(() => checked([entry("same", "income", 10), entry("same", "expense", 5)]), /Duplicate Finance entry/);
});

test("an encrypted snapshot reopens and rejects stale writes and altered ciphertext", async () => {
  let current = null;
  const storage = {
    async write(expected, next) {
      if ((current?.revision ?? null) !== expected) throw new FinanceConflict();
      current = next;
    },
  };
  const key = randomBytes(32);
  const cipher = {
    async seal(plain) {
      const iv = randomBytes(12);
      const encrypt = createCipheriv("aes-256-gcm", key, iv);
      const data = Buffer.concat([encrypt.update(plain, "utf8"), encrypt.final()]);
      return Buffer.concat([iv, encrypt.getAuthTag(), data]).toString("base64");
    },
    async open(ciphertext) {
      const combined = Buffer.from(ciphertext, "base64");
      const decrypt = createDecipheriv("aes-256-gcm", key, combined.subarray(0, 12));
      decrypt.setAuthTag(combined.subarray(12, 28));
      return Buffer.concat([decrypt.update(combined.subarray(28)), decrypt.final()]).toString("utf8");
    },
  };
  const initial = await openEncryptedLedger(current, storage, cipher);
  const updated = await initial.save(0, { ...initial.snapshot.ledger, transactions: [entry("Café ☕", "expense", 250)] });
  assert.equal(updated.revision, 1);
  assert.equal(JSON.stringify(current).includes("Café"), false);
  assert.deepEqual((await openEncryptedLedger(current, storage, cipher)).snapshot, updated);
  await assert.rejects(initial.save(0, createLedger()), FinanceConflict);
  assert.deepEqual((await openEncryptedLedger(current, storage, cipher)).snapshot, updated);
  await assert.rejects(openEncryptedLedger({ ...current, revision: 2 }, storage, cipher), /saved version/);
  const tampered = Buffer.from(current.ciphertext, "base64");
  tampered[30] ^= 1;
  await assert.rejects(openEncryptedLedger({ ...current, ciphertext: tampered.toString("base64") }, storage, cipher));
});

function schedule(id, fields = {}) {
  const { date, ...bookEntry } = entry(id, "expense", 9905);
  return { ...bookEntry, firstDate: date, cadence: "monthly", paused: false, reminderDays: null, ...fields };
}

test("older ledgers reopen and recurring dates keep their original cadence across short months", () => {
  const legacy = { ...createLedger(), version: 1, transactions: [entry("old paycheck", "income", 125010)] };
  delete legacy.schedules;
  const converted = readLedger(legacy);
  assert.equal(converted.version, 3);
  assert.equal(converted.transactions[0].amountCents, 125010);
  assert.deepEqual(converted.schedules, []);
  const bill = schedule("month end", { firstDate: "2026-01-31" });
  assert.equal(paymentDate(bill, 1), "2026-02-28");
  assert.equal(paymentDate(bill, 2), "2026-03-31");
  assert.equal(paymentDate(schedule("annual", { firstDate: "2024-02-29", cadence: "yearly" }), 4), "2028-02-29");
  assert.equal(paymentDate(schedule("payroll", { firstDate: "2026-12-25", cadence: "biweekly" }), 1), "2027-01-08");
  assert.equal(paymentDate(schedule("weekly", { firstDate: "2026-12-28", cadence: "weekly" }), 1), "2027-01-04");
});

test("a payment records exactly once into monthly activity while preserving its due date and history", () => {
  const bill = schedule("bill", { firstDate: "2026-12-03" });
  const book = { ...createLedger(), schedules: [bill] };
  const paid = recordPayment(book, bill.id, "2026-12-03", "2026-12-01", "payment");
  assert.equal(paid.transactions[0].date, "2026-12-01");
  assert.deepEqual(paid.transactions[0].occurrence, { scheduleId: "bill", dueDate: "2026-12-03" });
  assert.equal(monthlyActivity(paid, "2026-12").expenses, 9905n);
  assert.equal(nextPayment(bill, recordedPayments(paid).get(bill.id)), "2027-01-03");
  assert.equal(recordPayment(paid, bill.id, "2026-12-03", "2026-12-01", "duplicate"), paid);
  assert.throws(() => recordPayment(paid, bill.id, "2027-02-03", "2026-12-01", "invalid"), /schedule changed/);
  assert.equal(nextPayment({ ...bill, paused: true }, recordedPayments(paid).get(bill.id)), null);
  assert.equal(nextPayment(bill, recordedPayments({ ...paid, transactions: [] }).get(bill.id)), "2026-12-03");
  assert.deepEqual(readLedger(paid), paid);
  assert.throws(() => readLedger({ ...paid, transactions: [paid.transactions[0], { ...paid.transactions[0], id: "duplicate" }] }),
    /already recorded/);
});

test("Finance reminders are generic, deduplicated and follow unpaid dates", () => {
  const internet = schedule("secret-internet-id", { title: "Private Internet", firstDate: "2026-12-03", reminderDays: 1 });
  const power = schedule("secret-power-id", { title: "Private Power", firstDate: "2026-12-03", reminderDays: 1 });
  const annual = schedule("secret-annual-id", { firstDate: "2027-08-15", reminderDays: 0, cadence: "yearly" });
  const now = new Date(2026, 11, 2, 8);
  const book = { ...createLedger(), schedules: [internet, power, annual] };
  const reminders = financeReminders(book, now);
  const notifyAt = new Date(2026, 11, 2, 9).getTime();
  assert.deepEqual(reminders[0], {
    id: String(notifyAt), at: notifyAt, title: "Finance reminder", label: "Open Limiqo to review what’s due.",
  });
  assert.equal(reminders.filter((item) => item.at === notifyAt).length, 1);
  assert.equal(reminders.at(-1).at, new Date(2027, 7, 15, 9).getTime());
  assert.ok(!JSON.stringify(reminders).includes("Private") && !JSON.stringify(reminders).includes("secret"));
  const paid = recordPayment(book, internet.id, "2026-12-03", "2026-12-02", "p");
  const changed = { ...paid, schedules: [internet, { ...power, paused: true }, annual] };
  assert.ok(!financeReminders(changed, now).some((item) => item.at === notifyAt));
});

test("snowball and avalanche apply minimums first and report exact payoff months and interest", () => {
  const debts = [
    { id: "small", name: "Small balance", balanceCents: 10000, aprBasisPoints: 0, minimumCents: 1000 },
    { id: "card", name: "High APR card", balanceCents: 20000, aprBasisPoints: 1200, minimumCents: 1000 },
  ];
  assert.equal(monthlyDebtPayment(debts, 8000), 10000n);
  assert.deepEqual(estimateDebtPayoff(debts, 8000, "2026-12-01", "snowball"), {
    months: 4, paidOffBy: "2027-04-01", interestCents: 501n, firstTarget: "Small balance",
  });
  assert.deepEqual(estimateDebtPayoff(debts, 8000, "2026-12-01", "avalanche"), {
    months: 4, paidOffBy: "2027-04-01", interestCents: 335n, firstTarget: "High APR card",
  });
  assert.equal(debts[1].balanceCents, 20000);
});

test("the calculator handles paid-off balances, 0% APR and payments that cannot repay the loan", () => {
  const debt = { id: "loan", name: "Loan", balanceCents: 10000, aprBasisPoints: 0, minimumCents: 5000 };
  const settled = { ...debt, id: "closed", balanceCents: 0, minimumCents: 2000 };
  assert.equal(monthlyDebtPayment([debt, settled], 0), 5000n);
  assert.deepEqual(estimateDebtPayoff([debt, settled], 0, "2026-12-01", "avalanche"), {
    months: 2, paidOffBy: "2027-02-01", interestCents: 0n, firstTarget: "Loan",
  });
  const insufficient = estimateDebtPayoff([{ ...debt, aprBasisPoints: 12000, minimumCents: 500 }], 0, "2026-12-01", "avalanche");
  assert.equal(insufficient.paidOffBy, null);
  assert.equal(insufficient.interestCents, null);
  assert.equal(estimateDebtPayoff([{ ...debt, minimumCents: 0 }], 0, "2026-12-01", "snowball").paidOffBy, null);
});

test("Finance migrates earlier schedules and validates protected debt amounts and APR", () => {
  const earlier = { ...createLedger(), version: 2, schedules: [schedule("Test payment")] };
  delete earlier.debts;
  delete earlier.extraPaymentCents;
  const converted = readLedger(earlier);
  assert.deepEqual(converted.schedules, earlier.schedules);
  assert.deepEqual(converted.debts, []);
  assert.equal(converted.extraPaymentCents, 0);
  const debt = { id: "zero", name: "Zero", balanceCents: 0, minimumCents: 0, aprBasisPoints: 0 };
  assert.deepEqual(readLedger({ ...converted, debts: [debt], extraPaymentCents: 15000 }).debts, [debt]);
  assert.throws(() => readLedger({ ...converted, debts: [{ ...debt, aprBasisPoints: -1 }] }), /Invalid debt details/);
  assert.throws(() => readLedger({ ...converted, extraPaymentCents: 0.01 }), /Invalid debt details/);
});
