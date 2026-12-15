import { migrate, seed } from "./manage.ts";
import { onBranch } from "./target.ts";

const [, , command, ...args] = process.argv;
const branch = args[0] === "--step-05" ? "step-05" : "dev";
if (branch === "step-05") args.shift();

await onBranch(branch, async client => {
  if (command === "seed" && args.length === 1) {
    await seed(client, args[0]);
  } else if (command === "migrate" && !args.length) {
    await migrate(client);
  } else {
    throw Error("Expected migrate or seed with an organization ID.");
  }
  console.log("Completed", command, "on", branch);
});
