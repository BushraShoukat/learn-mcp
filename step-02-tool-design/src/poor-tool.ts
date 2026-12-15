import { z } from "zod";

// Teaching comparison only. Never register this ambiguous tool on the Worker.
export const poorTool = { name: "do_it", inputSchema: z.object({ data: z.string().optional() }) };
