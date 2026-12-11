"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
// Hosting installs only the server dependencies. Publish the exact files
// Windows verifies against GitHub, even when the host invokes npm run build.
const node_fs_1 = require("node:fs");
const node_child_process_1 = require("node:child_process");
const renderer_update_1 = require("../renderer-update");
if ((0, node_fs_1.existsSync)("src/node_modules/vite/package.json")) {
    (0, node_child_process_1.execSync)("npm run build:client", { stdio: "inherit" });
}
else {
    console.log("Using the published client. To build locally run npm run setup:client first.");
}
const files = (0, renderer_update_1.manifestFiles)((0, node_fs_1.readFileSync)("build/" + renderer_update_1.MANIFEST));
for (const { name, size, hash } of files) {
    const bytes = (0, node_fs_1.readFileSync)("build/" + name);
    if (bytes.length !== size || (0, renderer_update_1.sha256)(bytes) !== hash) {
        throw new Error("Invalid release file: " + name);
    }
}
console.log("Verified", files.length, "release files");
