// Rules for checking data that comes in from API requests.
// zod describes the expected shape once and gives us clear error messages for free.
import { z } from "zod";

const NAME_MAX_LENGTH = 100;
const URL_MAX_LENGTH = 2048;

// A field that must be text and not blank. The message tells "missing" apart from "wrong type".
function requiredText(label) {
  return z
    .string({
      error: (issue) => (issue.input === undefined ? `${label} is required` : `${label} must be text`),
    })
    .trim()
    .min(1, `${label} is required`);
}

const websiteUrl = requiredText("URL")
  .max(URL_MAX_LENGTH, `URL must be at most ${URL_MAX_LENGTH} characters`)
  .transform((value, ctx) => {
    let url;
    try {
      url = new URL(value);
    } catch {
      ctx.addIssue({ code: "custom", message: "URL must be a valid address, e.g. https://example.com" });
      return z.NEVER;
    }

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      ctx.addIssue({ code: "custom", message: "URL must start with http:// or https://" });
      return z.NEVER;
    }

    // Passwords in a URL would be stored and shown in plain text, so we refuse them.
    if (url.username || url.password) {
      ctx.addIssue({ code: "custom", message: "URL must not contain a username or password" });
      return z.NEVER;
    }

    // Store the standard form of the URL (lowercase host, "/" path when empty), so that
    // "https://Example.com" and "https://example.com/" count as the same website.
    return url.href;
  });

export const createWebsiteSchema = z.object(
  {
    name: requiredText("Name").max(NAME_MAX_LENGTH, `Name must be at most ${NAME_MAX_LENGTH} characters`),
    url: websiteUrl,
  },
  { error: "Request body must be a JSON object with name and url" },
);

// Largest value a Postgres "integer" column (our ids) can hold. Bigger ids can't exist,
// and passing them to the database would cause an error instead of a clean 404.
const MAX_ID = 2147483647;
const ID_MESSAGE = "Website id must be a positive whole number";

// The :id in URLs like /api/websites/:id. URL parts are always text, so we check the
// text is digits only (no "1.5", "-1", "1e3" or "abc"), then turn it into a number.
export const idParamSchema = z.object({
  id: z
    .string()
    .regex(/^[1-9]\d*$/, ID_MESSAGE)
    .transform(Number)
    .refine((id) => id <= MAX_ID, ID_MESSAGE),
});

// Query string for GET /api/websites/:id/checks. Other query parameters are ignored.
const DEFAULT_CHECKS_LIMIT = 50;
const MAX_CHECKS_LIMIT = 500;
const LIMIT_MESSAGE = `limit must be a whole number from 1 to ${MAX_CHECKS_LIMIT}`;

export const checksQuerySchema = z.object({
  limit: z
    .string({ error: LIMIT_MESSAGE }) // also rejects ?limit=1&limit=2, which arrives as a list
    .regex(/^[1-9]\d*$/, LIMIT_MESSAGE)
    .transform(Number)
    .refine((limit) => limit <= MAX_CHECKS_LIMIT, LIMIT_MESSAGE)
    .optional()
    .default(DEFAULT_CHECKS_LIMIT), // used as-is (already a number) when limit is missing
});

// Turns a zod error into the JSON body we send back with a 400.
export function formatValidationError(error) {
  const { formErrors, fieldErrors } = z.flattenError(error);
  return {
    error: "Validation failed",
    details: {
      ...(formErrors.length > 0 && { body: formErrors }),
      ...fieldErrors,
    },
  };
}
