import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App";
import LoginGate from "./LoginGate";
import Splash from "./Splash";
import { installWebShim } from "./webShim";
import { isElectron, onUnauthorized } from "./api";
import { bootstrap, initSync, stopSync, trackOfflineEdits } from "./sync";
import { prepareSnippets } from "./prepareSnippets";

installWebShim();

const IS_ELECTRON = isElectron();

function Root() {
  const [status, setStatus] = useState<"checking" | "login" | "offline" | "ready" | "syncing" | "standalone">("checking");
  const [needsSetup, setNeedsSetup] = useState(false);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    onUnauthorized(() => {
      stopSync();
      setStatus("login");
    });
    async function connect() {
      const session = await bootstrap().catch(() => null);
      if (cancelled) return;
      if (!session && !IS_ELECTRON) {
        setStatus("offline");
        return;
      }
      if (session && !session.authenticated) {
        setNeedsSetup(Boolean(session.needsSetup));
        setStatus("login");
        return;
      }
      if (session) initSync(session);
      else trackOfflineEdits();
      await prepareSnippets();
      if (!cancelled) setStatus(session ? "ready" : "standalone");
    }
    connect().catch(() => {
      if (!cancelled) {
        stopSync();
        setStatus("offline");
      }
    });
    return () => {
      cancelled = true;
      stopSync();
      onUnauthorized(null);
    };
  }, [attempt]);

  if (status === "checking" || status === "syncing") return <Splash status={status} />;
  if (status === "login") {
    return <LoginGate needsSetup={needsSetup} onAuthenticated={() => {
      setNeedsSetup(false);
      setStatus("syncing");
      setAttempt(current => current + 1);
    }} />;
  }
  if (status === "offline") return <Splash status="offline" />;

  // "ready" (synced), "standalone" (desktop, server unreachable): run the app.
  return <App />;
}

const container = document.getElementById("root")!;
// Touch browsers can delay :active until tap release. Implicit capture ends on lift or scroll.
container.addEventListener("pointerdown", event => {
  if (event.pointerType !== "touch" || !event.isPrimary || !(event.target instanceof Element)) return;
  const button = event.target.closest("button:enabled:is(.primary-action, .delete-project-confirm, .gate-button)");
  if (!button) return;
  button.setAttribute("data-touch-pressed", "");
  event.target.addEventListener("lostpointercapture", () => button.removeAttribute("data-touch-pressed"), { once: true });
});

const root = ReactDOM.createRoot(container);
root.render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);

// PWA: register the service worker on the web only.
if (!IS_ELECTRON && "serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {});
  });
}
