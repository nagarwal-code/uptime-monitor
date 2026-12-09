// Wraps a task so it never runs twice at the same time.
//
// If the schedule fires while the previous run is still going (e.g. many slow websites),
// that turn is skipped instead of starting a second run on top of the first.
// Errors are logged and swallowed, so one failed run (e.g. the database was briefly
// unavailable) never stops the worker; the next scheduled run simply tries again.
export function createRunner(task, { log = console.log, logError = console.error } = {}) {
  let current = null;

  async function run() {
    if (current) {
      log("Previous run is still in progress; skipping this one.");
      return false;
    }

    current = (async () => {
      try {
        await task();
      } catch (err) {
        logError("Monitoring run failed:", err);
      }
    })();

    try {
      await current;
    } finally {
      current = null;
    }
    return true;
  }

  // Resolves once the run in progress (if any) has finished. Used when shutting down.
  async function idle() {
    if (current) await current;
  }

  return { run, idle };
}
