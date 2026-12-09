// A local stand-in for Slack's webhook endpoint, so tests never contact the real Slack.
// It records every message it receives. Set `reply` to make it answer differently:
//   { status: 404, body: "no_service" } — Slack rejects the message
//   { delayMs: 3000 }                    — Slack is slow
import { createServer } from "node:http";

export async function startFakeSlack() {
  const fake = { messages: [], reply: { status: 200, body: "ok" } };

  fake.server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      fake.messages.push({ method: req.method, contentType: req.headers["content-type"], body: JSON.parse(body) });
      const { status = 200, body: replyBody = "ok", delayMs = 0 } = fake.reply;
      setTimeout(() => res.writeHead(status).end(replyBody), delayMs);
    });
  });
  await new Promise((resolve) => fake.server.listen(0, "127.0.0.1", resolve));
  fake.url = `http://127.0.0.1:${fake.server.address().port}/services/T000/B000/fake`;

  fake.stop = async () => {
    fake.server.closeAllConnections();
    await new Promise((resolve) => fake.server.close(resolve));
  };
  return fake;
}
