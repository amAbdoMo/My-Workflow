import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { WorkspaceDialog, WorkspaceIcon } from "./WorkspaceNavigation";
import { MintSky } from "./MintStarfield";

export function ProductDrawer({ title, context, close, children }: {
  title: string; context: string; close(): void; children: ReactNode;
}) {
  return createPortal(
    <div className="modal-backdrop workspace-drawer mint-drawer product-drawer" onClick={close}>
      <WorkspaceDialog className="modal" aria-label={title} onDismiss={close} onClick={event => event.stopPropagation()}>
        <div className="modal-header">
          <MintSky layer="feature" scene="products" />
          <div><p className="card-kicker">{context}</p><h2>{title}</h2></div>
          <button type="button" className="icon-action" onClick={close} aria-label="Close"><WorkspaceIcon name="close" /></button>
        </div>
        {children}
        <MintSky layer="drawer" scene="products" />
      </WorkspaceDialog>
    </div>, document.querySelector(".app") ?? document.body
  );
}

export function CopyText({ label, text }: { label: string; text: string }) {
  const [status, setStatus] = useState("");
  return <button type="button" className="secondary-action" onClick={async () => {
    try { await navigator.clipboard.writeText(text); setStatus("Copied"); }
    catch { setStatus("Copy failed"); }
  }} onBlur={() => setStatus("")}>
    <WorkspaceIcon name={status === "Copied" ? "check" : "copy"} /><span aria-live="polite">{status || label}</span>
  </button>;
}

export function PackageArt() {
  return (
    <svg viewBox="0 0 260 186" className="product-art" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="pack-glass" x2="1" y2=".7">
          <stop stopColor="#e6fff8"/><stop offset=".43" stopColor="#72f1d0"/><stop offset="1" stopColor="#32a9b4"/>
        </linearGradient>
        <linearGradient id="pack-edge" x2="1" y2=".2">
          <stop stopColor="#48c7be"/><stop offset=".5" stopColor="#288aa5"/><stop offset=".5" stopColor="#337097"/><stop offset="1" stopColor="#183865"/>
        </linearGradient>
        <linearGradient id="pack-lilac" x2=".8" y2="1">
          <stop stopColor="#d2d1ff"/><stop offset=".5" stopColor="#928af1"/><stop offset="1" stopColor="#5652b9"/>
        </linearGradient>
        <path id="pack-tile" d="M54 54Q47 50 55 46L122 14Q130 10 138 14L205 46Q213 50 206 54L138 88Q130 92 122 88Z"/>
        <path id="pack-side" d="M51 50V62Q51 65 56 68L122 101Q130 105 138 101L204 68Q209 65 209 62V50Z"/>
      </defs>
      <ellipse cx="130" cy="104" rx="122" ry="48" transform="rotate(-22 130 104)" stroke="currentColor" opacity=".3" strokeDasharray="3 5"/>
      <g transform="translate(0 70)">
        <use href="#pack-side" fill="#45458f"/><use href="#pack-tile" fill="url(#pack-lilac)" stroke="#c1c7ff"/>
      </g>
      <g transform="translate(0 35)">
        <use href="#pack-side" fill="url(#pack-edge)"/><use href="#pack-tile" fill="#47a3cb" stroke="#91e6ff"/>
      </g>
      <g className="product-lid">
        <use href="#pack-side" fill="url(#pack-edge)"/><use href="#pack-tile" fill="url(#pack-glass)" stroke="#d9fff6" strokeWidth="1.6"/>
        <path d="m113 42-19 9 19 9m34-18 19 9-19 9m-9-24-16 30" stroke="#166675" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M145 92l14-7m6-3 4-2" stroke="#84ffde" strokeLinecap="round" strokeWidth="3"/>
      </g>
      <path d="M36 69q0 10 10 10-10 0-10 10 0-10-10-10 10 0 10-10M219 10q0 12 12 12-12 0-12 12 0-12-12-12 12 0 12-12M218 119q0 6 6 6-6 0-6 6 0-6-6-6 6 0 6-6" fill="currentColor"/>
      <circle cx="54" cy="150" r="5" fill="url(#pack-lilac)" /><circle cx="239" cy="87" r="4" fill="url(#pack-glass)"/>
    </svg>
  );
}
