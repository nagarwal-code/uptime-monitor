// Monitoring history: the most recent checks for one website, newest first.
import { useEffect, useState } from "react";
import { api } from "../api.js";
import { formatDateTime, formatMs } from "../format.js";
import StatusBadge from "./StatusBadge.jsx";

const LIMIT = 50;

export default function CheckHistory({ websiteId }) {
  const [checks, setChecks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    // If another website is selected before this request finishes, ignore the old result.
    let ignore = false;
    setLoading(true);
    setError(null);

    api
      .getChecks(websiteId, LIMIT)
      .then((data) => !ignore && setChecks(data))
      .catch((err) => !ignore && setError(err.message))
      .finally(() => !ignore && setLoading(false));

    return () => {
      ignore = true;
    };
  }, [websiteId]);

  return (
    <div className="history-block">
      <h3>Recent checks</h3>
      {loading && <p className="message">Loading checks…</p>}
      {!loading && error && <p className="message error">Could not load checks: {error}</p>}
      {!loading && !error && checks.length === 0 && <p className="message">No checks yet.</p>}
      {!loading && !error && checks.length > 0 && (
        <>
          <p className="hint">Last {checks.length} checks, newest first.</p>
          <div className="table-wrapper scroll-box">
            <table>
              <thead>
                <tr>
                  <th>Checked at</th>
                  <th>Status</th>
                  <th className="number">HTTP code</th>
                  <th className="number">Response time</th>
                  <th>Error</th>
                </tr>
              </thead>
              <tbody>
                {checks.map((check) => (
                  <tr key={check.id}>
                    <td>{formatDateTime(check.checkedAt)}</td>
                    <td>
                      <StatusBadge status={check.isUp} />
                    </td>
                    <td className="number">{check.statusCode ?? "—"}</td>
                    <td className="number">{formatMs(check.responseTimeMs)}</td>
                    <td>{check.error ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
