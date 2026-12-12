# Step 00 readiness check

## Tool versions

- Node.js `v24.24.0`
- npm `11.21.3` via `npm.cmd` in PowerShell
- Git `2.56.1.windows.2`
- Cloudflare CLI `1.1.0` verified with `npx.cmd cf --version` using the npm cache.

## Results

I completed a guided readiness assessment and use Codex in VS Code. Independent checks are still pending.

| Check | Passed? | What I read or demonstrated | Still pending |
| --- | --- | --- | --- |
| 1. Git and GitHub | Partial | I signed in to GitHub Desktop, forked and cloned the repo. Codex verified that `origin` points to `BushraShoukat/learn-mcp` for fetch and push. | Review and explain the diff, commit on `main`, tag `step-00-done`, push and verify both on GitHub. |
| 2. The terminal | Partial | I checked the tool versions, set `STOCKROOM_ENV=dev` in PowerShell and confirmed that a separate terminal did not retain it. I reviewed environment variables with guidance. I authorized Cloudflare CLI `1.1.0` in the browser, and `npx.cmd cf auth whoami` confirmed the login. | Explain why the variable was absent in the new terminal. |
| 3. Reading TypeScript | Guided review | I reviewed how `checkStock` validates input with Zod and uses promises, `async`, `await` and `fetch`. | Answer the three questions independently without running the function. |
| 4. HTTP, JSON and APIs | Partial | I ran the GitHub API exercise and identified status `200`, content type `application/json` and default branch `main`. I reviewed HTTP responses with guidance. | Record my prediction for a missing repository. |
| 5. SQL basics | Guided review | I reviewed `JOIN`, `WHERE`, `SUM`, `GROUP BY`, primary keys and foreign keys. The example returned Karachi Foods with sales of 500. | Predict the result independently and explain how the keys connect the tables. |
| 6. Keeping secrets safe | Partial | I verified the `.dev.vars` rules in `.gitignore` and reviewed secret storage, API key rotation and revocation. | Explain local and deployed secret storage and the first action after a leak in my own words. |
| 7. Working with Claude in a Claude project | Pending | I use Codex in VS Code. | Complete the Claude project or Desktop Code tab exercise, review permissions, approve a plan, use `build-mcp-server` and check GitHub Desktop history. |

## Reflection

- **What I learned:** I learned how to configure a development environment, work with GitHub repositories, validate incoming data, make API requests and authenticate the Cloudflare CLI.
- **What was difficult:** Understanding TypeScript and asynchronous programming was initially challenging. I overcame this by relating the concepts to my existing knowledge of Python and Java.
- **What I will learn next:** I want to independently understand MCP architecture, tool execution, local testing and cloud deployment.
