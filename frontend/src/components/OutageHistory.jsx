// Outage history for one website: when each outage started, when the site recovered,
// and how long it was down. An outage without a recovery time is still going on.
import { useEffect, useState } from "react";
import { api } from "../api.js";
import { formatDateTime, formatDuration, secondsBetween } from "../format.js";

// refreshCount changes on every automatic refresh, which reloads the data.
export default function OutageHistory({ websiteId, refreshCount = 0 }) {
  const [outages, setOutages] = useState([]);
  const [error, setError] = useState(null);
  // The website the shown data belongs to. While it differs from websiteId (another website was
  // just opened) we show "Loading…"; a refresh of the same website keeps the table on screen.
  const [loadedFor, setLoadedFor] = useState(null);

  useEffect(() => {
    // If another website is selected before this request finishes, ignore the old result.
    let ignore = false;

    api
      .getOutages(websiteId)
      .then((data) => {
        if (ignore) return;
        setOutages(data);
        setError(null);
        setLoadedFor(websiteId);
      })
      .catch((err) => {
        if (ignore) return;
        setError(err.message);
        setLoadedFor(websiteId);
      });

    return () => {
      ignore = true;
    };
  }, [websiteId, refreshCount]);

  const loading = loadedFor !== websiteId;

  return (
    <div className="history-block">
      <h3>Outages</h3>
      {loading && <p className="message">Loading outages…</p>}
      {!loading && error && <p className="message error">Could not load outages: {error}</p>}
      {!loading && !error && outages.length === 0 && <p className="message">No outages recorded.</p>}
      {!loading && !error && outages.length > 0 && (
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Started</th>
                <th>Recovered</th>
                <th className="number">Duration</th>
              </tr>
            </thead>
            <tbody>
              {outages.map((outage) => {
                const ongoing = outage.endedAt === null;
                return (
                  <tr key={outage.id}>
                    <td>{formatDateTime(outage.startedAt)}</td>
                    <td>{ongoing ? <span className="ongoing">Ongoing</span> : formatDateTime(outage.endedAt)}</td>
                    <td className="number">
                      {ongoing
                        ? `${formatDuration(secondsBetween(outage.startedAt))} so far`
                        : formatDuration(outage.durationSeconds)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
