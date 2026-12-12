import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

async function request(name?: string, args = {}, id = 1) {
  const method = name ? "tools/call" : "tools/list";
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
        ...(name && { name, arguments: args }),
      },
    }),
  });
  const body = await response.text();
  expect(response.status, body).toBe(200);
  const reply: unknown = JSON.parse(body);
  expect(reply).toMatchObject({ id, jsonrpc: "2.0" });
  return reply;
}

it("lists both tools", async () => {
  expect(await request()).toMatchObject({
    result: { tools: [{ name: "greet" }, { name: "get_time" }] },
  });
});

it("keeps 20 concurrent greetings separate", async () => {
  await Promise.all(Array.from({ length: 20 }, async (_, i) => {
    const name = `Guest ${i + 1}`;
    const greeting = `Hello, ${name}!`;
    expect(await request("greet", { name }, i + 1)).toMatchObject({
      result: {
        content: [{ type: "text", text: greeting }],
        structuredContent: { greeting },
      },
    });
  }));
});

it.each([{}, { name: " " }])("rejects invalid names %j", async (args) => {
  expect(await request("greet", args)).toMatchObject({ result: { isError: true } });
});

it.each(["UTC", "Asia/Karachi"])("returns the time in %s", async (timezone) => {
  const args = timezone === "UTC" ? {} : { timezone };
  expect(await request("get_time", args)).toMatchObject({
    result: { structuredContent: { timezone, time: expect.stringMatching(/\d\d:\d\d:\d\d/) } },
  });
});

it("suggests a valid timezone", async () => {
  expect(await request("get_time", { timezone: "Invalid/City" })).toMatchObject({
    result: { isError: true, content: [{ text: expect.stringContaining("Asia/Karachi") }] },
  });
});
