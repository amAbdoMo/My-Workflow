// Hosting installs only the server dependencies. Publish the exact files
// Windows verifies against GitHub, even when the host invokes npm run build.
const { existsSync, readFileSync } = require("node:fs");
const { execSync } = require("node:child_process");
const { MANIFEST, manifestFiles, sha256 } = require("../renderer-update");

if (existsSync("src/node_modules/vite/package.json")) {
  execSync("npm run build:client", { stdio: "inherit" });
} else {
  console.log("Using the published client. To build locally run npm run setup:client first.");
}
const files = manifestFiles(readFileSync("build/" + MANIFEST));
for (const { name, size, hash } of files) {
  const bytes = readFileSync("build/" + name);
  if (bytes.length !== size || sha256(bytes) !== hash) {
    throw new Error("Invalid release file: " + name);
  }
}
console.log("Verified", files.length, "release files");
