import { useState } from "react";
import { createPortal } from "react-dom";
import { WorkspaceDialog, WorkspaceIcon } from "./WorkspaceNavigation";
import { DNS_RECORDS } from "./mailProviders";
import type { TransferEvent } from "../platform/shared/contracts";
import type { Mailbox } from "./MailboxSetup";

export type LogEntry = TransferEvent & { at: string };

function DnsReference({ box, title }: { box: Mailbox; title: string }) {
  const [copied, setCopied] = useState("");
  const records = Object.hasOwn(DNS_RECORDS, box.host) ? DNS_RECORDS[box.host] : null;
  if (!records) return null;
  const rows = [
    ...records.mx.map(mx => ["MX", "@", mx.priority + " " + mx.value]),
    ["SPF · TXT", "@", records.spf],
    ...records.dkim.split("\n").map(name => ["DKIM", name, "Get the record type and value from your provider."]),
    ["DMARC · TXT", "_dmarc", records.dmarc],
  ];
  return (
    <div className="mail-dns">
      <h3>{title} · {box.provider}</h3>
      {rows.map(([type, name, value]) => (
        <div key={type + name + value}>
          <strong>{type} · {name}</strong><code>{value}</code>
          {type !== "DKIM" && <button type="button" className="mail-link" onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(value);
            } catch { setCopied("failed"); }
          }}>{copied === value ? "Copied" : "Copy"}</button>}
        </div>
      ))}
      {copied === "failed" && <p role="alert">Select the record text to copy it manually.</p>}
    </div>
  );
}

interface ToolProps {
  tool: "help" | "activity";
  close(): void;
  clear(): void;
  logs: LogEntry[];
  source?: Mailbox;
  target?: Mailbox;
}
export function MailTools({ tool, close, clear, logs, source, target }: ToolProps) {
  const title = tool === "help" ? "Help & DNS" : "Activity";
  return createPortal(
    <div className="modal-backdrop workspace-drawer mail-workspace mail-overlay" onClick={close}>
      <WorkspaceDialog className="modal mail-tools" aria-label={title} onDismiss={close} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{title}</h2>
          <button type="button" className="icon-action" aria-label="Close" onClick={close}><WorkspaceIcon name="close" /></button>
        </div>
        {tool === "help" ? (
          <>
            <h3>Before you start</h3>
            <ul>
              <li>Enable IMAP at your provider. If your provider requires an app password, use it in the password field.</li>
              <li>Choose Custom IMAP to enter a server address and port. Use a separate transfer for each server.</li>
              <li>Create destination mailboxes first. Accounts are paired in the order shown on the review screen.</li>
              <li>Migration skips messages with matching Message-ID headers in the destination folder. Restoring an .eml backup can create duplicates.</li>
              <li>Check your copied messages and mail delivery before changing MX records.</li>
            </ul>
            <h3>DNS reference</h3>
            <p>Examples appear for supported providers as you select them. Confirm the exact records for your domain with your provider before using them.</p>
            {source && <DnsReference box={source} title="Source" />}
            {target && <DnsReference box={target} title="Destination" />}
          </>
        ) : <>
          <div className="mail-line"><span>{logs.length} {logs.length === 1 ? "event" : "events"}</span>
            <button className="mail-link" type="button" disabled={!logs.length} onClick={clear}>Clear log</button>
          </div>
          {!logs.length && <p>Connection tests and transfer updates will appear here.</p>}
          <div role="log">{logs.map((entry, i) => (
            <div className="mail-event" key={logs.length - i} data-level={entry.level}>
              <time>{new Date(entry.at).toLocaleTimeString()}</time><span>{entry.message}</span>
            </div>
          ))}</div>
        </>}
      </WorkspaceDialog>
    </div>,
    document.querySelector(".app") ?? document.body
  );
}

export function MailIllustration() {
  return (
    <svg className="mail-art" viewBox="0 0 280 146" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="mail-wing" x1="0" y1="0" x2=".85" y2="1">
          <stop stopColor="#eefffc" /><stop offset=".54" stopColor="#78f7d7" /><stop offset="1" stopColor="#38afa9" />
        </linearGradient>
      </defs>
      <path d="M-4 115C51 131 114 83 78 76S49 147 144 86" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 6" strokeLinecap="round" />
      <g transform="rotate(-9 166 68)" strokeLinejoin="round">
        <path d="m105 54 127-31-92 55Z" fill="url(#mail-wing)" />
        <path d="m140 78 92-55-84 86Z" fill="#268e95" />
        <path d="m148 109 12-34 72-52Z" fill="#237782" />
        <path d="m148 109 10-32 17 17Z" fill="#56c5bc" />
        <path d="m158 77 74-54-38 97Z" fill="url(#mail-wing)" stroke="#c0fff0" strokeWidth=".7" />
        <path d="m105 54 127-31-74 54" stroke="#e2fffa" strokeWidth="1.3" />
      </g>
      <image href="./mint-giant.webp" x="40" y="23" width="50" height="31.25" style={{ filter: "hue-rotate(67deg)" }} />
      <g fill="currentColor" style={{ filter: "drop-shadow(0 0 3px currentColor)" }}>
        <path d="M123 6l1 9 8 1-8 1-1 9-1-9-8-1 8-1Z" />
        <circle cx="249" cy="90" r="2" />
        <circle cx="28" cy="68" r="1.5" />
      </g>
    </svg>
  );
}
