// Tests for the website checker, against a small HTTP server started on this machine.
import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { checkUrl } from "../src/worker/checker.js";

let server;
let base;
let lastUserAgent;

// Each path behaves like a different kind of website.
const routes = {
  "/ok": (req, res) => res.writeHead(200).end("hello"),
  "/created": (req, res) => res.writeHead(201).end(),
  "/redirect": (req, res) => res.writeHead(301, { Location: "/ok" }).end(),
  "/redirect-to-error": (req, res) => res.writeHead(302, { Location: "/error" }).end(),
  "/not-found": (req, res) => res.writeHead(404).end(),
  "/error": (req, res) => res.writeHead(500).end(),
  "/unavailable": (req, res) => res.writeHead(503).end(),
  "/slow": (req, res) => setTimeout(() => res.writeHead(200).end(), 2000),
  // Sends headers at once, then a body that never finishes: the check must not wait for it.
  "/endless-body": (req, res) => {
    res.writeHead(200);
    const timer = setInterval(() => res.write("x".repeat(1024)), 10);
    res.on("close", () => clearInterval(timer));
  },
};

before(async () => {
  server = createServer((req, res) => {
    lastUserAgent = req.headers["user-agent"];
    (routes[req.url] ?? routes["/not-found"])(req, res);
  });
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

const check = (path, timeoutMs = 1000) => checkUrl(base + path, { timeoutMs });

describe("checkUrl", () => {
  describe("UP", () => {
    test("200 OK", async () => {
      const result = await check("/ok");
      assert.equal(result.isUp, true);
      assert.equal(result.statusCode, 200);
      assert.equal(result.error, null);
      assert.ok(Number.isInteger(result.responseTimeMs) && result.responseTimeMs >= 0);
    });

    test("other 2xx status", async () => {
      const result = await check("/created");
      assert.equal(result.isUp, true);
      assert.equal(result.statusCode, 201);
    });

    test("follows a redirect and reports the final status", async () => {
      const result = await check("/redirect");
      assert.equal(result.isUp, true);
      assert.equal(result.statusCode, 200);
    });

    test("doesn't wait for the whole page to download", async () => {
      const started = Date.now();
      const result = await check("/endless-body", 1000);
      assert.equal(result.isUp, true);
      assert.ok(Date.now() - started < 1000, "returned before the time limit");
    });

    test("sends a User-Agent that names the monitor", async () => {
      await check("/ok");
      assert.equal(lastUserAgent, "uptime-monitor/1.0");
    });
  });

  describe("DOWN with a status code", () => {
    for (const [path, status, text] of [
      ["/not-found", 404, "HTTP 404 Not Found"],
      ["/error", 500, "HTTP 500 Internal Server Error"],
      ["/unavailable", 503, "HTTP 503 Service Unavailable"],
      ["/redirect-to-error", 500, "HTTP 500 Internal Server Error"],
    ]) {
      test(`${path} → ${status}`, async () => {
        const result = await check(path);
        assert.equal(result.isUp, false);
        assert.equal(result.statusCode, status);
        assert.equal(result.error, text);
        assert.ok(result.responseTimeMs >= 0, "still records how long it took");
      });
    }
  });

  describe("DOWN without a response", () => {
    test("too slow: gives up after the time limit", async () => {
      const started = Date.now();
      const result = await check("/slow", 300);

      assert.equal(result.isUp, false);
      assert.equal(result.statusCode, null);
      assert.equal(result.responseTimeMs, null);
      assert.equal(result.error, "No response within 0.3 seconds");
      assert.ok(Date.now() - started < 1500, "did not wait for the slow response");
    });

    test("connection refused", async () => {
      // Find a port with nothing listening on it.
      const probe = createServer();
      await new Promise((resolve) => probe.listen(0, resolve));
      const { port } = probe.address();
      await new Promise((resolve) => probe.close(resolve));

      const result = await checkUrl(`http://localhost:${port}/`, { timeoutMs: 1000 });
      assert.equal(result.isUp, false);
      assert.equal(result.statusCode, null);
      assert.equal(result.error, "Connection refused");
    });

    test("domain that doesn't exist", async () => {
      // .invalid is reserved and never resolves (RFC 2606).
      const result = await checkUrl("http://no-such-site.invalid/", { timeoutMs: 5000 });
      assert.equal(result.isUp, false);
      assert.equal(result.statusCode, null);
      assert.equal(result.error, "Domain not found (DNS lookup failed)");
    });
  });
});
