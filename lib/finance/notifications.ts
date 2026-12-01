import { syncFinanceDeviceReminders } from "../device-reminders";
import { hasFinanceVault, openFinanceVault } from "./local";
import { financeReminders } from "./schedules";
import type { FinanceSnapshot } from "./vault";

let latestRevision = -1;

export async function syncFinanceReminderSnapshot(snapshot: FinanceSnapshot) {
  if (snapshot.revision < latestRevision) return;
  latestRevision = snapshot.revision;
  await syncFinanceDeviceReminders(financeReminders(snapshot.ledger, new Date()));
}

export async function refreshFinanceReminders() {
  if (await hasFinanceVault()) {
    const { snapshot } = await openFinanceVault();
    await syncFinanceReminderSnapshot(snapshot);
  }
}
