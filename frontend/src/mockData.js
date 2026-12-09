// Sample data used until the backend endpoints are ready.
// The fields match the database tables (Website, Check, Outage) in server/prisma/schema.prisma.
//
// Each site is checked every 5 minutes over the last 24 hours. Outages are defined as
// time windows, and every check inside a window is "down", so checks, outages and
// uptime % always agree with each other.

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const CHECK_INTERVAL = 5 * MINUTE;

const SITES = [
  {
    name: "Company Website",
    url: "https://www.example.com/",
    baseResponseMs: 180,
    outages: [], // no outages: 100% uptime
  },
  {
    name: "Online Store",
    url: "https://shop.example.com/",
    baseResponseMs: 320,
    // Two outages, both recovered. Times are "how long ago" it started and ended.
    outages: [
      { startedAgo: 20 * HOUR, endedAgo: 19 * HOUR + 35 * MINUTE },
      { startedAgo: 6 * HOUR, endedAgo: 5 * HOUR + 50 * MINUTE },
    ],
  },
  {
    name: "Payments API",
    url: "https://api.example.com/health",
    baseResponseMs: 95,
    // One recovered outage, and one still ongoing (endedAgo: null), so it is DOWN now.
    outages: [
      { startedAgo: 14 * HOUR, endedAgo: 13 * HOUR + 40 * MINUTE },
      { startedAgo: 25 * MINUTE, endedAgo: null },
    ],
  },
  {
    name: "New Blog",
    url: "https://blog.example.com/",
    baseResponseMs: 250,
    outages: [],
    notCheckedYet: true, // just added: PENDING, no checks
  },
];

// Small predictable "random" numbers, so the sample data looks the same on every load.
function seededRandom(seed) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return value / 2147483647;
  };
}

export function createMockData(now = Date.now()) {
  const websites = [];
  const checks = [];
  const outages = [];
  let checkId = 1;
  let outageId = 1;

  SITES.forEach((site, index) => {
    const websiteId = index + 1;
    const random = seededRandom(websiteId * 9973);

    const siteOutages = site.outages.map((o) => ({
      startedAt: now - o.startedAgo,
      endedAt: o.endedAgo === null ? null : now - o.endedAgo,
    }));

    const isDownAt = (time) =>
      siteOutages.some((o) => time >= o.startedAt && (o.endedAt === null || time < o.endedAt));

    // Checks from 24 hours ago up to now, oldest first.
    let lastCheckedAt = null;
    if (!site.notCheckedYet) {
      for (let time = now - 24 * HOUR + CHECK_INTERVAL; time <= now; time += CHECK_INTERVAL) {
        const down = isDownAt(time);
        checks.push({
          id: checkId++,
          websiteId,
          isUp: !down,
          statusCode: down ? 503 : 200,
          responseTimeMs: down ? null : Math.round(site.baseResponseMs * (0.7 + random() * 0.8)),
          error: down ? "HTTP 503 Service Unavailable" : null,
          checkedAt: new Date(time).toISOString(),
        });
        lastCheckedAt = time;
      }
    }

    for (const o of siteOutages) {
      outages.push({
        id: outageId++,
        websiteId,
        startedAt: new Date(o.startedAt).toISOString(),
        endedAt: o.endedAt === null ? null : new Date(o.endedAt).toISOString(),
        durationSeconds: o.endedAt === null ? null : Math.round((o.endedAt - o.startedAt) / 1000),
      });
    }

    let currentStatus = "UNKNOWN";
    if (!site.notCheckedYet) currentStatus = isDownAt(now) ? "DOWN" : "UP";

    websites.push({
      id: websiteId,
      name: site.name,
      url: site.url,
      isActive: true,
      currentStatus,
      lastCheckedAt: lastCheckedAt === null ? null : new Date(lastCheckedAt).toISOString(),
      createdAt: new Date(now - 30 * 24 * HOUR).toISOString(),
    });
  });

  return { websites, checks, outages };
}
