# WorkflowY

WorkflowY is a small Windows desktop dashboard for tracking website project deadlines and managing WordPress code snippets.

## Setup

Use Node 22.13 or newer with built-in SQLite and npm. Install the runtime at the root and the React, Vite, TypeScript, test and Electron tooling separately.

```powershell
npm ci
npm run setup:client
```

## Run The Desktop App

Use the desktop shortcut named `WorkflowY`, or run:

```powershell
npm run package:portable
.\dist\WorkflowY\WorkflowY.exe
```

This builds the React app into `app-build` and creates a portable Windows app at `dist\WorkflowY\WorkflowY.exe`.

## TypeScript sources

Edit the React workspace in `src/`, the service worker in `worker/`, and the server, Windows shell, shared models and tools in `platform/`. Run `npm run typecheck` to check all three. Run `npm run compile` after changing platform or worker code. The compiler emits the JavaScript entry points used by Hostinger, scheduled reminders and Electron. Include generated files in release commits so production needs only the three server dependencies.

## Development

For development set WIZARD_DATA_DIR to a disposable private directory before starting the API. In separate terminals run the API and Vite.

```powershell
$env:PORT = "3001"
npm run server:dev
# Second terminal
npm --prefix src run dev
```

Then open the Electron shell against the dev server:

```powershell
npm run dev:electron
```

## Desktop Shortcut

Recreate the Windows desktop, Start menu, and startup shortcuts:

```powershell
npm run package:portable
npm run install:shortcut
```

The startup shortcut launches WorkflowY hidden in the system tray. Closing the window also keeps it in the tray so Windows reminders continue; use **Quit** from the tray menu to stop it completely.

## Build And Test

```powershell
npm run build
npm run typecheck
npm test
npm run test:server
```
