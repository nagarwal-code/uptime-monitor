// All communication with the backend goes through this file.
// Components call these functions and never use fetch or mock data directly,
// so switching to the real backend only means changing USE_MOCK_DATA below.
import { createMockData } from "./mockData.js";

// true: use sample data kept in memory (to try the frontend without the backend).
// false: call the real API at /api/... (Vite forwards it to the backend on port 4000).
export const USE_MOCK_DATA = false;

const UPTIME_WINDOW_MS = 24 * 60 * 60 * 1000;

// An error from the API, with the HTTP status and any per-field messages
// (e.g. { url: ["URL must start with http:// or https://"] }).
export class ApiError extends Error {
  constructor(message, status, details = {}) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// ---------------------------------------------------------------------------
// Real backend
// ---------------------------------------------------------------------------

async function request(method, path, body) {
  const options = { method, headers: {} };
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new ApiError("Cannot reach the server. Is the backend running?", 0);
  }

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new ApiError(data?.error ?? `Request failed (${response.status})`, response.status, data?.details);
  }
  return data;
}

const realApi = {
  getWebsites: () => request("GET", "/api/websites"),
  addWebsite: (website) => request("POST", "/api/websites", website),
  getChecks: (websiteId, limit = 50) => request("GET", `/api/websites/${websiteId}/checks?limit=${limit}`),
  getOutages: (websiteId) => request("GET", `/api/websites/${websiteId}/outages`),
};

// ---------------------------------------------------------------------------
// Mock backend: behaves like the real API, using data kept in memory.
// Changes (added websites) are lost when the page reloads.
// ---------------------------------------------------------------------------

const db = createMockData();

// Pretend the request takes a moment, like a real network call.
const delay = (ms = 200) => new Promise((resolve) => setTimeout(resolve, ms));

// Return copies, so components can never change the stored data by accident.
const copy = (value) => structuredClone(value);

const newestFirst = (field) => (a, b) => new Date(b[field]) - new Date(a[field]);

// Uptime % over the last 24 hours: up checks ÷ all checks. null when there are no checks yet.
function uptimePercent(websiteId) {
  const since = Date.now() - UPTIME_WINDOW_MS;
  const recent = db.checks.filter((c) => c.websiteId === websiteId && new Date(c.checkedAt) >= since);
  if (recent.length === 0) return null;
  const up = recent.filter((c) => c.isUp).length;
  return Math.round((up / recent.length) * 10000) / 100;
}

function findWebsite(websiteId) {
  const website = db.websites.find((w) => w.id === Number(websiteId));
  if (!website) throw new ApiError("Website not found", 404);
  return website;
}

// Same rules and messages as the backend (server/src/api/validation.js).
function validateWebsite({ name, url } = {}) {
  const details = {};
  const cleanName = typeof name === "string" ? name.trim() : "";
  const cleanUrl = typeof url === "string" ? url.trim() : "";
  let normalizedUrl = null;

  if (!cleanName) details.name = ["Name is required"];
  else if (cleanName.length > 100) details.name = ["Name must be at most 100 characters"];

  if (!cleanUrl) {
    details.url = ["URL is required"];
  } else {
    try {
      const parsed = new URL(cleanUrl);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        details.url = ["URL must start with http:// or https://"];
      } else if (parsed.username || parsed.password) {
        details.url = ["URL must not contain a username or password"];
      } else {
        normalizedUrl = parsed.href;
      }
    } catch {
      details.url = ["URL must be a valid address, e.g. https://example.com"];
    }
  }

  if (Object.keys(details).length > 0) throw new ApiError("Validation failed", 400, details);
  return { name: cleanName, url: normalizedUrl };
}

const mockApi = {
  async getWebsites() {
    await delay();
    return copy(db.websites.map((w) => ({ ...w, uptimePercent: uptimePercent(w.id) })));
  },

  async addWebsite(input) {
    await delay();
    const { name, url } = validateWebsite(input);
    if (db.websites.some((w) => w.url === url)) {
      throw new ApiError("A website with this URL is already being monitored", 409);
    }

    const website = {
      id: Math.max(0, ...db.websites.map((w) => w.id)) + 1,
      name,
      url,
      isActive: true,
      currentStatus: "UNKNOWN",
      lastCheckedAt: null,
      createdAt: new Date().toISOString(),
    };
    db.websites.push(website);
    return copy(website);
  },

  async getChecks(websiteId, limit = 50) {
    await delay();
    findWebsite(websiteId);
    const checks = db.checks
      .filter((c) => c.websiteId === Number(websiteId))
      .sort(newestFirst("checkedAt"))
      .slice(0, limit);
    return copy(checks);
  },

  async getOutages(websiteId) {
    await delay();
    findWebsite(websiteId);
    const outages = db.outages
      .filter((o) => o.websiteId === Number(websiteId))
      .sort(newestFirst("startedAt"));
    return copy(outages);
  },
};

export const api = USE_MOCK_DATA ? mockApi : realApi;
