// Page layout: loads the websites and shows the dashboard.
import { useCallback, useEffect, useState } from "react";
import { api, USE_MOCK_DATA } from "./api.js";
import AddWebsiteForm from "./components/AddWebsiteForm.jsx";
import WebsiteTable from "./components/WebsiteTable.jsx";

export default function App() {
  const [websites, setWebsites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Fetches the website list. Kept in a function so it can be called again
  // (by the "Try again" button, and after a website is added).
  const loadWebsites = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setWebsites(await api.getWebsites());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWebsites();
  }, [loadWebsites]);

  return (
    <main className="container">
      <header className="page-header">
        <h1>Uptime Monitor</h1>
        {USE_MOCK_DATA && <span className="note">Showing sample data</span>}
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
        {!error && !(loading && websites.length === 0) && <WebsiteTable websites={websites} />}
      </section>
    </main>
  );
}
