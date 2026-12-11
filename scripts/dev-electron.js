"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_child_process_1 = require("node:child_process");
const electron = require("../src/node_modules/electron");
const { status } = (0, node_child_process_1.spawnSync)(electron, ["."], {
    env: { ...process.env, ELECTRON_START_URL: "http://localhost:3000" },
    stdio: "inherit",
});
process.exitCode = status ?? 1;
