import { useState } from "react";
import type { TransferAccount } from "../platform/shared/contracts";
import { WorkspaceIcon } from "./WorkspaceNavigation";
import WorkspaceSelect from "./WorkspaceSelect";
import { PROVIDERS } from "./mailProviders";

export type Side = "source" | "target";
export type Login = { user: string; pass: string; result?: { ok: boolean; message: string } };
export type Mailbox = Omit<TransferAccount, "user" | "pass"> & { provider: string; accounts: Login[] };
export const emptyLogin = (): Login => ({ user: "", pass: "" });
export const blankMailbox = (): Mailbox => ({
  host: "", port: "993", secure: true, rejectUnauthorized: true, provider: "", accounts: [emptyLogin()],
});
const custom = "Custom IMAP";
const providers = [custom, ...PROVIDERS.map(item => item.name)].map(name => ({ value: name, label: name }));

export function connection(mailbox: Mailbox, login: Login): TransferAccount {
  const { host, port, secure, rejectUnauthorized } = mailbox;
  return { host: host.trim(), port, secure, rejectUnauthorized, user: login.user.trim(), pass: login.pass };
}

export function mailboxError(mailbox: Mailbox) {
  if (!providers.some(p => p.value === mailbox.provider)) return "Choose a mail provider or select Custom IMAP.";
  if (!mailbox.host.trim() || mailbox.host === "mail.yourdomain.com" || /[\s/:]/.test(mailbox.host.trim())) return "Enter the IMAP hostname in Server settings.";
  if (!/^\d+$/.test(mailbox.port) || Number(mailbox.port) < 1 || Number(mailbox.port) > 65535) return "Enter a port between 1 and 65535 in Server settings.";
  for (const [index, account] of mailbox.accounts.entries()) {
    if (!account.user.trim() || !account.pass) return "Enter the username and password for account " + (index + 1) + ".";
  }
  return "";
}

function Password({ value, change }: { value: string; change(value: string): void }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="mail-password">
      <label>Mailbox password
        <input autoComplete="off" value={value} type={shown ? "text" : "password"} placeholder="Password or app password"
          onChange={e => change(e.target.value)} />
      </label>
      <button className="mail-plain" type="button" aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown} onClick={() => setShown(!shown)}><WorkspaceIcon name={shown ? "hidden" : "eye"} /></button>
    </div>
  );
}

interface SetupProps {
  box: Mailbox;
  update(value: Mailbox): void;
  sources?: string[];
  fixedAccounts?: boolean;
  testing: boolean;
}
export function MailboxSetup({ box, update, sources, testing, fixedAccounts }: SetupProps) {
  const [expanded, setExpanded] = useState(!box.host && !!box.provider);
  const [removing, setRemoving] = useState<number | null>(null);
  function server(patch: Partial<Mailbox>) {
    update({ ...box, ...patch, accounts: box.accounts.map(({ user, pass }) => ({ user, pass })) });
  }
  function selectProvider(provider: string) {
    if (provider.toLowerCase() === custom.toLowerCase()) provider = custom;
    const preset = PROVIDERS.find(item => item.name.toLowerCase() === provider.toLowerCase());
    const host = preset?.host === "mail.yourdomain.com" ? "" : preset?.host ?? "";
    setExpanded(provider === custom || (!!preset && !host));
    server({ provider: preset?.name ?? provider, host, port: preset?.port ?? "993", secure: preset?.secure ?? true, rejectUnauthorized: true });
  }
  function login(index: number, patch: Partial<Login>) {
    update({ ...box, accounts: box.accounts.map((item, i) => i === index ? { ...item, ...patch, result: undefined } : item) });
  }

  return (
    <fieldset className="mail-fields" disabled={testing}>
      <label>Mail provider
        <WorkspaceSelect editable filterOnly label="Mail provider" disabled={testing} value={box.provider} options={providers}
          placeholder="Search mail providers" onChange={selectProvider} />
      </label>
      {box.accounts.map((account, i) => (
        <div className="mail-login" key={i}>
          {(box.accounts.length > 1 || sources?.[i]) && (
            <div className="mail-line">
              <strong>{sources?.[i] ? "From " + sources[i] : "Account " + (i + 1)}</strong>
              {!fixedAccounts && box.accounts.length > 1 && (removing === i ? (
                <div className="mail-inline">
                  <button type="button" className="mail-link" onClick={() => setRemoving(null)}>Keep</button>
                  <button type="button" className="mail-link mail-danger" onClick={() => {
                    update({ ...box, accounts: box.accounts.filter((_, n) => i !== n) });
                    setRemoving(null);
                  }}>Remove</button>
                </div>
              ) : (
                <button type="button" className="mail-plain" aria-label={"Remove account " + (i + 1)} onClick={() => setRemoving(i)}>
                  <WorkspaceIcon name="trash" />
                </button>
              ))}
            </div>
          )}
          <label>Email or username
            <input autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="name@example.com" value={account.user}
              onChange={e => login(i, { user: e.target.value })} />
          </label>
          <Password value={account.pass} change={pass => login(i, { pass })} />
          {account.result && <div role="status" className={account.result.ok ? "mail-good" : "mail-danger"}>
            <WorkspaceIcon name={account.result.ok ? "check" : "warning"} />{account.result.message}
          </div>}
        </div>
      ))}
      <div className="mail-options">
        {!fixedAccounts && <button type="button" className="mail-link" onClick={() => update({ ...box, accounts: [...box.accounts, emptyLogin()] })}>
          <WorkspaceIcon name="plus" />Add account
        </button>}
        <button type="button" className="mail-link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <WorkspaceIcon name="settings" />Server settings<WorkspaceIcon name="down" />
        </button>
      </div>
      {expanded && (
        <div className="mail-server">
          <label>IMAP host<input placeholder="imap.example.com" autoCapitalize="none" spellCheck={false} value={box.host}
            onChange={e => server({ host: e.target.value, provider: custom })} /></label>
          <label>Port<input inputMode="numeric" value={box.port} onChange={e => server({ port: e.target.value })} /></label>
          <label><input type="checkbox" checked={box.secure} onChange={e => server({ secure: e.target.checked })} />Use SSL/TLS</label>
          <label><input type="checkbox" checked={!box.rejectUnauthorized} onChange={e => server({ rejectUnauthorized: !e.target.checked })} />Allow self-signed certificates</label>
          {!box.rejectUnauthorized && <p className="mail-danger">Certificate verification is off for this connection.</p>}
        </div>
      )}
    </fieldset>
  );
}
