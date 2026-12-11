import { provisionReminderCronToken } from "../server/reminder-cron-token";

async function scanReminders(origin = "https://workflow.abdom.me") {
  const token = provisionReminderCronToken();

  const response = await fetch(new URL("/api/internal/reminders/scan", origin), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    redirect: "error",
    signal: AbortSignal.timeout(90_000),
  });
  if (!response.ok) throw new Error(`WorkflowY reminder scan returned HTTP ${response.status}.`);
  const { ok, notificationsCreated, deliveries } = await response.json() as { ok: boolean; notificationsCreated: number; deliveries: { ok: boolean }[] };
  if (!ok) throw new Error("WorkflowY did not confirm the reminder scan.");
  console.log(JSON.stringify({
    notificationsCreated,
    accepted: deliveries.filter((delivery) => delivery.ok).length,
    failed: deliveries.filter((delivery) => !delivery.ok).length,
  }));
}

if (require.main === module) {
  scanReminders().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

export { scanReminders };
