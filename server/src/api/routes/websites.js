// Routes for /api/websites. Mounted in server.js.
import { Router } from "express";
import { prisma } from "../../db.js";
import { createWebsiteSchema, formatValidationError } from "../validation.js";

// Prisma's error code for "a unique field already has this value".
const UNIQUE_CONSTRAINT_FAILED = "P2002";

export const websitesRouter = Router();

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
