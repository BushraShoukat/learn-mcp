https://learn-mcp-step-01.bushrashoukatwork.workers.dev/mcp

# Step 01 — Remote greeting and time tools

The Cloudflare Worker `learn-mcp-step-01` exposes two tools over Streamable HTTP at `/mcp`. A client can greet a user by name or ask for the time in a specific time zone. Neither operation requires a database. The endpoint is public, so use sample data only.

## Design

The Worker reuses its HTTP handler and creates an MCP server for each request. That keeps concurrent callers' request contexts separate. The concurrency test sends 20 different names at once and checks that each greeting and request ID match the caller.

Zod validates the inputs. The greeting requires a nonblank name of up to 100 characters. The time tool accepts an optional IANA time zone and defaults to UTC.

## Local checks and deployment

Run commands from step-01-hello-world. On Windows PowerShell use npm.cmd.

- Install the locked dependencies with `npm ci` on a fresh clone.
- Run `npm run typecheck`, `npm test` and `npm run build` to check types, Worker behavior and bundling.
- Start the Worker with `npm run dev`. In MCP Inspector choose Streamable HTTP and append /mcp to the local address printed by the CLI.
- List the tools, call greet with a name, then call get_time with Asia/Karachi, no timezone (UTC), and Invalid/City. The last call should suggest a valid timezone.
- After explicit approval, the agent can run `npm run deploy` to publish the Worker.

## Live verification on 12 December 2026

MCP Inspector used Streamable HTTP against the public endpoint above.

- Tool discovery returned exactly `greet` and `get_time`.
- `greet` with `Bushra` returned `Hello, Bushra!`.
- `get_time` with `Asia/Karachi` returned `12 Dec 2026, 15:58:47` in that timezone.
- `get_time` with `Invalid/City` returned `isError: true` and "Invalid timezone. Try Asia/Karachi or UTC." as expected.

## ChatGPT results on 12 December 2026

These results come from a separate ChatGPT connector test. Times change on every run.

| Tool | Input | ChatGPT connector result on 12 December 2026 |
| --- | --- | --- |
| `greet` | `{"name":"Bushra"}` | Hello, Bushra! |
| `get_time` | `{}` | 11:13:01 UTC |
| `get_time` | `{"timezone":"Asia/Karachi"}` | 16:13:01 Asia/Karachi |
| `get_time` | `{"timezone":"Invalid/Zone"}` | Error returned as expected. Invalid timezone. Try Asia/Karachi or UTC. |

The two valid times differ by five hours. The invalid zone produced a tool error instead of silently falling back to UTC.

## Verification status

The local development report recorded a successful type check, production build and seven passing tests. MCP Inspector verified both tools after deployment. ChatGPT independently called both tools. The [earlier ChatGPT test](chatgpt.png) returned “Hello, Bushra!” and 4:05:20 PM in Karachi. Claude verification remains pending.

## Reflection

- I learned how to deploy an MCP server on Cloudflare Workers and connect ChatGPT to its `/mcp` URL so it could call both tools.
- My first deployment stopped because Cloudflare needed a `workers.dev` subdomain. I found the subdomain under Workers & Pages and retried the deployment without activating Zero Trust.
- Next, I want to learn how to design a stock-checking tool that rejects invalid quantities and tells the user how to correct them.
