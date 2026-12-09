// A small coloured label: UP (green), DOWN (red) or PENDING (grey, not checked yet).
// `status` is a website status ("UP" | "DOWN" | "UNKNOWN") or a check result (true/false).
const LABELS = {
  UP: "UP",
  DOWN: "DOWN",
  UNKNOWN: "PENDING",
};

export default function StatusBadge({ status }) {
  let key = status;
  if (status === true) key = "UP";
  if (status === false) key = "DOWN";
  if (!LABELS[key]) key = "UNKNOWN";

  return <span className={`badge badge-${key.toLowerCase()}`}>{LABELS[key]}</span>;
}
