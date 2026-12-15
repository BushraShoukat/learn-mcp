import { SignJWT, generateKeyPair, exportJWK } from "jose";
let signing: CryptoKey;
import { beforeAll, vi, afterEach } from "vitest";
import { env } from "cloudflare:workers";
import { makeAuth, origin, resource, metadata } from "../src/auth";
import sql from "../migrations/0001_auth.sql?raw";

let bearer = "";
let other = "";
let secondCompany = "";
const company = "company1";
async function mint(sub = "alice", orgId = company, aud = resource, delta = 600) {
  return new SignJWT({ sub, orgId, scope: "mcp", aud, iss: origin + "/api/auth",
    client_id: "test", azp: "test", jti: crypto.randomUUID(),
    exp: Math.floor(Date.now()/1000) + delta,
  }).setIssuedAt().setProtectedHeader({alg:"EdDSA",typ:"at+jwt",kid:"test"}).sign(signing);
}
beforeAll(async () => {
  const db = env.AUTH_DB;
  await db.batch(sql.split(";").map(s => s.trim()).filter(Boolean).map(s => db.prepare(s)));
  for (const id of ["alice","bob"]) {
    await db.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES (?,?,?,0,1,1)")
      .bind(id,id,id+"@example.test").run();
  }
  for (const id of [company, "company2"]) {
    await db.prepare("INSERT INTO organization(id,name,slug,createdAt) VALUES (?,?,?,1)").bind(id,id,id).run();
  }
  for (const [user,org,role] of [["alice",company,"admin"],["bob",company,"member"],["alice","company2","member"]]) {
    await db.prepare("INSERT INTO member(id,userId,organizationId,role,createdAt) VALUES (?,?,?,?,1)")
      .bind(user+org,user,org,role).run();
  }
  const pair = await generateKeyPair("EdDSA");
  signing = pair.privateKey;
  await db.prepare("INSERT INTO jwks(id, publicKey, privateKey, createdAt, alg) VALUES (?,?,?,?,?)")
    .bind("test", JSON.stringify(await exportJWK(pair.publicKey)), "unused", Date.now(), "EdDSA").run();
  bearer = await mint();
  other = await mint("bob");
  secondCompany = await mint("alice","company2");
});
afterEach(() => vi.unstubAllGlobals());
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

async function request(name?: string, args = {}, id = 1, op?: string, token = bearer) {
  const method = op ?? (name ? "tools/call" : "tools/list");
  const version = "2026-07-28";
  const response = await exports.default.fetch(resource, {
    method: "POST",
    headers: {
      Host: new URL(origin).host, Authorization: "Bearer " + token,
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


it("exposes notes and admin tools with side effect hints", async () => {
  expect(await request()).toMatchObject({ result: { tools: [
    { name: "create_note", annotations: { readOnlyHint: false, destructiveHint: false } },
    { name: "list_notes", annotations: { readOnlyHint: true } },
    { name: "get_note", annotations: { readOnlyHint: true } },
    { name: "delete_note", annotations: { destructiveHint: true } },
    { name: "list_company_members" },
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
it("isolates both user and organization across tools and resources", async () => {
  const id = await create("Private");
  expect(await request("list_company_members")).toMatchObject({result:{structuredContent:{members:[{name:"alice"},{name:"bob"}]}}});
  for (const token of [other,secondCompany]) {
    const call = (name: string, args = {}, method?: string) => request(name,args,1,method,token);
    expect(await call("get_note",{id})).toMatchObject({result:{isError:true}});
    expect(await call("delete_note",{id,confirm:true})).toMatchObject({result:{isError:true}});
    expect(await call("list_notes")).toMatchObject({result:{structuredContent:{notes:[]}}});
    expect(await call("",{},"resources/list")).toMatchObject({result:{resources:[]}});
    const uri = "note://"+id;
    expect(await call(uri,{uri},"resources/read")).toHaveProperty("error");
    expect(await call("list_company_members")).toMatchObject({result:{isError:true}});
  }
  expect(await request("get_note",{id})).toHaveProperty("result.structuredContent");
});

it("protects discovery and requires valid audience and expiry", async () => {
  for (const token of ["", "invalid", await mint("alice",company,origin+"/wrong"), await mint("alice",company,resource,-500)]) {
    const response = await exports.default.fetch(resource, {method:"POST",headers: token ? {Authorization:"Bearer "+token}:{}});
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain("resource_metadata");
  }
  for (const suffix of ["oauth-protected-resource/mcp","oauth-authorization-server/api/auth"]) {
    const res = await exports.default.fetch(origin+"/.well-known/"+suffix);
    expect(res.status).toBe(200);
    const doc = await res.json();
    expect(doc).toMatchObject(suffix.includes("protected") ? {resource} : {issuer:origin+"/api/auth"});
  }
});
it("creates a personal company at registration", async () => {
  const res = await exports.default.fetch(origin+"/api/auth/sign-up/email", {
    method:"POST", headers:{"Content-Type":"application/json", Origin:origin},
    body:JSON.stringify({name:"Demo",email:"demo@example.com",password:crypto.randomUUID()})
  });
  expect(res.status).toBe(200);
  const {user} = await res.json<{user:{id:string}}>();
  expect(await env.AUTH_DB.prepare("SELECT role FROM member WHERE userId=?").bind(user.id).first("role")).toBe("admin");
});
it.each([301,302,303,307,308,304])("CIMD status %i", async status => {
  vi.stubGlobal("fetch", async () => new Response(null,{status}));
  const result = metadata("https://chatgpt.com/oauth/client.json");
  if (status === 304) expect((await result).status).toBe(304);
  else await expect(result).rejects.toThrow("Redirect refused");
});
it("blocks unrelated origins and metadata destinations", async () => {
  await expect(metadata("https://example.org/client.json")).rejects.toThrow("Unsupported");
  const res = await exports.default.fetch(resource, { headers: { Origin:"https://example.org" } });
  expect(res.status).toBe(403);
});
it("checks the caller's current membership", async () => {
  await env.AUTH_DB.prepare("UPDATE member SET role='member' WHERE userId='alice'").run();
  expect(await request("list_company_members")).toMatchObject({result:{isError:true}});
  await env.AUTH_DB.prepare("DELETE FROM member WHERE userId='alice'").run();
  const res = await exports.default.fetch(resource,{method:"POST",headers:{Authorization:"Bearer "+bearer}});
  expect(res.status).toBe(403);
});
