https://learn-mcp-step-03.bushrashoukatwork.workers.dev/mcp

## Stockroom notes

The model chooses create_note, list_notes, get_note and delete_note to act on a request. The application chooses which note://{id} plain-text resource to attach. Keeping get_note supports clients without attachments. The user selects summarize_notes, optionally passing sales to filter by #sales. This supplies instructions for the model, so tag matching happens during summarization. A prompt needs a client picker and user discovery, which limits adoption. A step 10 skill can be discovered from its description and loaded on demand by the model in supporting clients.

KV is eventually consistent. Anyone can read or change this public demo. Only use fictional data and treat note contents as untrusted. Both create and delete call handler.notify.resourcesChanged(). Only opted-in streams on that handler receive changes. Worker isolates do not share the in-memory notification bus. Refresh the list after reconnecting.

## Verification

Typecheck, production build, 14 tests and live Inspector passed. Inspector listed and read the fictional resource, retrieved the tagged prompt and exercised all four tools including cleanup. Locally observed subscriptions/acknowledged then resources/list_changed on creation. With npm run dev, run these in separate Bash terminals, leaving the first open.

```bash
curl -sN http://localhost:5173/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H 'Mcp-Protocol-Version: 2026-07-28' -H 'Mcp-Method: subscriptions/listen' -d '{"id":1,"jsonrpc":"2.0","method":"subscriptions/listen","params":{"notifications":{"resourcesListChanged":true},"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}'

curl -sN http://localhost:5173/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H 'Mcp-Protocol-Version: 2026-07-28' -H 'Mcp-Method: tools/call' -H 'Mcp-Name: create_note' -d '{"id":1,"jsonrpc":"2.0","method":"tools/call","params":{"name":"create_note","arguments":{"title":"Blue Kite","body":"#sales demo"},"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}'
```

Pending in Claude web, Claude Desktop and ChatGPT. Connect the URL, create a fictional #sales note, choose its title in the connector attachment picker if offered and select summarize_notes with tag sales from the prompt picker. If unavailable, use Inspector over Streamable HTTP, list and read the resource and get the prompt. Record actual client support and save cropped screenshots.

## Reflection

- What I learned ? [your words]
- What was hard and how I got past it ? [your words]
- What I will learn next on my own ? [your words]
