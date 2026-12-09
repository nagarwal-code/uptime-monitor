// Entry point for the background worker: checks every active website on a schedule.
// Start with `npm run worker` (or `npm run worker:dev` to restart on file changes).
import cron from "node-cron";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { createSlackNotifier, formatDuration } from "../notifications/slack.js";
import { runChecks } from "./monitor.js";
import { createRunner } from "./runner.js";

if (!cron.validate(config.checkIntervalCron)) {
  console.error(`CHECK_INTERVAL_CRON is not a valid cron schedule: "${config.checkIntervalCron}"`);
  process.exit(1);
}

const time = () => new Date().toISOString();

const slack = createSlackNotifier({ webhookUrl: config.slackWebhookUrl });

async function monitorOnce() {
  const startedAt = Date.now();
  const summary = await runChecks({ timeoutMs: config.checkTimeoutMs });
  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);

  console.log(
    `[${time()}] Checked ${summary.checked} website(s): ${summary.up} up, ${summary.down} down` +
      (summary.failed ? `, ${summary.failed} failed to save` : "") +
      ` (${seconds}s)`,
  );

  // Status changes: log each one and send a Slack alert for it. The alerts are sent together,
  // and the run waits for them, so a clean shutdown doesn't cut an alert off halfway.
  const alerts = [];
  for (const change of summary.events) {
    const { event, website, result, outage } = change;
    if (event === "went_down") {
      console.log(`[${time()}] DOWN: ${website.name} (${website.url}): ${result.error}`);
    } else if (event === "recovered") {
      console.log(`[${time()}] RECOVERED: ${website.name} (${website.url}) after ${formatDuration(outage.durationSeconds)}`);
    }
    alerts.push(slack.notify(change));
  }
  await Promise.all(alerts); // notify() never throws
}

const runner = createRunner(monitorOnce);

console.log(
  `Worker started: schedule "${config.checkIntervalCron}", timeout ${config.checkTimeoutMs} ms (${config.nodeEnv})`,
);
console.log(slack.enabled ? "Slack alerts: on" : "Slack alerts: off (SLACK_WEBHOOK_URL is empty)");

// Check straight away instead of waiting for the first scheduled time, then on the schedule.
runner.run();
const task = cron.schedule(config.checkIntervalCron, () => runner.run());

// Stop cleanly when Docker or Ctrl+C asks the process to exit:
// no new runs, let the current one finish saving, then close the database connection.
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    console.log(`${signal} received, finishing the current run and shutting down`);
    await task.stop();
    await runner.idle();
    await prisma.$disconnect();
    process.exit(0);
  });
}
