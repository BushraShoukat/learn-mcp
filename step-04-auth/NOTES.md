https://learn-mcp-step-04.bushrashoukatwork.workers.dev/mcp

## Company sign-in

Better Auth stores identity, grants, keys and membership in AUTH_DB (D1). Run npm install and copy .dev.vars.example to .dev.vars with a new private random secret. The deployed URL is pinned in src/auth.ts so Host cannot change the issuer. The test suite uses that origin inside the Workers runtime. Regenerate a fresh schema for comparison with npx auth generate --config ./schema.ts --output candidate.sql. Review changes before writing another numbered migration. Apply to local D1 first.

The organization plugin creates membership endpoints. Registration provisions a personal company with an admin membership. OAuth uses the MCP provider, PKCE, company selection after login and consent. The selected company is the consent reference and becomes the orgId access-token claim. JWT supplies signing keys. Automatic session JWT headers are off. The guard checks signature, issuer, audience, expiry and mcp scope before checking current membership in D1. It rejects other browser origins. Public discovery and login remain available.

ChatGPT's documented client ID uses https://chatgpt.com/oauth/client.json. CIMD allows only pinned HTTPS documents with manual redirects and conditional revalidation. Dynamic registration is enabled as a fallback. Confirm the actual registration mechanism used by each client in its connection flow. No client success claimed.

## Isolation

AsyncLocalStorage carries the verified identity for one request. Every KV key starts with org:<orgId>:user:<userId>:note:. Resources and lists use the same prefix. Private requests disable shared notifications to avoid exposing activity across users. The admin tool checks role before querying company members. Removing or demoting a user changes the next request. Private responses use no-store.

## Evidence and limitations

26 Workers tests passed, including a DCR authorization-code exchange with PKCE, consent and a real local access token. Tests cover missing and invalid tokens, expiry, wrong audience, redirects, origins, membership changes, cross-user and cross-company reads and deletes. Typecheck and build passed. The live endpoint returned 401 with a challenge. Both discovery documents returned 200 and advertised the expected resource and issuer. A live API test registered a fictional client, signed up a fictional user, selected a company, granted consent, exchanged the PKCE code and received five tools over authenticated MCP (HTTP 200). A mismatched redirect produced an error on the trusted origin. The checks left three test client registrations and one fictional user in D1. Browser sign-in and screenshots in Claude and ChatGPT remain pending. Use fictional credentials only. Public demo registration lacks verified email and production abuse controls. Enterprise SSO is outside this demo.

## Project defence (up to five minutes)

Recording link ? [add your link]

1. Can you demonstrate sign-in, create a note and show what another user sees?
2. How does the token become a specific KV key on a get_note call?
3. Why does an admin demotion take effect with an unexpired token?
4. Which error or test changed your design and how did you verify the fix?

## Reflection

- What I learned ? [your words]
- What was hard and how I got past it ? [your words]
- What I will learn next on my own ? [your words]
