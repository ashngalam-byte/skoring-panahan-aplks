# AgentMail inbox for the Arrow Target Score agent

This folder gives the app's agent its own email address.
The agent sends result emails and answers the replies it gets.
The PHP app stays as it is; this is a small Node service next to it.

## Requirements

- Node.js 20 or newer
- An AgentMail API key from https://console.agentmail.to

## Setup

1. Install the packages in this folder with your package manager (npm).
2. Add your key to the project `.env` file (the same file the PHP app uses):
   `AGENTMAIL_API_KEY=am_...`
   Or export it in the shell: `export AGENTMAIL_API_KEY=am_...`
3. Create the agent inbox:
   `node agentmail/agent.js create-inbox`
   The command prints the address and the `AGENTMAIL_INBOX_ID` value.

## Send an email

`node agentmail/agent.js send --to archer@example.com --subject "Skor sesi" --text "Total 612 poin."`

## Answer a reply

`node agentmail/agent.js reply --message-id <message_id> --text "Terima kasih."`

## Receive replies

Two ways. Use one of them.

- WebSocket, no public URL needed:
  `node agentmail/agent.js watch`
- Signed webhook, for a server with a public URL:
  1. Put `AGENTMAIL_WEBHOOK_SECRET` in `.env` (from the AgentMail console webhook page).
  2. Run `node agentmail/agent.js serve`.
  3. Point the webhook at `https://<your-host>/agentmail/webhook` and select `message.received`.

The webhook server checks the Svix signature before it reads the body, and it answers 204 in under a second.
Each incoming message is answered in the same thread. The agent never answers its own address.

## Environment variables

| Name | Needed | Meaning |
| --- | --- | --- |
| `AGENTMAIL_API_KEY` | yes | API key. Keep it out of Git. |
| `AGENTMAIL_INBOX_ID` | no | Inbox to send from. Empty uses the first inbox. |
| `AGENTMAIL_WEBHOOK_SECRET` | for `serve` | Svix signing secret, starts with `whsec_`. |
| `AGENTMAIL_WEBHOOK_PORT` | no | Local port, default 3001. |
| `AGENTMAIL_WEBHOOK_PATH` | no | URL path, default `/agentmail/webhook`. |
| `APP_URL` | no | Link the agent puts in its replies. |

All values are read from the environment first, then from the root `.env` file.
