// Small helpers that turn raw values into text for display.

const EMPTY = "—";

// "9 Dec 2026, 14:05" in the user's own time zone. Empty values show a dash.
export function formatDateTime(isoString) {
  if (!isoString) return EMPTY;
  return new Date(isoString).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// 45 → "45s", 754 → "12m 34s", 4320 → "1h 12m", 183600 → "2d 3h".
// Shows the two largest units, which is precise enough for outages.
export function formatDuration(totalSeconds) {
  if (totalSeconds === null || totalSeconds === undefined) return EMPTY;
  const seconds = Math.max(0, Math.round(totalSeconds));

  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${secs}s`;
  return `${secs}s`;
}

// Seconds between two times; the end defaults to now (for ongoing outages).
export function secondsBetween(startIso, endIso = null) {
  const end = endIso ? new Date(endIso) : new Date();
  return (end - new Date(startIso)) / 1000;
}

// 99.3125 → "99.31%". null (no checks yet) → dash.
export function formatPercent(value) {
  if (value === null || value === undefined) return EMPTY;
  return `${value.toFixed(2)}%`;
}

// 245 → "245 ms". null (no response, e.g. the site was down) → dash.
export function formatMs(value) {
  if (value === null || value === undefined) return EMPTY;
  return `${value} ms`;
}

// "14:05:09" in the user's own time zone (a Date object).
export function formatTime(date) {
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}
