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
