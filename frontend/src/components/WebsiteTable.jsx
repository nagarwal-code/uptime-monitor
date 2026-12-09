// Table of monitored websites with their current status and 24-hour uptime.
// "View history" calls onSelect(id); the selected row is highlighted.
import StatusBadge from "./StatusBadge.jsx";
import { formatDateTime, formatPercent } from "../format.js";

export default function WebsiteTable({ websites, selectedId, onSelect }) {
  if (websites.length === 0) {
    return <p className="message">No websites are being monitored yet.</p>;
  }

  return (
    <div className="table-wrapper">
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>URL</th>
            <th>Status</th>
            <th className="number">Uptime (24h)</th>
            <th>Last checked</th>
            <th>
              <span className="visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {websites.map((website) => (
            <tr key={website.id} className={website.id === selectedId ? "selected" : undefined}>
              <td>{website.name}</td>
              <td>
                <a href={website.url} target="_blank" rel="noopener noreferrer">
                  {website.url}
                </a>
              </td>
              <td>
                <StatusBadge status={website.currentStatus} />
              </td>
              <td className="number">{formatPercent(website.uptimePercent)}</td>
              <td>{formatDateTime(website.lastCheckedAt)}</td>
              <td>
                <button
                  type="button"
                  className="button-secondary"
                  onClick={() => onSelect(website.id)}
                  aria-pressed={website.id === selectedId}
                >
                  View history
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
