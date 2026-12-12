import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

function createServer() {
  const server = new McpServer({ name: "learn-mcp-step-01", version: "1.0.0" });

  server.registerTool("greet", {
    description: "Return a friendly greeting for a person by name.",
    inputSchema: z.object({ name: z.string().trim().min(1).max(100) }),
    outputSchema: z.object({ greeting: z.string() }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, ({ name }) => {
    const greeting = `Hello, ${name}!`;
    return {
      content: [{ type: "text", text: greeting }],
      structuredContent: { greeting },
    };
  });

  server.registerTool("get_time", {
    description: "Get the current date and time in an IANA timezone, defaulting to UTC.",
    inputSchema: z.object({
      timezone: z.string().trim().min(1).max(100).optional()
        .describe("An IANA name such as Asia/Karachi"),
    }),
    outputSchema: z.object({ timezone: z.string(), time: z.string() }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, ({ timezone = "UTC" }) => {
    try {
      // Intl also accepts numeric offsets, but this tool expects a named zone.
      if (/^[+-]/.test(timezone)) throw new RangeError();
      const time = new Intl.DateTimeFormat("en-GB", {
        timeZone: timezone, dateStyle: "medium", timeStyle: "medium",
      }).format(new Date());
      return {
        content: [{ type: "text", text: `${time} (${timezone})` }],
        structuredContent: { timezone, time },
      };
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return {
        isError: true,
        content: [{ type: "text", text: "Invalid timezone. Try Asia/Karachi or UTC." }],
      };
    }
  });

  return server;
}

// Share the HTTP handler. Each request gets its own server and transport.
const handler = createMcpHandler(createServer, { route: "/mcp" });
export default { fetch: handler } satisfies ExportedHandler;
