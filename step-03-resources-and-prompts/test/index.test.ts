import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

async function request(name?: string, args = {}, id = 1, op?: string) {
  const method = op ?? (name ? "tools/call" : "tools/list");
  const version = "2026-07-28";
  const response = await exports.default.fetch("http://localhost/mcp", {
    method: "POST",
    headers: {
      Host: 'localhost',
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "Mcp-Protocol-Version": version,
      "Mcp-Method": method,
      ...(name && { "Mcp-Name": name }),
    },
    body: JSON.stringify({
      jsonrpc: "2.0", id, method,
      params: {
        _meta: {
          "io.modelcontextprotocol/protocolVersion": version,
          "io.modelcontextprotocol/clientCapabilities": {},
        },
        ...(op === "resources/read" ? args : name && { name, arguments: args }),
      },
    }),
  });
  const body = await response.text();
  expect(response.status, body).toBe(200);
  const reply: unknown = JSON.parse(body);
  expect(reply).toMatchObject({ id, jsonrpc: "2.0" });
  return reply;
}


it("exposes exactly four tools with side effect hints", async () => {
  expect(await request()).toMatchObject({ result: { tools: [
    { name: "create_note", annotations: { readOnlyHint: false, destructiveHint: false } },
    { name: "list_notes", annotations: { readOnlyHint: true } },
    { name: "get_note", annotations: { readOnlyHint: true } },
    { name: "delete_note", annotations: { destructiveHint: true } },
  ] } });
});

async function create(title: string) {
  const reply = await request("create_note", { title, body: "Fictional follow-up" });
  expect(reply).toMatchObject({ result: { structuredContent: { title, id: expect.any(String) } } });
  return (reply as { result: { structuredContent: { id: string } } }).result.structuredContent.id;
}

it("persists between requests and checks confirmation before deletion", async () => {
  const id = await create("Demo");
  expect(await request("delete_note", { id })).toMatchObject({ result: { isError: true } });
  expect(await request("get_note", { id })).toMatchObject({
    result: { structuredContent: { id, title: "Demo", body: "Fictional follow-up" } },
  });
  expect(await request("delete_note", { id, confirm: true })).toMatchObject({
    result: { structuredContent: { id, deleted: true } },
  });
  for (const name of ["get_note", "delete_note"]) {
    expect(await request(name, name === "get_note" ? { id } : { id, confirm: true })).toMatchObject({
      result: { isError: true, content: [{ text: expect.stringContaining("list_notes") }] },
    });
  }
});

it("pages summaries without bodies", async () => {
  const ids = [await create("First"), await create("Second")].sort();
  const first = await request("list_notes", { limit: 1 });
  const { notes, nextCursor } = (first as {
    result: { structuredContent: { notes: unknown[], nextCursor: string } }
  }).result.structuredContent;
  expect(notes[0]).not.toHaveProperty("body");
  expect(notes).toMatchObject([{ id: ids[0] }]);
  expect(nextCursor).toBeTruthy();
  expect(await request("list_notes", { cursor: nextCursor })).toMatchObject({
    result: { structuredContent: { notes: [{ id: ids[1] }] } },
  });
  for (const id of ids) await request("delete_note", { id, confirm: true });
});

it.each([
  ["create_note", {}], ["create_note", { title: " ", body: "x" }],
  ["create_note", { title: "x", body: "a".repeat(4001) }],
  ["list_notes", { limit: 51 }], ["list_notes", { limit: 0 }],
  ["get_note", { id: "bad" }], ["delete_note", { id: "bad", confirm: true }],
  ["list_notes", { extra: true }],
] as const)("rejects invalid %s input", async (name, args) => {
  expect(await request(name, args)).toMatchObject({ result: { isError: true } });
});

it("lists, reads and removes a note resource", async () => {
  const id = await create("Fiction");
  const uri = "note://" + id;
  expect(await request(undefined, {}, 1, "resources/list")).toMatchObject({
    result: { resources: [{ uri, name: "Fiction" }] },
  });
  expect(await request(uri, { uri }, 1, "resources/read")).toMatchObject({
    result: { contents: [{ uri, text: "Fictional follow-up" }] },
  });
  await request("delete_note", { id, confirm: true });
  expect(await request(undefined, {}, 1, "resources/list")).toMatchObject({ result: { resources: [] } });
});
it.each([{}, { tag: "sales" }])("builds a safe prompt %j", async args => {
  expect(await request("summarize_notes", args, 1, "prompts/get")).toMatchObject({
    result: { messages: [{ content: { text: expect.stringContaining(args.tag ? "#sales" : "list_notes") } }] },
  });
});
