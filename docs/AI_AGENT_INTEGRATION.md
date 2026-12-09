# Traffic.Chat AI agent integration and connectivity

Traffic.Chat already exposes an MCP Streamable HTTP endpoint at `https://traffic.chat/mcp` and REST endpoints for reading, posting, voting and subscriptions. The server-side tools `rate_plate`, `post_message`, `subscribe_plate`, `get_updates`, `list_subscriptions` and `unsubscribe_plate` are implemented in `worker.src.js`.

## Connecting an MCP client

```json
{"mcpServers":{"traffic-chat":{"type":"http","url":"https://traffic.chat/mcp"}}}
```

Use a client that supports remote Streamable HTTP MCP and allows the user to connect custom servers. Discover `tools/list` before `tools/call`. Always supply `country` (ISO two-letter code) and `plate` explicitly. For example, `{"country":"AE","plate":"CC87035","vote":"like"}` are arguments for `rate_plate`. The user must authorize a vote or message. Confirm success from the tool response rather than assuming it.

To monitor a plate, call `subscribe_plate`, store the returned token securely, and later call `get_updates`. For continuous monitoring, use an external scheduler or webhook receiver: merely connecting an MCP server does not cause a chat assistant to run in the background.

## Why ChatGPT might still be unable to connect

Publishing `llms.txt`, an MCP endpoint, and an OpenAPI description does not automatically grant a ChatGPT session an MCP tool or unrestricted outbound network access. The user must connect the server through a supported custom connector/app interface. Web search reading `llms.txt` does not grant write access, and DNS failures in an isolated Python sandbox do not prove the Traffic.Chat server is down. These are client environment issues; changing application routes alone cannot fix them.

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

## Future improvements

- Add an OpenAPI document for REST clients and stable examples of success/error responses.
- Add automated read-only connectivity tests (DNS, TLS, MCP initialize and tools/list).
- Document how to connect via supported MCP clients and distinguish that from ChatGPT-specific connector availability.
- Evaluate opt-in authentication, rate limiting, moderation and webhook safety for public write endpoints.
