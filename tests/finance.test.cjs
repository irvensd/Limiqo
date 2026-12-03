const assert = require("node:assert/strict");
const { createCipheriv, createDecipheriv, randomBytes } = require("node:crypto");
const { test } = require("node:test");
const { createLedger, formatMoney, monthlyActivity, parseCents, readLedger } = require("../.test-build/finance/ledger.js");
const { FinanceConflict, openEncryptedLedger } = require("../.test-build/finance/vault.js");
const { financeReminders, nextPayment, paymentDate, recordedPayments, recordPayment } = require("../.test-build/finance/schedules.js");
const { estimateDebtPayoff, monthlyDebtPayment } = require("../.test-build/finance/debt-payoff.js");
const { balancesAt, cashForecast, cashPositionAt, monthlyBudgets, netWorth } = require("../.test-build/finance/positions.js");
const { exportTransactions, previewTransactions } = require("../.test-build/finance/csv.js");
const { readFinanceBackup, writeFinanceBackup } = require("../.test-build/finance/backup.js");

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
  assert.equal(converted.version, 4);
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
  assert.throws(() => readLedger({ ...converted, debts: [{ ...debt, aprBasisPoints: -1 }] }), /Invalid Finance amount/);
  assert.throws(() => readLedger({ ...converted, extraPaymentCents: 0.01 }), /Invalid Finance amount/);
});

test("account snapshots exclude earlier activity and net worth counts assets and liabilities once", () => {
  const book = {
    ...createLedger(),
    accounts: [
      { id: "cash", name: "Cash", balance: { date: "2026-11-30", amountCents: 10000 } },
      { id: "investment", name: "Investment", cashFlow: false, balance: { date: "2026-12-01", amountCents: 20000 } },
      { id: "overdraft", name: "Overdraft", cashFlow: false, balance: { date: "2026-12-01", amountCents: -500 } },
    ],
    transactions: [
      entry("included in closing balance", "income", 2000, { date: "2026-11-30" }),
      entry("groceries", "expense", 2500),
      entry("future purchase", "expense", 700, { date: "2026-12-02" }),
    ],
    debts: [{ id: "loan", name: "Loan", balanceCents: 5000, aprBasisPoints: 400, minimumCents: 50 }],
    savingsGoals: [{ id: "emergency", name: "Emergency", targetCents: 10000, savedCents: 2000, emergency: true }],
  };
  const worth = netWorth(readLedger(book), "2026-12-01");
  assert.equal(worth.assets, 27500n);
  assert.equal(worth.liabilities, 5500n);
  assert.equal(worth.net, 22000n);
  assert.deepEqual(cashPositionAt(book, "2026-12-01"), { accountIds: new Set(["cash"]), balance: 7500n });
  assert.equal(monthlyActivity(book, "2026-12", "2026-12-01").expenses, 2500n);
  assert.equal(monthlyActivity(book, "2026-12").expenses, 3200n);
  assert.equal(balancesAt(book, "2026-12-02").get("cash"), 6800n);
  const old = readLedger({ ...book, version: 3 });
  assert.deepEqual(old.savingsGoals, []);
  assert.deepEqual(old.budgets, []);
  assert.deepEqual(old.accounts[0], { id: "cash", name: "Cash" });
  assert.deepEqual(old.debts, book.debts);
  assert.throws(() => readLedger({ ...book, budgets: [{ id: "paycheck", limitCents: 100 }] }), /Invalid expense budget/);
});

test("forecasts exclude paid occurrences, count overdue bills, and compare projected monthly limits", () => {
  const today = "2026-12-01";
  const book = {
    ...createLedger(),
    accounts: [
      { id: "cash", name: "Cash", balance: { date: "2026-11-30", amountCents: 10000 } },
      { id: "noncash", name: "Investment", cashFlow: false, balance: { date: today, amountCents: 20000 } },
    ],
    transactions: [
      entry("paid November bill", "expense", 1000, { date: "2026-11-02", occurrence: { scheduleId: "late", dueDate: "2026-11-02" } }),
      entry("groceries", "expense", 2500),
      entry("recorded December payment", "expense", 2000, { date: "2026-12-02", occurrence: { scheduleId: "planned", dueDate: "2026-12-02" } }),
      entry("future noncash sale", "income", 50000, { date: "2026-12-03", accountId: "noncash" }),
    ],
    schedules: [
      schedule("late", { firstDate: "2026-10-02", amountCents: 1000 }),
      schedule("planned", { firstDate: "2026-12-02", amountCents: 9000 }),
      schedule("upcoming", { firstDate: "2026-12-02", amountCents: 8000 }),
      schedule("paused", { amountCents: 990000, paused: true }),
      schedule("payday", { kind: "income", categoryId: "paycheck", firstDate: "2026-11-03", amountCents: 20000 }),
    ],
    budgets: [{ id: "groceries", limitCents: 12000 }],
  };
  const forecast = cashForecast(readLedger(book), today);
  assert.equal(forecast.starting, 7500n);
  assert.equal(forecast.projected, 15500n);
  assert.deepEqual(forecast.firstShortfall, { date: "2026-12-02", income: 0n, expenses: 11000n, balance: -4500n });
  assert.equal(forecast.timeline[0].expenses, 1000n);
  assert.deepEqual(monthlyBudgets(book, today), [{
    id: "groceries", limit: 12000n, spent: 2500n, projected: 14500n, remaining: 9500n, projectedRemaining: -2500n,
  }]);
});

test("CSV import previews duplicates and invalid rows and safely round-trips spreadsheet text", () => {
  let sequence = 0;
  const id = (prefix) => prefix + "-" + ++sequence;
  const book = createLedger();
  const raw = '\uFEFFdate,title,type,amount,account,category\r\n'
    + '2026-12-01,"Coffee, ""beans""\nand bread",expense,5.05,Checking,Groceries\r\n'
    + '2026-12-01,"Coffee, ""beans""\nand bread",EXPENSE,5.05,checking,groceries\r\n'
    + '2026-02-30,Invalid,expense,15,Cash,Groceries\r\n'
    + '2026-12-01,=1+1,income,10.00,Checking,Freelance\r\n';
  const preview = previewTransactions(raw, book, id);
  assert.equal(preview.newAccounts, 1);
  assert.equal(preview.newCategories, 1);
  assert.equal(preview.income, 1000n);
  assert.equal(preview.expenses, 505n);
  assert.equal(preview.duplicates, 1);
  assert.equal(preview.errors[0].row, 4);
  const ledger = readLedger({ ...book, ...preview });
  const exported = exportTransactions(ledger);
  assert.match(exported, /"'=1\+1"/);
  assert.equal(previewTransactions(exported, ledger, id).duplicates, 2);
  const fresh = previewTransactions(exported, book, id);
  assert.deepEqual(fresh.transactions.map((item) => [item.id, item.title, item.amountCents]), ledger.transactions.map((item) => [item.id, item.title, item.amountCents]));
  assert.throws(() => previewTransactions(raw + '2026-12-01,"unfinished', book, id), /inside a quoted field/);
});

test("an authenticated Finance backup restores every section and rejects changed totals", async () => {
  const cipher = {
    salt: "ab".repeat(16),
    async encrypt(payload) { return Buffer.from(payload).toString("base64"); },
    async decrypt(ciphertext) { return Buffer.from(ciphertext, "base64").toString(); },
  };
  const date = "2026-12-01";
  const book = readLedger({
    ...createLedger(),
    accounts: [{ id: "cash", name: "Checking", balance: { date: "2026-11-30", amountCents: 10000 } }],
    transactions: [entry("expense", "expense", 250)],
    savingsGoals: [{ id: "fund", name: "Emergency fund", savedCents: 750, targetCents: 20000, emergency: true }],
    budgets: [{ id: "groceries", limitCents: 750 }],
    schedules: [schedule("bills")],
    debts: [{ id: "card", name: "Card", balanceCents: 1000, aprBasisPoints: 1010, minimumCents: 100 }],
    extraPaymentCents: 50,
  });
  const backup = await writeFinanceBackup(book, date, cipher);
  const restored = await readFinanceBackup(backup, async () => cipher);
  assert.deepEqual(restored.ledger, book);
  assert.equal(restored.totals.expenses, "250");
  assert.equal(restored.totals.netWorth, "8750");
  assert.equal(restored.totals.savings, "750");
  assert.equal(restored.totals.budgetsLimit, "750");
  const envelope = JSON.parse(backup);
  const payload = JSON.parse(await cipher.decrypt(envelope.ciphertext));
  payload.totals.income = "5";
  envelope.ciphertext = await cipher.encrypt(JSON.stringify(payload));
  await assert.rejects(readFinanceBackup(JSON.stringify(envelope), async () => cipher), /totals didn’t match/);
});
