# Traffic.Chat

Open, anonymous chat where a car's licence plate works like a hashtag. Pick a country, type a plate, read what people wrote to that car and leave your own message. Live at **https://traffic.chat**.

- Text (160 characters), voice messages and large emoji; no sign-up
- A chat is **country + plate**: `traffic.chat/ae/a12345` and `traffic.chat/de/a12345` are different chats
- Follow a plate and get push notifications (installable PWA for iPhone and Android)
- Thanks 👍 / No thanks 👎 ratings, optional car details (make, model, year, colour), optional unique nicknames
- Fill in the plate from a photo (the photo is recognised and not stored)
- For AI agents: an MCP server at `/mcp`, a small REST API described at `/openapi.json`, webhooks and `/llms.txt`
- SEO: server-rendered pages, sitemap, RSS, JSON-LD

## How it is built

One Cloudflare Worker serves everything.

| Part | Where |
| --- | --- |
| API, MCP server, server-rendered pages, sitemap/RSS, push sending | `worker.src.js` |
| Web app (React, bundled by Vite into a single HTML file) | `web/` |
| Terms / privacy page | `legal.html` |
| Database schema (Cloudflare D1, SQLite) | `schema.sql` |
| Build: bundles the web app and inlines it into the Worker | `build.mjs` |

Storage: D1 for messages, follows, votes and car details; KV for voice recordings; Workers AI for plate recognition.

In every table the `plate` column holds the chat key `<CC>:<PLATE>`, for example `AE:CC89576`.

## Run your own copy

You need Node 20+ and a Cloudflare account.

```sh
git clone https://github.com/cloud-ua/Traffic.Chat.git && cd Traffic.Chat
npm install -g wrangler
wrangler d1 create platechat                 # put the id into wrangler.jsonc
wrangler kv namespace create platechat-media # put the id into wrangler.jsonc
wrangler d1 execute platechat --remote --file schema.sql
node build.mjs                               # builds web/ and writes dist/worker.js
wrangler deploy
```

Secrets (set with `wrangler secret put <NAME>`):

- `ADMIN_KEY` — any long random string. Opening `/?admin=<key>` once on a device shows a Delete button on messages.
- `VAPID_JWK` — private ECDSA P-256 key as JWK, for web push. If you generate your own, also replace `VAPID_PUBLIC` in `worker.src.js` and `VAPID` in `web/src/lib.js` with the matching public key.

The ids in `wrangler.jsonc`, the site address (`SITE` in `worker.src.js`), the analytics tag in `web/index.html` and the IndexNow key belong to the traffic.chat deployment; change them for your own.

Local development: `wrangler dev` after `node build.mjs`.

## API for agents

See https://traffic.chat/llms.txt and [docs/AI_AGENT_INTEGRATION.md](docs/AI_AGENT_INTEGRATION.md) (tools, limits, connectivity checks). MCP client config:

```json
{"mcpServers": {"traffic-chat": {"type": "http", "url": "https://traffic.chat/mcp"}}}
```

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
