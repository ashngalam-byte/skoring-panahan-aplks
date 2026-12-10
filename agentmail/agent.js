#!/usr/bin/env node
/**
 * AgentMail for Arrow Target Score.
 *
 * The agent gets its own inbox, sends archery result emails, and answers the
 * replies it receives. Replies arrive over a signature-verified webhook or over
 * a WebSocket. The API key is read from AGENTMAIL_API_KEY.
 *
 * Usage:
 *   node agentmail/agent.js create-inbox
 *   node agentmail/agent.js send --to you@example.com --subject "Skor sesi" --text "..."
 *   node agentmail/agent.js reply --message-id <id> --text "..."
 *   node agentmail/agent.js watch            # receive replies over WebSocket
 *   node agentmail/agent.js serve            # receive replies over signed webhook
 *
 * See agentmail/README.md for the environment variables.
 */
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { AgentMailClient } from "agentmail";
import { Webhook } from "svix";

// Keys live in the project root .env, next to index.php.
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(here, "..", ".env"), quiet: true });

const APP_URL = process.env.APP_URL || "https://arrowtargetscore.vercel.app/";
const WEBHOOK_PATH = process.env.AGENTMAIL_WEBHOOK_PATH || "/agentmail/webhook";
const WEBHOOK_PORT = Number(process.env.AGENTMAIL_WEBHOOK_PORT || 3001);

function getClient() {
  const apiKey = process.env.AGENTMAIL_API_KEY;
  if (!apiKey) {
    throw new Error("AGENTMAIL_API_KEY is not set. Add it to your environment or to .env (see .env.example).");
  }
  return new AgentMailClient({ apiKey });
}

/** Inbox id from the environment, or the first inbox in the organization. */
async function resolveInboxId(client, explicitId) {
  const inboxId = explicitId || process.env.AGENTMAIL_INBOX_ID;
  if (inboxId) return inboxId;

  const { inboxes } = await client.inboxes.list({ limit: 1 });
  if (!inboxes || inboxes.length === 0) {
    throw new Error("No inbox found. Run: node agentmail/agent.js create-inbox");
  }
  return inboxes[0].inboxId;
}

async function createInbox(client) {
  const inbox = await client.inboxes.create({
    clientId: "arrow-target-score", // same client id gives the same inbox on a retry
    displayName: "Arrow Target Score",
  });
  console.log(`Inbox ready: ${inbox.email}`);
  console.log(`AGENTMAIL_INBOX_ID=${inbox.inboxId}`);
  return inbox;
}

async function sendMessage(client, opts) {
  if (!opts.to) throw new Error("The --to address is required.");

  const inboxId = await resolveInboxId(client, opts.inbox);
  const message = await client.inboxes.messages.send(inboxId, {
    to: opts.to,
    subject: opts.subject || "Arrow Target Score",
    text: opts.text || `Skor panahan Anda bisa dibuka di ${APP_URL}`,
  });
  console.log(`Sent. message_id=${message.messageId} thread_id=${message.threadId}`);
  return message;
}

async function replyToMessage(client, opts) {
  if (!opts.messageId) throw new Error("The --message-id value is required.");

  const inboxId = await resolveInboxId(client, opts.inbox);
  const message = await client.inboxes.messages.reply(inboxId, opts.messageId, {
    text: opts.text || `Terima kasih, pesan Anda sudah kami terima. Skor ada di ${APP_URL}`,
  });
  console.log(`Reply sent. message_id=${message.messageId}`);
  return message;
}

/** What the agent says back to a reply it received. */
function replyTextFor(message, inboxEmail) {
  const body = (message.extractedText || message.text || "").toLowerCase();
  if (/hasil|skor|score|result|laporan/.test(body)) {
    return `Terima kasih. Hasil skor terbaru bisa Anda buka di ${APP_URL}`;
  }
  return `Terima kasih, pesan Anda sudah kami terima. Info skor ada di ${APP_URL}`;
}

/** Log one incoming message and answer it in the same thread. */
async function handleIncoming(client, message) {
  const from = message.from || "unknown sender";
  console.log(`Incoming from ${from}: ${message.subject || "(no subject)"}`);
  console.log(message.extractedText || message.text || "(empty body)");

  const inboxId = message.inboxId || (await resolveInboxId(client));
  // Never answer our own address, or the agent talks to itself forever.
  const self = await client.inboxes.get(inboxId);
  if (String(from).includes(self.email)) return;

  // WebSocket and webhook events can omit a large body. Fetch it then.
  if (!message.extractedText && !message.text && message.messageId) {
    const full = await client.inboxes.messages.get(inboxId, message.messageId);
    message = { ...message, ...full };
  }

  await client.inboxes.messages.reply(inboxId, message.messageId, {
    text: replyTextFor(message, self.email),
  });
  console.log(`Answered ${message.messageId} in thread ${message.threadId}`);
}

/** Receive replies over a WebSocket. No public URL needed. */
async function watch(client) {
  const inboxId = await resolveInboxId(client);
  const socket = await client.websockets.connect();

  socket.on("message", async (event) => {
    if (event.type === "subscribed") {
      console.log(`Subscribed to ${event.inboxIds.join(", ")}`);
      return;
    }
    if (event.type !== "event" || event.eventType !== "message.received") return;
    try {
      await handleIncoming(client, event.message);
    } catch (error) {
      console.error("Could not handle the message:", error.message);
    }
  });
  socket.on("error", (error) => console.error("Socket error:", error.message));

  await socket.waitForOpen();
  socket.sendSubscribe({ type: "subscribe", inboxIds: [inboxId] });
  console.log(`Listening for replies to ${inboxId}. Press Ctrl+C to stop.`);
}

/** Receive replies as signed webhook POSTs. Needs a public URL (ngrok is enough for tests). */
async function serve(client) {
  const secret = process.env.AGENTMAIL_WEBHOOK_SECRET;
  if (!secret) {
    throw new Error("AGENTMAIL_WEBHOOK_SECRET is not set. Copy it from the AgentMail console webhook page.");
  }

  const server = http.createServer((req, res) => {
    if (req.method !== "POST" || !req.url.startsWith(WEBHOOK_PATH)) {
      res.writeHead(404).end();
      return;
    }

    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      let payload;
      try {
        // Svix needs the exact raw body, so verify the bytes before JSON parsing.
        const raw = Buffer.concat(chunks);
        new Webhook(secret).verify(raw, req.headers);
        payload = JSON.parse(raw.toString("utf8"));
      } catch (error) {
        console.error("Webhook rejected:", error.message);
        res.writeHead(400).end();
        return;
      }

      res.writeHead(204).end(); // answer fast, AgentMail retries after 15 s

      const eventType = payload.event_type || payload.eventType;
      if (eventType !== "message.received") return;
      setImmediate(() => {
        handleIncoming(client, payload.message).catch((error) =>
          console.error("Could not handle the message:", error.message),
        );
      });
    });
  });

  server.listen(WEBHOOK_PORT, () => {
    console.log(`Webhook listening on http://127.0.0.1:${WEBHOOK_PORT}${WEBHOOK_PATH}`);
  });
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith("--")) continue;
    const key = argv[i].slice(2);
    const value = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : "";
    if (value) i += 1;
    opts[key.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
  }
  return opts;
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const opts = parseArgs(rest);

  switch (command) {
    case "create-inbox":
      return createInbox(getClient());
    case "send":
      return sendMessage(getClient(), opts);
    case "reply":
      return replyToMessage(getClient(), opts);
    case "watch":
      return watch(getClient());
    case "serve":
      return serve(getClient());
    default:
      console.log("Commands: create-inbox, send, reply, watch, serve");
      process.exitCode = command ? 1 : 0;
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
