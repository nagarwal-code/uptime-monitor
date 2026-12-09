// Table of monitored websites with their current status and 24-hour uptime.
import StatusBadge from "./StatusBadge.jsx";
import { formatDateTime, formatPercent } from "../format.js";

export default function WebsiteTable({ websites }) {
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
          </tr>
        </thead>
        <tbody>
          {websites.map((website) => (
            <tr key={website.id}>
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
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
