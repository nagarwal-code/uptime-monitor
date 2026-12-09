// Outage history for one website: when each outage started, when the site recovered,
// and how long it was down. An outage without a recovery time is still going on.
import { useEffect, useState } from "react";
import { api } from "../api.js";
import { formatDateTime, formatDuration, secondsBetween } from "../format.js";

export default function OutageHistory({ websiteId }) {
  const [outages, setOutages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    // If another website is selected before this request finishes, ignore the old result.
    let ignore = false;
    setLoading(true);
    setError(null);

    api
      .getOutages(websiteId)
      .then((data) => !ignore && setOutages(data))
      .catch((err) => !ignore && setError(err.message))
      .finally(() => !ignore && setLoading(false));

    return () => {
      ignore = true;
    };
  }, [websiteId]);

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
