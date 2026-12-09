// Slack alerts, sent through a Slack Incoming Webhook (a secret URL that posts into one channel).
// Uses Node's built-in fetch, so no Slack package is needed.
//
// Sending an alert never throws: if Slack is slow, down, or rejects the message, the failure is
// logged and the worker carries on checking. (The outage is still saved in the database.)

const SEND_TIMEOUT_MS = 5000;

// Slack treats &, < and > as control characters in message text, so a website named
// "<!channel>" could otherwise ping the whole channel. Escaping them shows the text as typed.
export function escapeSlackText(text) {
  return String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

// 750 → "12m 30s", 4000 → "1h 6m 40s", 42 → "42s"
export function formatDuration(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

// "2026-12-09 12:00 UTC". UTC, because the worker can't know which time zone the readers are in.
function formatUtc(date) {
  const iso = new Date(date).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

// The two messages. Slack's webhook takes JSON with a "text" field; *bold* and <url> are Slack markup.
export function buildDownMessage({ website, result, outage }) {
  return {
    text:
      `:red_circle: *${escapeSlackText(website.name)} is DOWN*\n` +
      `${escapeSlackText(website.url)}\n` +
      `${escapeSlackText(result.error ?? "No response")}\n` +
      `Since ${formatUtc(outage.startedAt)}`,
  };
}

export function buildRecoveredMessage({ website, outage }) {
  return {
    text:
      `:large_green_circle: *${escapeSlackText(website.name)} recovered*\n` +
      `${escapeSlackText(website.url)}\n` +
      `Down for *${formatDuration(outage.durationSeconds)}* ` +
      `(${formatUtc(outage.startedAt)} to ${formatUtc(outage.endedAt)})`,
  };
}

// Posts one message. Returns { ok: true } or { ok: false, error }; never throws.
export async function sendSlackMessage(webhookUrl, message, { timeoutMs = SEND_TIMEOUT_MS } = {}) {
  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.ok) {
      await response.body?.cancel();
      return { ok: true };
    }
    // Slack explains rejections in a short text body, e.g. "invalid_token" or "no_service".
    const reason = (await response.text()).slice(0, 100);
    return { ok: false, error: `Slack answered HTTP ${response.status}${reason ? `: ${reason}` : ""}` };
  } catch (err) {
    if (err.name === "TimeoutError") {
      return { ok: false, error: `Slack did not answer within ${timeoutMs / 1000} seconds` };
    }
    // fetch wraps the real network error (e.g. ECONNREFUSED, ENOTFOUND) in err.cause.
    return { ok: false, error: `Could not reach Slack (${err.cause?.code ?? err.cause?.message ?? err.message})` };
  }
}

// What the worker uses. With no webhook URL, alerts are off and notify() does nothing.
// The URL itself is never logged: anyone who has it can post into the channel.
export function createSlackNotifier({ webhookUrl, timeoutMs, logError = console.error } = {}) {
  const enabled = Boolean(webhookUrl);

  async function notify({ event, website, result, outage }) {
    if (!enabled) return { ok: false, skipped: true };

    let message;
    if (event === "went_down") message = buildDownMessage({ website, result, outage });
    else if (event === "recovered") message = buildRecoveredMessage({ website, outage });
    else return { ok: false, skipped: true };

    const sent = await sendSlackMessage(webhookUrl, message, { timeoutMs });
    if (!sent.ok) {
      const label = event === "went_down" ? "DOWN" : "RECOVERED";
      logError(`Slack alert failed for ${website.name} (${label}): ${sent.error}`);
    }
    return sent;
  }

  return { enabled, notify };
}
