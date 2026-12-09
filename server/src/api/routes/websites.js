// Routes for /api/websites. Mounted in app.js.
import { Router } from "express";
import { prisma } from "../../db.js";
import { getUptimeForWebsites, getWebsiteStats } from "../../services/uptime.js";
import { createWebsiteSchema, formatValidationError, idParamSchema } from "../validation.js";

// Prisma's error code for "a unique field already has this value".
const UNIQUE_CONSTRAINT_FAILED = "P2002";

export const websitesRouter = Router();

// GET /api/websites: every website with its current status and uptime % over the last 24 hours.
websitesRouter.get("/", async (req, res) => {
  const websites = await prisma.website.findMany({ orderBy: { id: "asc" } });
  const uptime = await getUptimeForWebsites(websites.map((w) => w.id));

  res.json(websites.map((website) => ({ ...website, uptimePercent: uptime.get(website.id) })));
});

// GET /api/websites/:id: one website with its uptime (24 hours and 7 days),
// average response time and the ongoing outage (null when the site isn't down).
websitesRouter.get("/:id", async (req, res) => {
  const params = idParamSchema.safeParse(req.params);
  if (!params.success) {
    return res.status(400).json(formatValidationError(params.error));
  }

  const website = await prisma.website.findUnique({ where: { id: params.data.id } });
  if (!website) {
    return res.status(404).json({ error: "Website not found" });
  }

  const stats = await getWebsiteStats(website.id);
  res.json({ ...website, ...stats });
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
