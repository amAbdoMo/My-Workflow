# Deploying WorkflowY to workflow.abdom.me

## What this is

The same React app you run in Electron, served from a small Node.js backend:

- **Login**: first visit asks you to create the login (username + password, min 8 chars). Session cookie lasts 30 days and slides while you use the app — active months never log you out.
- **Data sync**: every schedule/client/todo/snippet/note/settings key syncs with last-write-wins per key. Change data on any device; signed-in devices fetch only changed keys on startup, focus and server events. A visible page checks every 30 seconds if disconnected and every five minutes on a healthy stream.
- **IMAP migration/backups**: runs server-side now, so web and mobile get the same features as desktop (no folder picker — backup sets live on the server).
- **PWA**: installable on Android/iOS (Add to Home Screen), works offline for the shell.

## Hostinger setup (Deploy Web App)

1. Push this project to GitHub (the repo root is this folder).
2. In hPanel → Websites → **Add Website → Deploy Web App**, connect the GitHub repo.
   - Runtime: **Node.js 22.13+ with native SQLite**
   - Start command: `npm start` (runs `node server/index.js`)
   - Domain: `workflow.abdom.me`
3. Set environment variables:
   - `WIZARD_DATA_DIR` — a persistent path outside deploys if possible (defaults to `~/wizard-data`, which holds your login hash, store, and secret key).
   - `WIZARD_CRON_SECRET` — optional override for the reminder cron credential. Never commit it.
   - `WIZARD_IMAP_MAX_BYTES` optionally limits total server mailbox backup storage. Unset or zero leaves it uncapped. Reaching the limit stops the export without deleting existing files.
   - `PORT` — usually injected by Hostinger automatically.
4. Build with `npm run build` locally or in CI. Publish the generated JavaScript in the root, `server/`, `scripts/`, `shared/` and `public/` along with `build/`. Keep `platform/` and `worker/` as the sources. The server serves `build/` (falls back to `app-build/`).
5. Enable SSL (Let's Encrypt) so cookies are marked Secure.

### Required reminder cron

In Hostinger's dashboard for `workflow.abdom.me`, open **Advanced → Cron Jobs**. Schedule `scripts/scan-reminders.js` from the current Node.js deployment every minute (`* * * * *`). Use the Node version and deployment path shown in Hostinger. If you override `WIZARD_CRON_SECRET`, load the same value for the cron job as for the web app.

The command calls the live app so scans use the same store and duplicate protection as the in-process scheduler. It creates a cron-only key in the deployment's persistent data directory on its first run unless an override is configured. Its output lists notifications created and push requests accepted or failed. A successful run with no reminders due reports zero for each count.

### Updating code

Push to GitHub → Hostinger redeploys (code sync: local → hosting). Data lives in `WIZARD_DATA_DIR` and survives deploys.

Project owner preference: deploy completed, tested WorkflowY changes by default so they can be checked live. For frontend changes, rebuild and include the updated `build/` assets (new files require `git add -f` because that directory is ignored), then verify the hosted page serves the new bundle before reporting it as live.

### Updating the Windows renderer

The portable Windows app checks for the website's renderer build at startup and every five minutes while running. It verifies the deployed manifest against `main` on GitHub and downloads changed assets to the local installation. The app opens the downloaded build on the next launch or when reopened from the tray with no edit or migration in progress. It keeps the current build available offline.

Commit `build/desktop-renderer.json` along with the assets from `npm run build`. Publish only the current build. Run `npm ci` and `npm run setup:client` locally first. On the host install only the root package. There, `npm run build` checks all published hashes without rebuilding the client. Hosting serves the release manifest, and the Windows app downloads the matching original assets from GitHub. Verify that `/desktop-renderer.json` is live and matches GitHub.

The Windows executable, Electron main process, and native bridges use the portable packaging flow. Quit the app before running `npm run build:desktop` for those changes. Save your work before using **tray → Reload** to open a downloaded renderer build immediately.

### Background notification checks

- Reminder pushes use `web-push`'s top-level `urgency: "high"` option and a 12-hour TTL. Setting only `headers.Urgency` does not work: the library overwrites that header with its default normal urgency.
- The priority fix is server-side. Redeploy/restart the Node backend; no React rebuild or phone resubscription is required for this change alone.
- Run `npm run test:notifications` to check the actual outgoing HTTP headers for scheduled and test reminders without sending real pushes.
- After deployment, schedule a future reminder, leave Chrome in the background, and lock the phone. Check whether the notification appears without reopening Chrome. Repeat after the phone has been idle for several minutes.
- Push-service acceptance is not confirmation of phone receipt or display. If alerts remain delayed, check Chrome's notification/background battery permissions and the required reminder cron above. High urgency cannot override a force-stopped browser, disabled notifications, or an offline phone.

## Desktop ↔ hosting data sync (enabled)

The desktop app now syncs too:

- On startup it checks `https://workflow.abdom.me`; the first run shows the same login screen, and the session token is stored locally in the desktop app.
- On first sync the desktop pushes its existing local data to the server (initial migration), then keeps both sides in sync with last-write-wins per key.
- If the server is unreachable, the desktop app simply runs standalone with local data — nothing breaks offline.

Server requirement for this to work: set `WIZARD_ALLOWED_ORIGIN=*` in the Hostinger environment variables (the desktop page is a `file://` origin, so its `Origin` header is `null`; `*` covers it — fine for a single-user API protected by your login).

## Connecting a Pro product

Changing **Settings → Edit product → Editions** to **Free** pauses Pro key verification, renewals and Pro downloads. Existing keys stay stored and resume when Pro returns, subject to revocation and expiry. Free installs use the Free update connector without a key. Switching editions in WorkflowY does not change code already installed on customer sites.

When a product has a single release history, switching its edition carries over versions and changelogs. Hosted ZIP files keep their original edition. Withdraw a paused ZIP before uploading a replacement for the new edition. If both editions have their own history, the hidden history returns when you select **Free + Pro** again.

Open Products, add a Pro or Free + Pro product, then choose **Settings → Verify Pro licenses**. Copy the product ID. Each edition pair shares one product ID. Under **Licenses → Issue a key**, issue a separate key for each customer and save the full key when it appears. Lost keys can be revoked and replaced.

Send an HTTPS POST to `https://workflow.abdom.me/api/licenses/verify` with JSON content type. Send the customer's key in the request body. Keep it out of URLs and logs. This endpoint needs no WorkflowY account or administrator token.

```json
{"productId":"YOUR_PRODUCT_ID","key":"CUSTOMER_KEY","installation":"example.com"}
```

An active key returns `{"valid":true,"expires":"2030-12-31"}` or a null expiry for lifetime access. Expiration dates include the full UTC day. Unknown, revoked, expired, mismatched and over-limit keys return `{"valid":false}`. Treat network failures separately so customers can retry.

New keys default to one installation. The first successful check reserves a slot for the supplied domain or stable device ID. Tell customers what the client sends. These identifiers are client-reported and can be copied. Use **Licenses** to change the limit or release an old installation before moving sites. A released site can reclaim a free slot if it still has the key. Older keys keep unlimited access (limit 0) and allow key-only checks until you set a limit.

Product details and releases sync through the workspace. License records live in the private `product_licenses` table in `workspace.sqlite`. Back up the database with SQLite's backup tools. Device JSON exports and legacy exports exclude license records. Archiving a product leaves its licenses active. Revoke keys explicitly to end access.

## Importing releases and delivering updates

### Automatic plugin import

**Products → GitHub import** shows the latest scan. Choose **Scan now** to check immediately or **Pause imports** to stop adding products. A manual scan still works while paused. Pausing stops discovery and private scans. Existing public release sync continues.

This single-owner installation uses the public GitHub account `amAbdoMo`. Set `WIZARD_GITHUB_OWNER` before startup to use another account. The server checks on startup and every six hours through the scheduler or reminder cron. Automatic discovery only runs after account setup. It looks for a WordPress plugin header in root PHP files in public PHP or WordPress/plugin repositories, skipping forks, disabled and archived repositories. It checks up to 500 recently pushed repositories, up to 12 root PHP files per candidate and one plugin per repository.

New public products start as Free with release sync enabled. The header supplies the name and description. Version history uses published GitHub releases. Nothing is published to customers. Existing and archived products are kept, and deleting an imported product prevents reimport. If a name conflicts, link the repository under **Settings → Edit product** or rename the existing product and scan again. The scan preferences and import history are in the private SQLite database.

### Private WordPress plugins

The installed Windows app uses the signed-in GitHub CLI at `%ProgramFiles%/GitHub CLI/gh.exe` for the owner `amAbdoMo`. The app checks for private plugins on startup and every six hours while signed in to WorkflowY. It sends plugin names, descriptions, versions, repository IDs and links, release notes and download counts to your private workspace. The CLI keeps your GitHub credentials on the PC. Plugin source files and release archives stay out of the report.

Choose **Products → GitHub import → Scan now** from any device. A web request waits for Windows if the app is closed. The updated native bridge requires a full Windows app restart after installation. New private plugins default to Pro. Existing products keep their edition, notes and license settings. Private repository labels describe the last discovery result.

For checks while Windows is off, open **Products → GitHub import → Import while Windows is off** over HTTPS. Use a [fine-grained token](https://github.com/settings/personal-access-tokens/new) for the configured owner. Select only the private plugin repositories and grant read-only [Contents](https://docs.github.com/en/rest/repos/contents#get-repository-content) and [Metadata](https://docs.github.com/en/rest/repos/repos#list-repositories-for-the-authenticated-user) access. **Connect and import** must find a private plugin before switching to server scans. The token is encrypted in a server-only SQLite table using a key derived from `secret.key`. Protect both files and their backups. Under **Manage server access**, replace the token or remove it to resume Windows scans. Revoke unused tokens on GitHub.

An optional hosting environment variable `WIZARD_GITHUB_TOKEN` takes precedence and disables in-app credential changes. Restart after changing it. Removing the override restores any previously saved connection. Keep tokens out of repository URLs and client configuration.

### Release sync and hosting

1. In **Products → Settings → Edit product**, enter a public GitHub repository and enable **Sync GitHub releases**. WorkflowY checks on setup and every six hours through the running server or reminder cron. **Settings → Sync now** checks on demand. The importer scans up to 500 recent GitHub entries for stable releases, including changelogs. It imports into Free unless the product is Pro only. It keeps existing edits. Deleted releases can return on the next sync.
2. In **Releases → Add version**, enter a version and changelog. For automatic updates, use one to four numeric parts such as `1.2.0` and attach a ZIP. **Save draft** keeps it private. **Publish release** makes it available to connected installations. Without a ZIP, publishing just records the release. Use **Edit version** to attach a file later. Imports never publish files. The limits are 32 MiB compressed, 150 MiB unpacked and 10,000 entries. Keep the private `WIZARD_DATA_DIR/product-packages` directory in your database backups. Keep Pro files out of public repositories and public download links.
3. The highest published version in each edition is offered. Archiving pauses updates and sync. **Withdraw ZIP** removes the file while keeping release history. An earlier published version may remain available. WorkflowY verifies Pro access at both check and download time.

### WordPress plugins

Expand **Settings → Connect WordPress or another app**. Choose the edition, put the [PHP connector](https://workflow.abdom.me/api/updates/wordpress) beside the main plugin file, and copy the generated registration code into that file. For Pro, replace the sample option name with your plugin's customer license setting. Add the following header with the actual product ID.

```
Update URI: https://workflow.abdom.me/products/PRODUCT_ID
```

Install the connected version once and enable auto-updates on the site's Plugins screen. Ship the same plugin folder, connector and registration in every future ZIP. Match the plugin header version to the published release.

### Other apps

POST JSON to `https://workflow.abdom.me/api/updates/check` with `productId`, `edition` (Free or Pro), installed `version`, `installation` and the Pro customer's `key` when applicable. When `update` is true, POST the same fields with the offered version to `https://workflow.abdom.me/api/updates/download`. Check the ZIP against the returned SHA-256 before installing.

### Statistics and renewals

The product header reports update checks separately for each edition. A connected status reflects a check received in the last 30 days. It cannot confirm that a site enabled automatic installation. **Releases** counts installations seen in the past 30 days and completed ZIP transfers. GitHub asset download totals are separate and cover the stable releases scanned. Only connected clients can report installations.

**Payments → License renewals** shows keys expiring in the next 30 days and those expired in the last 30 days. The reminder is due at 09:00 UTC seven days before expiry. A settled payment or a custom payment reminder suppresses the default alert. **Add payment** prefills the customer and product. Enter the amount and record the payment yourself. Use **Manage key → Edit expiry** to extend access. WorkflowY never charges customers automatically.

## Storage and rollback

On first startup the server verifies a byte-for-byte copy of store.json under backups/before-sqlite-<digest>.json in the private data directory. It imports and compares every entry inside one transaction. workspace.sqlite then owns the workspace. Keep the entire private directory backed up, including credentials, subscriptions and reminder state. The old JSON stays frozen.

To roll back, stop writes and pause cron first. Save a separate backup of the current private directory. While the new code is still present, run `node scripts/export-legacy-store.js /private/path/current.json` with the same WIZARD_DATA_DIR and a new output filename. Verify that export and use it as store.json before starting the old server from tag workflowy-before-platform-70754e5. For an intentional pre-migration restore, use the verified pre-migration snapshot instead. Archive workspace.sqlite while stopped before upgrading again so later JSON edits are imported. Roll back the Windows renderer from the matching saved copy as well.

## Local test

```
npm ci
npm run setup:client
npm run build
# Set WIZARD_DATA_DIR to an isolated folder before testing
npm start            # http://localhost:3000
```

## TypeScript sources for web/PWA

| File | Purpose |
| --- | --- |
| `platform/server/index.ts` | Express API: auth, LWW data store, IMAP, SSE progress |
| `platform/server/auth.ts` | scrypt credentials, HMAC 30-day sliding session, bearer tokens |
| `platform/server/store.ts` | SQLite workspace, transactional migration, last-write-wins merge |
| `platform/server/imap-service.ts` | IMAP engine ported from Electron |
| `src/api.ts` | API base + fetch helper (cookie on web, token in Electron) |
| `src/sync.ts` | localStorage interceptor + LWW pull/push engine |
| `src/webShim.ts` | Web implementations of wizardStorage/wizardApp/wizardImap |
| `src/LoginGate.tsx/.css` | Setup + login screen |
| `worker/service-worker.ts` | App-shell caching for offline PWA |

Desktop behavior is unchanged: Electron keeps its real bridges and never loads these shims.
