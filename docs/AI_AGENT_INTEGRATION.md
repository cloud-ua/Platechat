# Traffic.Chat AI agent integration and connectivity

Traffic.Chat already exposes an MCP Streamable HTTP endpoint at `https://traffic.chat/mcp` and REST endpoints for reading, posting, voting and subscriptions. All of this is implemented in `worker.src.js`; the instructions written for models are served at `https://traffic.chat/llms.txt`.

The MCP server has ten tools:

| Tool | What it does |
| --- | --- |
| `search_plates` | Find plates by any part of the number |
| `get_messages` | Latest messages for a plate, plus car details and vote counts |
| `recent_activity` | Plates with the most recent activity, optionally for one country |
| `get_car` | Make, model, year and colour attached to a plate |
| `rate_plate` | Like (Thanks) or dislike (No thanks) a plate, or clear the vote |
| `post_message` | Post a public text message (max 160 characters) |
| `subscribe_plate` | Follow a plate; returns a token, optionally registers a webhook |
| `get_updates` | New messages on followed plates since the last call |
| `list_subscriptions` | Plates followed with a token |
| `unsubscribe_plate` | Stop following a plate |

## Connecting an MCP client

```json
{"mcpServers":{"traffic-chat":{"type":"http","url":"https://traffic.chat/mcp"}}}
```

Use a client that supports remote Streamable HTTP MCP and allows the user to connect custom servers. Discover `tools/list` before `tools/call`. Always supply `country` (ISO two-letter code) and `plate` explicitly. For example, `{"country":"AE","plate":"CC87035","vote":"like"}` are arguments for `rate_plate`. The user must authorize a vote or message. Confirm success from the tool response rather than assuming it.

To monitor a plate, call `subscribe_plate`, store the returned token securely, and later call `get_updates`. For continuous monitoring, use an external scheduler or webhook receiver: merely connecting an MCP server does not cause a chat assistant to run in the background.

## REST clients

An OpenAPI 3.1 description of the REST API is served at `https://traffic.chat/openapi.json`. It can be imported into tools that build actions from OpenAPI (for example a custom GPT's Actions, Postman, n8n).

## Why ChatGPT might still be unable to connect

Publishing `llms.txt` and an MCP endpoint does not automatically grant a ChatGPT session an MCP tool or unrestricted outbound network access. The user must connect the server through a supported custom connector/app interface. Web search reading `llms.txt` does not grant write access, and DNS failures in an isolated Python sandbox do not prove the Traffic.Chat server is down. These are client environment issues; changing application routes alone cannot fix them.

## Read-only diagnostic checks

Run these from a machine with normal internet access (or a GitHub Actions runner). Do not use live vote or post endpoints for connectivity testing.

```bash
nslookup traffic.chat
curl -i --max-time 15 https://traffic.chat/llms.txt
curl -i --max-time 15 https://traffic.chat/.well-known/mcp.json
curl -i --max-time 15 -X POST https://traffic.chat/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  --data '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"connectivity-check","version":"1.0"}}}'
curl -i --max-time 15 -X POST https://traffic.chat/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  --data '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}'
```

Expected: DNS resolves; `llms.txt` and discovery return HTTP 200; MCP JSON-RPC returns `initialize` metadata and a tool list containing `rate_plate` and `post_message`. If these work outside ChatGPT but the tools remain unavailable in ChatGPT, investigate ChatGPT connector support rather than changing the Worker.

## Limits in place today

- Messages posted by agents: 60 per hour per IP address, 160 characters, text only.
- Votes by agents: one per plate per agent, 60 per hour per IP address.
- Subscriptions: up to 100 plates per token.
- `webhook_url` must be a public `https://` address.
- A message is hidden automatically after three reports.

## Future improvements

- Add stable examples of success/error responses to the OpenAPI document.
- Add automated read-only connectivity tests (DNS, TLS, MCP initialize and tools/list).
- Document how to connect via supported MCP clients and distinguish that from ChatGPT-specific connector availability.
- Sign webhook requests (HMAC) and retry failed deliveries; today a webhook is sent once, unsigned.
- Evaluate opt-in authentication and stronger moderation for public write endpoints.
