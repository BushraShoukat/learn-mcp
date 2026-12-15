import { DatabaseSync } from "node:sqlite";
import { makeAuth } from "./src/auth";
import { randomBytes } from "node:crypto";
// Only for CLI schema introspection. The Worker uses D1.
export const auth = makeAuth(new DatabaseSync(":memory:") as unknown as D1Database, randomBytes(32).toString("hex"));
