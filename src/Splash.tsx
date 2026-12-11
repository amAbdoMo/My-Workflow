import { MintSky, useStarfieldPaused } from "./MintStarfield";
import Spacewalk from "./spacewalk.svg?react";
import "./Splash.css";

const messages = {
  checking: "Checking your session…",
  syncing: "Syncing your workspace…",
  offline: "Can’t connect to WorkflowY.",
};

export default function Splash({ status }: { status: keyof typeof messages }) {
  const offline = status === "offline";
  const hidden = useStarfieldPaused();
  return (
    <main className="gate gate-dark launch" data-mint-paused={hidden || offline || undefined}>
      <MintSky layer="workspace" />
      <div className="launch-content">
        <Spacewalk className="launch-art" aria-hidden="true" focusable="false" />
        <h1>Workflow<span>Y</span></h1>
        <p role="status">{messages[status]}</p>
        {offline ? (
          <button className="gate-button" type="button" onClick={() => window.location.reload()}>Retry</button>
        ) : (
          <div className="launch-trail" aria-hidden="true" />
        )}
      </div>
    </main>
  );
}
