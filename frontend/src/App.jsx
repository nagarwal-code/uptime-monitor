// Page layout: loads the websites and shows the dashboard, the add form and,
// for the selected website, its monitoring and outage history.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, USE_MOCK_DATA } from "./api.js";
import AddWebsiteForm from "./components/AddWebsiteForm.jsx";
import CheckHistory from "./components/CheckHistory.jsx";
import OutageHistory from "./components/OutageHistory.jsx";
import StatusBadge from "./components/StatusBadge.jsx";
import WebsiteTable from "./components/WebsiteTable.jsx";
import { formatTime } from "./format.js";

// How often the page fetches fresh data. The worker checks every minute,
// so every 30 seconds shows a change within half a minute of it being recorded.
const REFRESH_INTERVAL_MS = 30 * 1000;

// refreshIntervalMs can be shortened in tests.
export default function App({ refreshIntervalMs = REFRESH_INTERVAL_MS }) {
  const [websites, setWebsites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedId, setSelectedId] = useState(null); // website whose history is shown
  const [refreshCount, setRefreshCount] = useState(0); // goes up on every refresh; the history reloads when it changes
  const [lastUpdated, setLastUpdated] = useState(null);
  const historyRef = useRef(null);

  // Fetches the website list. Kept in a function so it can be called again
  // (by the "Try again" button, after a website is added, and by the automatic refresh).
  const loadWebsites = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setWebsites(await api.getWebsites());
      setLastUpdated(new Date());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWebsites();
  }, [loadWebsites]);

  // Automatic refresh: reload the list and the open history on a timer.
  // The cleanup stops the timer when the page is closed.
  useEffect(() => {
    const timer = setInterval(() => {
      loadWebsites();
      setRefreshCount((count) => count + 1);
    }, refreshIntervalMs);
    return () => clearInterval(timer);
  }, [loadWebsites, refreshIntervalMs]);

  // When a website is selected, bring its history section into view (it sits below the table).
  useEffect(() => {
    if (selectedId !== null) historyRef.current?.scrollIntoView?.({ block: "start" });
  }, [selectedId]);

  // Look the website up in the list, so the history heading shows its latest name and status.
  const selectedWebsite = websites.find((w) => w.id === selectedId) ?? null;

  return (
    <main className="container">
      <header className="page-header">
        <h1>Uptime Monitor</h1>
        <div className="header-info">
          {USE_MOCK_DATA && <span className="note">Showing sample data</span>}
          {lastUpdated && (
            <span className="hint" aria-live="polite">
              Updated {formatTime(lastUpdated)} · refreshes every {Math.round(refreshIntervalMs / 1000)}s
            </span>
          )}
        </div>
      </header>

      <section className="card">
        <h2>Add a website</h2>
        <AddWebsiteForm onAdded={loadWebsites} />
      </section>

      <section className="card">
        <h2>Monitored websites</h2>
        {/* "Loading" only on the first load; when refreshing, the current table stays visible. */}
        {loading && websites.length === 0 && <p className="message">Loading websites…</p>}
        {!loading && error && (
          <div className="message error">
            <p>Could not load websites: {error}</p>
            <button type="button" onClick={loadWebsites}>
              Try again
            </button>
          </div>
        )}
        {!error && !(loading && websites.length === 0) && (
          <WebsiteTable websites={websites} selectedId={selectedId} onSelect={setSelectedId} />
        )}
      </section>

      {selectedWebsite && (
        <section className="card" ref={historyRef} aria-labelledby="history-heading">
          <div className="history-header">
            <h2 id="history-heading">
              History: {selectedWebsite.name} <StatusBadge status={selectedWebsite.currentStatus} />
            </h2>
            <button type="button" className="button-secondary" onClick={() => setSelectedId(null)}>
              Close
            </button>
          </div>
          <p className="hint">
            <a href={selectedWebsite.url} target="_blank" rel="noopener noreferrer">
              {selectedWebsite.url}
            </a>
          </p>
          <CheckHistory websiteId={selectedWebsite.id} refreshCount={refreshCount} />
          <OutageHistory websiteId={selectedWebsite.id} refreshCount={refreshCount} />
        </section>
      )}
    </main>
  );
}
