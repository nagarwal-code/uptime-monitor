// Routes for /api/websites. Mounted in app.js.
import { Router } from "express";
import { prisma } from "../../db.js";
import { getUptimeForWebsites, getWebsiteStats } from "../../services/uptime.js";
import { checksQuerySchema, createWebsiteSchema, formatValidationError, idParamSchema } from "../validation.js";

// Prisma's error code for "a unique field already has this value".
const UNIQUE_CONSTRAINT_FAILED = "P2002";

export const websitesRouter = Router();

// Shared by every /:id route: checks the id, then loads the website.
// Sends the 400 or 404 response itself and returns null; otherwise returns the website.
async function findWebsiteOrRespond(req, res) {
  const params = idParamSchema.safeParse(req.params);
  if (!params.success) {
    res.status(400).json(formatValidationError(params.error));
    return null;
  }

  const website = await prisma.website.findUnique({ where: { id: params.data.id } });
  if (!website) {
    res.status(404).json({ error: "Website not found" });
    return null;
  }
  return website;
}

// GET /api/websites: every website with its current status and uptime % over the last 24 hours.
websitesRouter.get("/", async (req, res) => {
  const websites = await prisma.website.findMany({ orderBy: { id: "asc" } });
  const uptime = await getUptimeForWebsites(websites.map((w) => w.id));

  res.json(websites.map((website) => ({ ...website, uptimePercent: uptime.get(website.id) })));
});

// GET /api/websites/:id: one website with its uptime (24 hours and 7 days),
// average response time and the ongoing outage (null when the site isn't down).
websitesRouter.get("/:id", async (req, res) => {
  const website = await findWebsiteOrRespond(req, res);
  if (!website) return;

  const stats = await getWebsiteStats(website.id);
  res.json({ ...website, ...stats });
});

// GET /api/websites/:id/checks?limit=50: the website's most recent checks, newest first.
websitesRouter.get("/:id/checks", async (req, res) => {
  const query = checksQuerySchema.safeParse(req.query);
  if (!query.success) {
    return res.status(400).json(formatValidationError(query.error));
  }

  const website = await findWebsiteOrRespond(req, res);
  if (!website) return;

  const checks = await prisma.check.findMany({
    where: { websiteId: website.id },
    // id breaks ties when two checks have the same time, so the order is always the same.
    orderBy: [{ checkedAt: "desc" }, { id: "desc" }],
    take: query.data.limit,
  });
  res.json(checks);
});

// GET /api/websites/:id/outages: all of the website's outages, newest first.
// An outage with endedAt: null is still going on; durationSeconds is filled in once it ends.
websitesRouter.get("/:id/outages", async (req, res) => {
  const website = await findWebsiteOrRespond(req, res);
  if (!website) return;

  const outages = await prisma.outage.findMany({
    where: { websiteId: website.id },
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
  });
  res.json(outages);
});

// POST /api/websites: add a website to monitor.
websitesRouter.post("/", async (req, res) => {
  // req.body is undefined when no JSON body was sent; validate an empty object instead.
  const result = createWebsiteSchema.safeParse(req.body ?? {});
  if (!result.success) {
    return res.status(400).json(formatValidationError(result.error));
  }

  const { name, url } = result.data;

  try {
    const website = await prisma.website.create({ data: { name, url } });
    return res.status(201).json(website);
  } catch (err) {
    // The database enforces unique URLs. Relying on that (instead of looking first)
    // also covers two identical requests arriving at the same moment.
    if (err.code === UNIQUE_CONSTRAINT_FAILED) {
      return res.status(409).json({ error: "A website with this URL is already being monitored", url });
    }
    throw err; // anything else is unexpected: the error handler in server.js returns a 500
  }
});
