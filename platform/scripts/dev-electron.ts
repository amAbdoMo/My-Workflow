import { spawnSync } from "node:child_process";
const electron = require("../src/node_modules/electron") as string;
const { status } = spawnSync(electron, ["."], {
  env: { ...process.env, ELECTRON_START_URL: "http://localhost:3000" },
  stdio: "inherit",
});
process.exitCode = status ?? 1;
