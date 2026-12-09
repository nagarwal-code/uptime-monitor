// Tests for the /api/websites endpoints, run against the test database.
import { describe, test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startServer, stopServer, resetDatabase, request, prisma } from "./helpers/api.js";

before(startServer);
after(stopServer);
beforeEach(resetDatabase);

describe("POST /api/websites", () => {
  test("creates a website and returns it with 201", async () => {
    const res = await request("POST", "/api/websites", { name: "Example", url: "https://example.com" });

    assert.equal(res.status, 201);
    assert.equal(res.body.id, 1);
    assert.equal(res.body.name, "Example");
    assert.equal(res.body.url, "https://example.com/");
    assert.equal(res.body.isActive, true);
    assert.equal(res.body.currentStatus, "UNKNOWN");
    assert.equal(res.body.lastCheckedAt, null);
    assert.ok(Date.parse(res.body.createdAt), "createdAt is a date");

    // It really was saved in the database.
    const saved = await prisma.website.findUnique({ where: { id: res.body.id } });
    assert.equal(saved.url, "https://example.com/");
  });

  test("accepts http URLs and trims spaces", async () => {
    const res = await request("POST", "/api/websites", { name: "  Example  ", url: "  http://example.org/status  " });

    assert.equal(res.status, 201);
    assert.equal(res.body.name, "Example");
    assert.equal(res.body.url, "http://example.org/status");
  });

  describe("returns 400 for missing or blank fields", () => {
    const cases = [
      ["both missing", {}, { name: ["Name is required"], url: ["URL is required"] }],
      ["name missing", { url: "https://a.com" }, { name: ["Name is required"] }],
      ["url missing", { name: "A" }, { url: ["URL is required"] }],
      ["both blank", { name: "   ", url: "" }, { name: ["Name is required"], url: ["URL is required"] }],
      ["wrong types", { name: 42, url: true }, { name: ["Name must be text"], url: ["URL must be text"] }],
    ];

    for (const [label, body, details] of cases) {
      test(label, async () => {
        const res = await request("POST", "/api/websites", body);
        assert.equal(res.status, 400);
        assert.deepEqual(res.body, { error: "Validation failed", details });
      });
    }

    test("no body at all", async () => {
      const res = await request("POST", "/api/websites");
      assert.equal(res.status, 400);
      assert.deepEqual(Object.keys(res.body.details).sort(), ["name", "url"]);
    });

    test("body is not an object", async () => {
      const res = await request("POST", "/api/websites", []);
      assert.equal(res.status, 400);
      assert.deepEqual(res.body.details, { body: ["Request body must be a JSON object with name and url"] });
    });

    test("name longer than 100 characters", async () => {
      const res = await request("POST", "/api/websites", { name: "x".repeat(101), url: "https://a.com" });
      assert.equal(res.status, 400);
      assert.deepEqual(res.body.details, { name: ["Name must be at most 100 characters"] });
    });

    test("invalid JSON", async () => {
      const res = await request("POST", "/api/websites", "{bad");
      assert.equal(res.status, 400);
      assert.deepEqual(res.body, { error: "Request body is not valid JSON" });
    });
  });

  describe("returns 400 for invalid URLs", () => {
    const cases = [
      ["not a URL", "not a url", "URL must be a valid address, e.g. https://example.com"],
      ["no scheme", "example.com", "URL must be a valid address, e.g. https://example.com"],
      ["ftp scheme", "ftp://example.com", "URL must start with http:// or https://"],
      ["javascript scheme", "javascript:alert(1)", "URL must start with http:// or https://"],
      ["username and password", "https://user:pass@example.com", "URL must not contain a username or password"],
    ];

    for (const [label, url, message] of cases) {
      test(label, async () => {
        const res = await request("POST", "/api/websites", { name: "A", url });
        assert.equal(res.status, 400);
        assert.deepEqual(res.body.details, { url: [message] });
      });
    }

    test("nothing is saved", async () => {
      await request("POST", "/api/websites", { name: "A", url: "ftp://example.com" });
      assert.equal(await prisma.website.count(), 0);
    });
  });

  describe("returns 409 for duplicate URLs", () => {
    test("same URL twice", async () => {
      await request("POST", "/api/websites", { name: "First", url: "https://example.com" });
      const res = await request("POST", "/api/websites", { name: "Second", url: "https://example.com" });

      assert.equal(res.status, 409);
      assert.deepEqual(res.body, {
        error: "A website with this URL is already being monitored",
        url: "https://example.com/",
      });
    });

    test("same URL written differently", async () => {
      await request("POST", "/api/websites", { name: "First", url: "https://example.com" });
      const res = await request("POST", "/api/websites", { name: "Second", url: "HTTPS://EXAMPLE.com/" });
      assert.equal(res.status, 409);
    });

    test("identical requests at the same moment save only one website", async () => {
      const body = { name: "Race", url: "https://race.example.com" };
      const results = await Promise.all(
        Array.from({ length: 5 }, () => request("POST", "/api/websites", body)),
      );
      const statuses = results.map((r) => r.status).sort();

      assert.deepEqual(statuses, [201, 409, 409, 409, 409]);
      assert.equal(await prisma.website.count(), 1);
    });
  });
});

describe("GET /api/websites", () => {
  const HOUR = 60 * 60 * 1000;
  const hoursAgo = (h) => new Date(Date.now() - h * HOUR);

  // Adds checks for a website: one per entry in `results` (true = up, false = down).
  async function addChecks(websiteId, results, checkedAt = hoursAgo(1)) {
    await prisma.check.createMany({
      data: results.map((isUp) => ({ websiteId, isUp, checkedAt, statusCode: isUp ? 200 : 503 })),
    });
  }

  test("returns an empty list when no websites exist", async () => {
    const res = await request("GET", "/api/websites");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, []);
  });

  test("returns every website with its fields and uptimePercent, oldest first", async () => {
    const a = await prisma.website.create({ data: { name: "A", url: "https://a.example.com/", currentStatus: "UP" } });
    const b = await prisma.website.create({ data: { name: "B", url: "https://b.example.com/", currentStatus: "DOWN" } });
    await addChecks(a.id, [true, true, true, false]); // 3 of 4 up
    await addChecks(b.id, [false]);

    const res = await request("GET", "/api/websites");

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.map((w) => w.name), ["A", "B"]);
    assert.equal(res.body[0].currentStatus, "UP");
    assert.equal(res.body[0].uptimePercent, 75);
    assert.equal(res.body[1].currentStatus, "DOWN");
    assert.equal(res.body[1].uptimePercent, 0);
    for (const field of ["id", "name", "url", "isActive", "currentStatus", "lastCheckedAt", "createdAt", "updatedAt"]) {
      assert.ok(field in res.body[0], `has ${field}`);
    }
  });

  test("uptimePercent is null for a website with no checks", async () => {
    await prisma.website.create({ data: { name: "New", url: "https://new.example.com/" } });

    const res = await request("GET", "/api/websites");

    assert.equal(res.body[0].currentStatus, "UNKNOWN");
    assert.equal(res.body[0].uptimePercent, null);
  });

  test("only counts checks from the last 24 hours", async () => {
    const site = await prisma.website.create({ data: { name: "A", url: "https://a.example.com/" } });
    await addChecks(site.id, [true], hoursAgo(23)); // inside the window
    await addChecks(site.id, [false, false, false], hoursAgo(25)); // too old, ignored

    const res = await request("GET", "/api/websites");
    assert.equal(res.body[0].uptimePercent, 100);
  });

  test("null when all checks are older than 24 hours", async () => {
    const site = await prisma.website.create({ data: { name: "A", url: "https://a.example.com/" } });
    await addChecks(site.id, [true, false], hoursAgo(30));

    const res = await request("GET", "/api/websites");
    assert.equal(res.body[0].uptimePercent, null);
  });

  test("rounds to two decimals", async () => {
    const site = await prisma.website.create({ data: { name: "A", url: "https://a.example.com/" } });
    await addChecks(site.id, [true, true, false]); // 2 of 3 = 66.666…

    const res = await request("GET", "/api/websites");
    assert.equal(res.body[0].uptimePercent, 66.67);
  });

  test("checks of one website don't affect another", async () => {
    const a = await prisma.website.create({ data: { name: "A", url: "https://a.example.com/" } });
    const b = await prisma.website.create({ data: { name: "B", url: "https://b.example.com/" } });
    await addChecks(a.id, [true, true]);
    await addChecks(b.id, [false, false, false, true]);

    const res = await request("GET", "/api/websites");
    assert.deepEqual(res.body.map((w) => w.uptimePercent), [100, 25]);
  });
});

describe("GET /api/websites/:id", () => {
  const HOUR = 60 * 60 * 1000;
  const hoursAgo = (h) => new Date(Date.now() - h * HOUR);
  const createSite = (data = {}) =>
    prisma.website.create({ data: { name: "A", url: "https://a.example.com/", ...data } });

  test("returns the website with its stats", async () => {
    const site = await createSite({ currentStatus: "UP" });

    const res = await request("GET", `/api/websites/${site.id}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.id, site.id);
    assert.equal(res.body.name, "A");
    assert.equal(res.body.currentStatus, "UP");
    for (const field of ["uptimePercent", "uptimePercent7d", "averageResponseTimeMs", "ongoingOutage"]) {
      assert.ok(field in res.body, `has ${field}`);
    }
  });

  test("all stats are null for a website with no checks or outages", async () => {
    const site = await createSite();
    const res = await request("GET", `/api/websites/${site.id}`);

    assert.equal(res.body.uptimePercent, null);
    assert.equal(res.body.uptimePercent7d, null);
    assert.equal(res.body.averageResponseTimeMs, null);
    assert.equal(res.body.ongoingOutage, null);
  });

  test("uptime over 24 hours and 7 days use different windows", async () => {
    const site = await createSite();
    await prisma.check.createMany({
      data: [
        { websiteId: site.id, isUp: true, checkedAt: hoursAgo(1) },
        { websiteId: site.id, isUp: true, checkedAt: hoursAgo(2) },
        { websiteId: site.id, isUp: true, checkedAt: hoursAgo(3) },
        { websiteId: site.id, isUp: false, checkedAt: hoursAgo(3 * 24) }, // in 7 days, not in 24 hours
        { websiteId: site.id, isUp: false, checkedAt: hoursAgo(8 * 24) }, // too old for both
      ],
    });

    const res = await request("GET", `/api/websites/${site.id}`);

    assert.equal(res.body.uptimePercent, 100); // 3 of 3
    assert.equal(res.body.uptimePercent7d, 75); // 3 of 4
  });

  test("average response time: last 24 hours, only checks that got a response, rounded", async () => {
    const site = await createSite();
    await prisma.check.createMany({
      data: [
        { websiteId: site.id, isUp: true, responseTimeMs: 100, checkedAt: hoursAgo(1) },
        { websiteId: site.id, isUp: true, responseTimeMs: 201, checkedAt: hoursAgo(2) },
        { websiteId: site.id, isUp: false, responseTimeMs: null, checkedAt: hoursAgo(3) }, // timeout: ignored
        { websiteId: site.id, isUp: true, responseTimeMs: 5000, checkedAt: hoursAgo(30) }, // too old: ignored
      ],
    });

    const res = await request("GET", `/api/websites/${site.id}`);
    assert.equal(res.body.averageResponseTimeMs, 151); // (100 + 201) / 2 = 150.5
  });

  test("ongoingOutage is the outage that hasn't ended; ended outages are not included", async () => {
    const site = await createSite({ currentStatus: "DOWN" });
    await prisma.outage.create({
      data: { websiteId: site.id, startedAt: hoursAgo(5), endedAt: hoursAgo(4), durationSeconds: 3600 },
    });
    const ongoing = await prisma.outage.create({ data: { websiteId: site.id, startedAt: hoursAgo(1) } });

    const res = await request("GET", `/api/websites/${site.id}`);

    assert.equal(res.body.ongoingOutage.id, ongoing.id);
    assert.equal(res.body.ongoingOutage.endedAt, null);
  });

  test("ongoingOutage is null when every outage has ended", async () => {
    const site = await createSite();
    await prisma.outage.create({
      data: { websiteId: site.id, startedAt: hoursAgo(5), endedAt: hoursAgo(4), durationSeconds: 3600 },
    });

    const res = await request("GET", `/api/websites/${site.id}`);
    assert.equal(res.body.ongoingOutage, null);
  });

  test("returns 404 for a website that doesn't exist", async () => {
    const res = await request("GET", "/api/websites/999");
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: "Website not found" });
  });

  describe("returns 400 for an invalid id", () => {
    for (const id of ["abc", "0", "-1", "1.5", "1e3", "01", "2147483648"]) {
      test(JSON.stringify(id), async () => {
        const res = await request("GET", `/api/websites/${id}`);
        assert.equal(res.status, 400);
        assert.deepEqual(res.body, {
          error: "Validation failed",
          details: { id: ["Website id must be a positive whole number"] },
        });
      });
    }
  });
});

describe("GET /api/websites/:id/checks", () => {
  const MINUTE = 60 * 1000;
  const createSite = (url = "https://a.example.com/") => prisma.website.create({ data: { name: "A", url } });

  // Adds `count` checks, one per minute going back from now (index 0 = newest).
  async function addChecks(websiteId, count) {
    await prisma.check.createMany({
      data: Array.from({ length: count }, (_, i) => ({
        websiteId,
        isUp: i % 2 === 0,
        statusCode: i % 2 === 0 ? 200 : 503,
        responseTimeMs: i % 2 === 0 ? 100 + i : null,
        error: i % 2 === 0 ? null : "HTTP 503",
        checkedAt: new Date(Date.now() - i * MINUTE),
      })),
    });
  }

  test("returns the checks newest first, with all fields", async () => {
    const site = await createSite();
    await addChecks(site.id, 3);

    const res = await request("GET", `/api/websites/${site.id}/checks`);

    assert.equal(res.status, 200);
    assert.equal(res.body.length, 3);
    const times = res.body.map((c) => Date.parse(c.checkedAt));
    assert.deepEqual(times, [...times].sort((a, b) => b - a), "newest first");
    assert.deepEqual(Object.keys(res.body[0]).sort(), [
      "checkedAt", "error", "id", "isUp", "responseTimeMs", "statusCode", "websiteId",
    ]);
    assert.equal(res.body[1].isUp, false);
    assert.equal(res.body[1].responseTimeMs, null);
  });

  test("returns 50 checks by default", async () => {
    const site = await createSite();
    await addChecks(site.id, 60);

    const res = await request("GET", `/api/websites/${site.id}/checks`);
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 50);
  });

  test("respects ?limit", async () => {
    const site = await createSite();
    await addChecks(site.id, 10);

    const res = await request("GET", `/api/websites/${site.id}/checks?limit=4`);
    assert.equal(res.body.length, 4);
    assert.equal(Date.parse(res.body[0].checkedAt) > Date.parse(res.body[3].checkedAt), true);
  });

  test("returns only that website's checks", async () => {
    const a = await createSite("https://a.example.com/");
    const b = await createSite("https://b.example.com/");
    await addChecks(a.id, 2);
    await addChecks(b.id, 5);

    const res = await request("GET", `/api/websites/${a.id}/checks`);
    assert.equal(res.body.length, 2);
    assert.ok(res.body.every((c) => c.websiteId === a.id));
  });

  test("returns an empty list for a website with no checks", async () => {
    const site = await createSite();
    const res = await request("GET", `/api/websites/${site.id}/checks`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, []);
  });

  test("returns 404 for a website that doesn't exist", async () => {
    const res = await request("GET", "/api/websites/999/checks");
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: "Website not found" });
  });

  test("returns 400 for an invalid website id", async () => {
    const res = await request("GET", "/api/websites/abc/checks");
    assert.equal(res.status, 400);
    assert.deepEqual(res.body.details, { id: ["Website id must be a positive whole number"] });
  });

  describe("returns 400 for an invalid limit", () => {
    for (const limit of ["0", "501", "abc", "1.5", "-5", "10&limit=20"]) {
      test(JSON.stringify(limit), async () => {
        const site = await createSite();
        const res = await request("GET", `/api/websites/${site.id}/checks?limit=${limit}`);
        assert.equal(res.status, 400);
        assert.deepEqual(res.body.details, { limit: ["limit must be a whole number from 1 to 500"] });
      });
    }
  });

  test("limit=500 is allowed", async () => {
    const site = await createSite();
    const res = await request("GET", `/api/websites/${site.id}/checks?limit=500`);
    assert.equal(res.status, 200);
  });
});

describe("GET /api/websites/:id/outages", () => {
  const HOUR = 60 * 60 * 1000;
  const hoursAgo = (h) => new Date(Date.now() - h * HOUR);
  const createSite = (url = "https://a.example.com/") => prisma.website.create({ data: { name: "A", url } });

  test("returns the outages newest first: ongoing and recovered, with all fields", async () => {
    const site = await createSite();
    await prisma.outage.create({
      data: { websiteId: site.id, startedAt: hoursAgo(10), endedAt: hoursAgo(9), durationSeconds: 3600 },
    });
    await prisma.outage.create({ data: { websiteId: site.id, startedAt: hoursAgo(1) } }); // ongoing
    await prisma.outage.create({
      data: { websiteId: site.id, startedAt: hoursAgo(5), endedAt: hoursAgo(4.5), durationSeconds: 1800 },
    });

    const res = await request("GET", `/api/websites/${site.id}/outages`);

    assert.equal(res.status, 200);
    assert.equal(res.body.length, 3);
    assert.deepEqual(Object.keys(res.body[0]).sort(), ["durationSeconds", "endedAt", "id", "startedAt", "websiteId"]);
    // Newest first: 1 hour ago (ongoing), 5 hours ago, 10 hours ago.
    assert.deepEqual(res.body.map((o) => o.durationSeconds), [null, 1800, 3600]);
    assert.equal(res.body[0].endedAt, null);
    assert.ok(Date.parse(res.body[1].endedAt), "recovered outage has an end time");
  });

  test("returns only that website's outages", async () => {
    const a = await createSite("https://a.example.com/");
    const b = await createSite("https://b.example.com/");
    await prisma.outage.create({ data: { websiteId: a.id, startedAt: hoursAgo(2) } });
    await prisma.outage.create({ data: { websiteId: b.id, startedAt: hoursAgo(3) } });

    const res = await request("GET", `/api/websites/${a.id}/outages`);
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].websiteId, a.id);
  });

  test("returns an empty list for a website with no outages", async () => {
    const site = await createSite();
    const res = await request("GET", `/api/websites/${site.id}/outages`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, []);
  });

  test("returns 404 for a website that doesn't exist", async () => {
    const res = await request("GET", "/api/websites/999/outages");
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: "Website not found" });
  });

  test("returns 400 for an invalid website id", async () => {
    const res = await request("GET", "/api/websites/1.5/outages");
    assert.equal(res.status, 400);
    assert.deepEqual(res.body.details, { id: ["Website id must be a positive whole number"] });
  });
});
