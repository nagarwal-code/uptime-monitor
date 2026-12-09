// Tests for the Slack alert messages and sender, against a fake Slack server.
import { describe, test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import {
  buildDownMessage,
  buildRecoveredMessage,
  createSlackNotifier,
  escapeSlackText,
  formatDuration,
  sendSlackMessage,
} from "../src/notifications/slack.js";
import { startFakeSlack } from "./helpers/fake-slack.js";

const website = { id: 1, name: "Shop", url: "https://shop.example.com/" };
const startedAt = new Date("2026-12-09T12:00:00Z");
const endedAt = new Date("2026-12-09T12:12:30Z");
const downEvent = {
  event: "went_down",
  website,
  result: { isUp: false, error: "HTTP 503 Service Unavailable" },
  outage: { startedAt, endedAt: null, durationSeconds: null },
};
const recoveredEvent = {
  event: "recovered",
  website,
  result: { isUp: true, statusCode: 200 },
  outage: { startedAt, endedAt, durationSeconds: 750 },
};

describe("messages", () => {
  test("down message names the site, its URL, the error and the start time", () => {
    assert.equal(
      buildDownMessage(downEvent).text,
      ":red_circle: *Shop is DOWN*\nhttps://shop.example.com/\nHTTP 503 Service Unavailable\nSince 2026-12-09 12:00 UTC",
    );
  });

  test("recovery message gives the outage duration and times", () => {
    assert.equal(
      buildRecoveredMessage(recoveredEvent).text,
      ":large_green_circle: *Shop recovered*\nhttps://shop.example.com/\n" +
        "Down for *12m 30s* (2026-12-09 12:00 UTC to 2026-12-09 12:12 UTC)",
    );
  });

  test("Slack control characters in names are escaped", () => {
    assert.equal(escapeSlackText("<!channel> & <@U123>"), "&lt;!channel&gt; &amp; &lt;@U123&gt;");
    const text = buildDownMessage({ ...downEvent, website: { ...website, name: "<!channel> Shop" } }).text;
    assert.match(text, /\*&lt;!channel&gt; Shop is DOWN\*/);
    assert.doesNotMatch(text, /<!channel>/);
  });

  test("durations", () => {
    assert.equal(formatDuration(42), "42s");
    assert.equal(formatDuration(750), "12m 30s");
    assert.equal(formatDuration(4000), "1h 6m 40s");
    assert.equal(formatDuration(0), "0s");
  });
});

describe("sending", () => {
  let slack;
  before(async () => (slack = await startFakeSlack()));
  after(async () => slack.stop());
  beforeEach(() => {
    slack.messages.length = 0;
    slack.reply = { status: 200, body: "ok" };
  });

  test("posts the message as JSON", async () => {
    assert.deepEqual(await sendSlackMessage(slack.url, { text: "hello" }), { ok: true });
    assert.equal(slack.messages.length, 1);
    assert.equal(slack.messages[0].method, "POST");
    assert.equal(slack.messages[0].contentType, "application/json");
    assert.deepEqual(slack.messages[0].body, { text: "hello" });
  });

  test("a rejected message is reported, not thrown", async () => {
    slack.reply = { status: 404, body: "no_service" };
    assert.deepEqual(await sendSlackMessage(slack.url, { text: "hi" }), {
      ok: false,
      error: "Slack answered HTTP 404: no_service",
    });
  });

  test("a slow Slack times out", async () => {
    slack.reply = { delayMs: 1000 };
    assert.deepEqual(await sendSlackMessage(slack.url, { text: "hi" }, { timeoutMs: 200 }), {
      ok: false,
      error: "Slack did not answer within 0.2 seconds",
    });
  });

  test("an unreachable Slack is reported, not thrown", async () => {
    // A port that was free a moment ago: nothing is listening there now.
    const closed = createServer();
    await new Promise((resolve) => closed.listen(0, "127.0.0.1", resolve));
    const port = closed.address().port;
    await new Promise((resolve) => closed.close(resolve));

    const result = await sendSlackMessage(`http://127.0.0.1:${port}/`, { text: "hi" });
    assert.equal(result.ok, false);
    assert.match(result.error, /^Could not reach Slack \(ECONNREFUSED\)$/);
  });

  test("notifier sends down and recovery alerts", async () => {
    const notifier = createSlackNotifier({ webhookUrl: slack.url });
    assert.equal(notifier.enabled, true);
    await notifier.notify(downEvent);
    await notifier.notify(recoveredEvent);
    assert.deepEqual(
      slack.messages.map((m) => m.body.text.split("\n")[0]),
      [":red_circle: *Shop is DOWN*", ":large_green_circle: *Shop recovered*"],
    );
  });

  test("notifier logs a failed alert without the webhook URL", async () => {
    slack.reply = { status: 500, body: "" };
    const errors = [];
    const notifier = createSlackNotifier({ webhookUrl: slack.url, logError: (m) => errors.push(m) });
    await notifier.notify(downEvent);
    assert.deepEqual(errors, ["Slack alert failed for Shop (DOWN): Slack answered HTTP 500"]);
    assert.ok(!errors[0].includes(slack.url));
  });

  test("with no webhook URL, alerts are off and nothing is sent", async () => {
    const notifier = createSlackNotifier({ webhookUrl: null });
    assert.equal(notifier.enabled, false);
    assert.deepEqual(await notifier.notify(downEvent), { ok: false, skipped: true });
    assert.equal(slack.messages.length, 0);
  });
});
