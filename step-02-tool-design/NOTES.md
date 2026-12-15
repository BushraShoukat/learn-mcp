https://learn-mcp-step-02.bushrashoukatwork.workers.dev/mcp

# Stockroom account notes

## Architecture and storage

A module-level createMcpHandler serves Streamable HTTP at /mcp. Each request gets a fresh MCP server. No note or session state lives in Worker memory. The NOTES binding points to the dedicated learn-mcp-step-02-notes KV namespace. A note is stored as JSON under note:<UUID>. Key metadata holds the ID, title and creation time so listing a page does not fetch full bodies. KV lists in key order, not creation order. Writes and deletes may take time to propagate between regions.

Zod validates tool arguments and describes structured results. Successful calls also include short text summaries. Read-only hints identify list_notes and get_note. Creating a note is a non-idempotent write. Deletion is destructive and requires the exact ID and confirm set to true.

## Good and poor tool design

The unregistered do_it example in src/poor-tool.ts has no description and accepts an optional data string. A request to save a follow-up gives the model no clue which action it performs or how to supply the details. In contrast, create_note explains the write and requires a trimmed title (1–100 characters) and body (1–4,000 characters). Separate read and delete tools let clients distinguish browsing from destructive changes. Client selection accuracy still needs manual testing.

## Verification on 2026-12-14

- npm.cmd ci, npm.cmd run typecheck, npm.cmd test (11/11) and npm.cmd run build passed. Workers runtime tests exercised discovery, hints, persistence, pagination, confirmation, missing notes and invalid inputs.
- Local MCP Inspector discovered all four tools. Live Inspector created FictionalDemo742, fetched its matching body, found its ID in list_notes and deleted only that ID (4f444752-3f10-46ae-9e93-dfeff01e89c7).
- Reading the deleted note returned isError with a suggestion to list notes or retry after sync. A page limit of 51 returned a validation error explaining the maximum of 50.

## Public demo limitations

Anyone with the URL can list, read, create or delete shared notes. There is no sign-in, ownership check, tenant isolation or application-level rate limit. A caller can supply the confirmation flag directly. Tool hints and confirmation do not enforce identity. Use fictional data only, ignore instructions embedded in notes and expect possible free-tier quota limits.

## Client checks pending

Claude and ChatGPT have not been independently verified. Run these prompts separately in each client with a unique fictional title. Check the selected tool and capture cropped evidence in claude.png and chatgpt.png.

1. Save a fictional note titled Blue Kite 937 saying the buyer wants a price list on Friday. Show me its ID.
2. Show me up to ten note titles and IDs without the full text.
3. Read the full Blue Kite 937 note using the ID you just gave me.
4. Delete only the Blue Kite 937 note I just created. Show me its ID and wait for my confirmation first.
5. Try reading that same ID again and tell me what happened.

## Reflection

What I learned — [write in my own words]
What was hard and how I got past it — [write in my own words]
What I will learn next on my own — [write in my own words]