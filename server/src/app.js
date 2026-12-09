// Builds the Express app: middleware, routes and error handling.
// It does not start listening; server.js does that, and tests start it on a spare port.
import express from "express";
import { websitesRouter } from "./api/routes/websites.js";

export const app = express();

// Parse JSON request bodies (used by POST /api/websites).
app.use(express.json());

// Health check: a quick way to confirm the API process is up.
// Docker and monitoring tools can call this without touching the database.
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    service: "uptime-monitor-api",
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// Website endpoints: /api/websites/...
app.use("/api/websites", websitesRouter);

// Any route not matched above gets a JSON 404 instead of Express's HTML page.
app.use((req, res) => {
  res.status(404).json({ error: `Not found: ${req.method} ${req.path}` });
});

// Error handler: Express sends errors here, so clients get JSON and the details go to the log.
// It must take four arguments for Express to treat it as an error handler.
app.use((err, req, res, next) => {
  // Body that isn't valid JSON: the client's mistake, so a 400 with a plain message.
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Request body is not valid JSON" });
  }

  const status = err.status ?? err.statusCode ?? 500;

  // Only log real server errors; client errors (4xx) would just be noise.
  if (status >= 500) console.error(err);

  res.status(status).json({
    // Never send internal error details to the client.
    error: status >= 500 ? "Internal server error" : err.message,
  });
});
