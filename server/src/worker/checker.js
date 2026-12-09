// Visits one URL and reports whether the website is up.
//
// UP:   a response with a final status of 2xx or 3xx (redirects are followed) within the time limit.
// DOWN: any other status (4xx, 5xx), a timeout, or no response at all (unknown domain,
//       connection refused, certificate problem, ...).
//
// It never throws: every outcome becomes a result that can be saved as a Check.

// Identifies the requests as coming from a monitor (some sites treat unnamed clients differently).
const USER_AGENT = "uptime-monitor/1.0";

export async function checkUrl(url, { timeoutMs }) {
  const startedAt = performance.now();

  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "follow",
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs), // gives up after timeoutMs
    });

    // Response time = until the status and headers arrived. We don't need the page itself,
    // so we stop the download straight away instead of reading the whole body.
    const responseTimeMs = Math.round(performance.now() - startedAt);
    await response.body?.cancel();

    const isUp = response.status >= 200 && response.status < 400;
    return {
      isUp,
      statusCode: response.status,
      responseTimeMs,
      error: isUp ? null : `HTTP ${response.status} ${response.statusText}`.trim(),
    };
  } catch (err) {
    // No usable response, so there is no status code or response time.
    return { isUp: false, statusCode: null, responseTimeMs: null, error: describeError(err, timeoutMs) };
  }
}

// Turns low-level network errors into short messages people can understand.
function describeError(err, timeoutMs) {
  if (err.name === "TimeoutError") {
    return `No response within ${timeoutMs / 1000} seconds`;
  }

  // fetch wraps the real network error in err.cause.
  const code = err.cause?.code;
  switch (code) {
    case "ENOTFOUND":
    case "EAI_AGAIN":
      return "Domain not found (DNS lookup failed)";
    case "ECONNREFUSED":
      return "Connection refused";
    case "ECONNRESET":
      return "Connection was reset";
    case "EHOSTUNREACH":
    case "ENETUNREACH":
      return "Host unreachable";
  }
  if (typeof code === "string" && (code.startsWith("CERT_") || code.includes("SELF_SIGNED") || code.startsWith("ERR_TLS"))) {
    return `SSL certificate problem (${code})`;
  }

  return err.cause?.message ?? err.message ?? "Request failed";
}
