import type { MailBackup, TransferEvent, TransferSummary } from "../platform/shared/contracts";
import { memo, useState } from "react";
import { isElectron } from "./api";
import { WorkspaceHeading, WorkspaceIcon } from "./WorkspaceNavigation";
import WorkspaceSelect from "./WorkspaceSelect";
import { MintSky } from "./MintStarfield";

const EMPTY_IMAP_SHARED = { host: "", port: "993", secure: true, rejectUnauthorized: true };
const EMPTY_IMAP_ACCOUNT = { user: "", pass: "" };
const PROVIDERS = [
  { name: "Gmail", host: "imap.gmail.com", port: "993", secure: true },
  { name: "Outlook / Hotmail", host: "outlook.office365.com", port: "993", secure: true },
  { name: "Yahoo Mail", host: "imap.mail.yahoo.com", port: "993", secure: true },
  { name: "iCloud", host: "imap.mail.me.com", port: "993", secure: true },
  { name: "AOL", host: "imap.aol.com", port: "993", secure: true },
  { name: "GMX", host: "imap.gmx.com", port: "993", secure: true },
  { name: "Mail.com", host: "imap.mail.com", port: "993", secure: true },
  { name: "Zoho Mail", host: "imap.zoho.com", port: "993", secure: true },
  { name: "Yandex Mail", host: "imap.yandex.com", port: "993", secure: true },
  { name: "Fastmail", host: "imap.fastmail.com", port: "993", secure: true },
  { name: "Proton Mail (Bridge)", host: "127.0.0.1", port: "1143", secure: false },
  { name: "Hostinger", host: "imap.hostinger.com", port: "993", secure: true },
  { name: "Bluehost (cPanel)", host: "mail.yourdomain.com", port: "993", secure: true },
  { name: "Bluehost Pro (Titan)", host: "imap.titan.email", port: "993", secure: true },
  { name: "Titan", host: "imap.titan.email", port: "993", secure: true },
  { name: "cPanel / WHM", host: "mail.yourdomain.com", port: "993", secure: true },
  { name: "GoDaddy", host: "imap.secureserver.net", port: "993", secure: true },
  { name: "SiteGround", host: "mail.yourdomain.com", port: "993", secure: true },
  { name: "DreamHost", host: "mail.yourdomain.com", port: "993", secure: true },
  { name: "Namecheap Private Email", host: "imap.privateemail.com", port: "993", secure: true },
  { name: "IONOS", host: "imap.ionos.com", port: "993", secure: true },
  { name: "Rackspace", host: "imap.emailsrvr.com", port: "993", secure: true },
];

const DNS_RECORDS: Record<string, { mx: { priority: number; value: string }[]; spf: string; dkim: string; dmarc: string }> = {
  "imap.gmail.com": {
    mx: [{ priority: 1, value: "ASPMX.L.GOOGLE.com" }, { priority: 5, value: "ALT1.ASPMX.L.GOOGLE.com" }, { priority: 5, value: "ALT2.ASPMX.L.GOOGLE.com" }, { priority: 10, value: "ALT3.ASPMX.L.GOOGLE.com" }, { priority: 10, value: "ALT4.ASPMX.L.GOOGLE.com" }],
    spf: "v=spf1 include:_spf.google.com ~all",
    dkim: "google._domainkey",
    dmarc: "v=DMARC1; p=quarantine; pct=100; rua=mailto:d@rua.googlemail.com",
  },
  "outlook.office365.com": {
    mx: [{ priority: 0, value: "yourdomain-com.mail.protection.outlook.com" }],
    spf: "v=spf1 include:spf.protection.outlook.com ~all",
    dkim: "selector1-_domainkey\nselector2-_domainkey",
    dmarc: "v=DMARC1; p=none; pct=100",
  },
  "imap.mail.yahoo.com": {
    mx: [{ priority: 1, value: "mta5.am0.yahoodns.net" }, { priority: 1, value: "mta6.am0.yahoodns.net" }, { priority: 1, value: "mta7.am0.yahoodns.net" }],
    spf: "v=spf1 include:spf.mail.yahoo.com ~all",
    dkim: "yahoo._domainkey",
    dmarc: "v=DMARC1; p=reject; pct=100; rua=mailto:d@rua.yahoo.com",
  },
  "imap.mail.me.com": {
    mx: [{ priority: 10, value: "mx01.mail.icloud.com" }, { priority: 10, value: "mx02.mail.icloud.com" }],
    spf: "v=spf1 include:icloud.com ~all",
    dkim: "sig1._domainkey\nsig2._domainkey",
    dmarc: "v=DMARC1; p=quarantine; pct=100",
  },
  "imap.aol.com": {
    mx: [{ priority: 10, value: "mailin-01.mx.aol.com" }, { priority: 10, value: "mailin-02.mx.aol.com" }, { priority: 10, value: "mailin-03.mx.aol.com" }, { priority: 10, value: "mailin-04.mx.aol.com" }],
    spf: "v=spf1 include:spf.mail.aol.com ~all",
    dkim: "aol._domainkey",
    dmarc: "v=DMARC1; p=reject; pct=100",
  },
  "imap.gmx.com": {
    mx: [{ priority: 10, value: "mx01.emig.gmx.net" }, { priority: 10, value: "mx02.emig.gmx.net" }, { priority: 10, value: "mx03.emig.gmx.net" }],
    spf: "v=spf1 include:_spf.gmx.com ~all",
    dkim: "gmx._domainkey",
    dmarc: "v=DMARC1; p=none; pct=100",
  },
  "imap.mail.com": {
    mx: [{ priority: 10, value: "mx01.mail.com" }, { priority: 10, value: "mx02.mail.com" }],
    spf: "v=spf1 include:_spf.mail.com ~all",
    dkim: "mailcom._domainkey",
    dmarc: "v=DMARC1; p=none; pct=100",
  },
  "imap.zoho.com": {
    mx: [{ priority: 10, value: "mx.zoho.com" }, { priority: 20, value: "mx2.zoho.com" }, { priority: 50, value: "mx3.zoho.com" }],
    spf: "v=spf1 include:zoho.com ~all",
    dkim: "zoho._domainkey",
    dmarc: "v=DMARC1; p=none; pct=100",
  },
  "imap.yandex.com": {
    mx: [{ priority: 10, value: "mx.yandex.com" }],
    spf: "v=spf1 include:_spf.yandex.com ~all",
    dkim: "mail._domainkey",
    dmarc: "v=DMARC1; p=none; pct=100",
  },
  "imap.fastmail.com": {
    mx: [{ priority: 10, value: "in1-smtp.messagingengine.com" }, { priority: 20, value: "in2-smtp.messagingengine.com" }],
    spf: "v=spf1 include:spf.messagingengine.com ~all",
    dkim: "dkim._domainkey.fastmail.com\ndkim2._domainkey.fastmail.com",
    dmarc: "v=DMARC1; p=reject; pct=100",
  },
  "imap.ionos.com": {
    mx: [{ priority: 10, value: "mx00.ionos.com" }, { priority: 10, value: "mx01.ionos.com" }],
    spf: "v=spf1 include:spf.ionos.com ~all",
    dkim: "ionos._domainkey",
    dmarc: "v=DMARC1; p=none; pct=100",
  },
  "imap.privateemail.com": {
    mx: [{ priority: 10, value: "mx01.nameshield.net" }, { priority: 20, value: "mx02.nameshield.net" }],
    spf: "v=spf1 include:spf.privateemail.com ~all",
    dkim: "privateemail._domainkey",
    dmarc: "v=DMARC1; p=none; pct=100",
  },
  "imap.emailsrvr.com": {
    mx: [{ priority: 10, value: "mx1.emailsrvr.com" }, { priority: 20, value: "mx2.emailsrvr.com" }],
    spf: "v=spf1 include:spf.emailsrvr.com ~all",
    dkim: "emailsrvr._domainkey",
    dmarc: "v=DMARC1; p=none; pct=100",
  },
  "imap.hostinger.com": {
    mx: [{ priority: 1, value: "mx1.hostinger.com" }, { priority: 5, value: "mx2.hostinger.com" }],
    spf: "v=spf1 include:_spf.hostinger.com ~all",
    dkim: "hostinger._domainkey",
    dmarc: "v=DMARC1; p=none; pct=100",
  },
  "127.0.0.1": {
    mx: [{ priority: 10, value: "mail.yourdomain.com" }],
    spf: "v=spf1 mx ~all",
    dkim: "proton._domainkey",
    dmarc: "v=DMARC1; p=none; pct=100",
  },
};

export default memo(function EmailMigration({ active }: { active: boolean }) {
  const [imapSourceShared, setImapSourceShared] = useState({ ...EMPTY_IMAP_SHARED });
  const [imapSourceAccounts, setImapSourceAccounts] = useState([{ ...EMPTY_IMAP_ACCOUNT }]);
  const [imapTargetShared, setImapTargetShared] = useState({ ...EMPTY_IMAP_SHARED });
  const [imapTargetAccounts, setImapTargetAccounts] = useState([{ ...EMPTY_IMAP_ACCOUNT }]);
  const [imapLogs, setImapLogs] = useState<(TransferEvent & { at: string })[]>([]);
  const [imapTesting, setImapTesting] = useState("");
  const [imapMigrating, setImapMigrating] = useState(false);
  const [imapPaused, setImapPaused] = useState(false);
  const [imapSummary, setImapSummary] = useState<TransferSummary | null>(null);
  const [imapProviderOpen, setImapProviderOpen] = useState("");
  const [imapProviderSearch, setImapProviderSearch] = useState("");
  const [imapShowDns, setImapShowDns] = useState(false);
  const [dnsCopiedKey, setDnsCopiedKey] = useState("");
  const [backups, setBackups] = useState<MailBackup[]>([]);
  const [backupId, setBackupId] = useState("");
  const [imapDateFrom, setImapDateFrom] = useState("");
  const [imapDateTo, setImapDateTo] = useState("");

  function updateImapShared(side: string, field: keyof typeof EMPTY_IMAP_SHARED, value: string | boolean) {
    const setter = side === "source" ? setImapSourceShared : setImapTargetShared;
    setter((current) => ({ ...current, [field]: value }));
  }

  function updateImapAccount(side: string, index: number, field: keyof typeof EMPTY_IMAP_ACCOUNT, value: string) {
    const setter = side === "source" ? setImapSourceAccounts : setImapTargetAccounts;
    setter((current) => current.map((acc, i) => (i === index ? { ...acc, [field]: value } : acc)));
  }

  function addImapAccountPair() {
    setImapSourceAccounts((current) => [...current, { ...EMPTY_IMAP_ACCOUNT }]);
    setImapTargetAccounts((current) => [...current, { ...EMPTY_IMAP_ACCOUNT }]);
  }

  function removeImapAccountPair(index: number) {
    setImapSourceAccounts((current) => current.filter((_, i) => i !== index));
    setImapTargetAccounts((current) => current.filter((_, i) => i !== index));
  }

  function addImapLog(update: TransferEvent) {
    setImapLogs((current) => [{ at: new Date().toISOString(), level: "info", ...update }, ...current].slice(0, 240));
  }

  async function handleTestImap(side: string, index: number) {
    const shared = side === "source" ? imapSourceShared : imapTargetShared;
    const accounts = side === "source" ? imapSourceAccounts : imapTargetAccounts;
    const account = { ...shared, ...accounts[index] };

    if (!window.wizardImap?.testConnection) {
      addImapLog({ level: "error", message: "Email migration is only available in the desktop app." });
      return;
    }

    const testKey = `${side}-${index}`;
    setImapTesting(testKey);
    addImapLog({ level: "info", message: `Testing ${side} account #${index + 1}.` });

    try {
      const result = await window.wizardImap.testConnection(account);
      addImapLog({ level: "success", message: `Connection OK. ${result.folders} folders visible.` });
    } catch (error) {
      addImapLog({ level: "error", message: error instanceof Error ? error.message : "Connection failed." });
    } finally {
      setImapTesting("");
    }
  }

  async function handleStartImapMigration() {
    if (!window.wizardImap?.startMigration) {
      addImapLog({ level: "error", message: "Email migration is only available in the desktop app." });
      return;
    }

    const pairs = imapSourceAccounts.map((acc, i) => ({
      source: { ...imapSourceShared, ...acc },
      target: { ...imapTargetShared, ...(imapTargetAccounts[i] || { ...EMPTY_IMAP_ACCOUNT }) },
    }));

    setImapMigrating(true);
    setImapPaused(false);
    setImapSummary(null);
    setImapLogs([]);

    const stopListening = window.wizardImap.onProgress((update) => {
      addImapLog(update);
      if (update.summary) setImapSummary(update.summary);
      if (update.type === "paused") setImapPaused(true);
      if (update.type === "resumed" || update.type === "cancelled") setImapPaused(false);
    });

    try {
      const result = await window.wizardImap.startMigration({ pairs, dateFrom: imapDateFrom, dateTo: imapDateTo });
      if (result?.ok) {
        addImapLog({ level: "success", message: "Migration completed. Check the destination mailbox before changing MX records." });
      }
      if (result?.summary) setImapSummary(result.summary);
    } catch (error) {
      addImapLog({ level: "error", message: error instanceof Error ? error.message : "Migration failed." });
    } finally {
      stopListening?.();
      setImapMigrating(false);
      setImapPaused(false);
    }
  }

  function handlePauseImapMigration() {
    window.wizardImap?.pauseMigration();
  }

  function handleResumeImapMigration() {
    window.wizardImap?.resumeMigration();
  }

  function handleCancelImapMigration() {
    window.wizardImap?.cancelMigration();
  }

  async function handleExportBackup() {
    if (!window.wizardImap?.exportBackup) {
      addImapLog({ level: "error", message: "Email backup is only available in the desktop app." });
      return;
    }
    const pairs = imapSourceAccounts.map((acc) => ({ source: { ...imapSourceShared, ...acc } }));
    if (!pairs.length) {
      addImapLog({ level: "error", message: "No source accounts configured." });
      return;
    }
    setImapMigrating(true);
    setImapPaused(false);
    setImapSummary(null);
    setImapLogs([]);
    const stopListening = window.wizardImap.onProgress((update) => {
      addImapLog(update);
      if (update.summary) setImapSummary(update.summary);
      if (update.type === "paused") setImapPaused(true);
      if (update.type === "resumed" || update.type === "cancelled") setImapPaused(false);
    });
    try {
      const result = await window.wizardImap.exportBackup({ pairs, dateFrom: imapDateFrom, dateTo: imapDateTo });
      if (result?.ok) addImapLog({ level: "success", message: `Backup saved. ${result.total} messages exported.` });
    } catch (error) {
      addImapLog({ level: "error", message: error instanceof Error ? error.message : "Backup failed." });
    } finally {
      stopListening?.();
      setImapMigrating(false);
      setImapPaused(false);
    }
  }

  async function chooseBackup() {
    if (isElectron()) return handleImportBackup();
    try {
      const list = (await window.wizardImap.listBackups!()).filter(item => item.createdAt);
      if (!list.length) throw new Error("No complete backups on the server.");
      setBackups(list);
      setBackupId(list[0].id);
    } catch (error) {
      addImapLog({ level: "error", message: String(error) });
    }
  }

  async function handleImportBackup() {
    setBackups([]);
    if (!window.wizardImap?.importBackup) {
      addImapLog({ level: "error", message: "Email restore is only available in the desktop app." });
      return;
    }
    const pairs = imapTargetAccounts.map((acc) => ({ target: { ...imapTargetShared, ...acc } }));
    if (!pairs.length) {
      addImapLog({ level: "error", message: "No target accounts configured." });
      return;
    }
    setImapMigrating(true);
    setImapPaused(false);
    setImapSummary(null);
    setImapLogs([]);
    const stopListening = window.wizardImap.onProgress((update) => {
      addImapLog(update);
      if (update.summary) setImapSummary(update.summary);
      if (update.type === "paused") setImapPaused(true);
      if (update.type === "resumed" || update.type === "cancelled") setImapPaused(false);
    });
    try {
      const result = await window.wizardImap.importBackup({ pairs, backupId, dateFrom: imapDateFrom, dateTo: imapDateTo });
      if (result?.ok) addImapLog({ level: "success", message: `Restore complete. ${result.total} messages imported.` });
    } catch (error) {
      addImapLog({ level: "error", message: error instanceof Error ? error.message : "Restore failed." });
    } finally {
      stopListening?.();
      setImapMigrating(false);
      setImapPaused(false);
    }
  }

  if (!active) return null;
  return (
    <section className="email-migration-view" aria-label="Email migration">
      {backups.length > 0 && (
        <div className="bento-card" role="group" aria-label="Choose server backup">
          <label>Server backup
            <WorkspaceSelect label="Server backup" value={backupId} onChange={setBackupId}
              options={backups.map(item => ({
                value: item.id,
                label: new Date(item.createdAt).toLocaleString() + " (" + item.total + " messages)",
              }))} />
          </label>
          <button type="button" className="primary-action" disabled={imapMigrating} onClick={handleImportBackup}>Restore backup</button>
          <button type="button" className="secondary-action" onClick={() => setBackups([])}>Cancel</button>
        </div>
      )}
      <WorkspaceHeading title="Email Migration" description="Copy IMAP mailboxes between providers." />
      <div className="bento-card migration-steps mint-feature" aria-label="Transfer sequence">
        <MintSky layer="feature" scene="email" />
        <ol><li>Connect</li><li>Test</li><li>Transfer</li></ol>
        <span className="muted">{isElectron() ? "Runs in the desktop app." : "Runs through the WorkflowY server."} Mailbox passwords are not saved.</span>
      </div>
      <section className="email-account-grid">
        {([
          ["source", "Source mailbox", imapSourceShared, imapSourceAccounts, setImapSourceAccounts],
          ["target", "Destination mailbox", imapTargetShared, imapTargetAccounts, setImapTargetAccounts],
        ] as const).map(([side, title, shared, accounts, setAccounts]) => (
          <article className="email-account-card" key={side}>
            <div className="email-account-head">
              <WorkspaceIcon name={side === "source" ? "inbox" : "send"} />
              <div>
                <h2>{title}</h2>
                <p className="muted">{side === "source" ? "Copy messages from this provider" : "Copy messages to this provider"}</p>
              </div>
            </div>

            <div className="email-fields email-fields-shared">
              <label className="email-provider-label">
                Mail provider
                <div className="client-select" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setImapProviderOpen(""); }}>
                  <button className="client-select-button" type="button" aria-haspopup="listbox" aria-expanded={imapProviderOpen === side} onClick={() => { setImapProviderOpen((current) => (current === side ? "" : side)); setImapProviderSearch(""); }}>
                    <span>{PROVIDERS.find((p) => p.host === shared.host)?.name || "Select a provider"}</span>
                    <WorkspaceIcon name="down" />
                  </button>
                  {imapProviderOpen === side && (
                    <div className="client-select-menu" role="listbox">
                      <div className="client-search-wrapper">
                        <input className="client-search-input" type="text" placeholder="Search providers…" value={imapProviderSearch} onChange={(e) => setImapProviderSearch(e.target.value)} autoFocus />
                      </div>
                      {PROVIDERS.filter((p) => p.name.toLowerCase().includes(imapProviderSearch.toLowerCase())).map((provider) => (
                        <button className={shared.host === provider.host ? "client-option client-option-active" : "client-option"} type="button" role="option" aria-selected={shared.host === provider.host} key={provider.name} onClick={() => { updateImapShared(side, "host", provider.host); updateImapShared(side, "port", provider.port); updateImapShared(side, "secure", provider.secure); setImapProviderOpen(""); }}>
                          <span>{provider.name}</span>
                          <b className="client-option-count">{provider.host}</b>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </label>
              <label>
                IMAP host
                <input value={shared.host} placeholder="imap.example.com" onChange={(event) => updateImapShared(side, "host", event.target.value)} />
              </label>
              <label>
                Port
                <input value={shared.port} inputMode="numeric" placeholder="993" onChange={(event) => updateImapShared(side, "port", event.target.value)} />
              </label>
              <label className="email-checkbox-row">
                <span className={`email-toggle${shared.secure ? " email-toggle-on" : ""}`} role="switch" aria-checked={shared.secure} tabIndex={0} onClick={() => updateImapShared(side, "secure", !shared.secure)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); updateImapShared(side, "secure", !shared.secure); }}}>
                  <span className="email-toggle-track"><span className="email-toggle-thumb" /></span>
                </span>
                Use SSL/TLS
              </label>
              <label className="email-checkbox-row">
                <span className={`email-toggle${!shared.rejectUnauthorized ? " email-toggle-on" : ""}`} role="switch" aria-checked={!shared.rejectUnauthorized} tabIndex={0} onClick={() => updateImapShared(side, "rejectUnauthorized", !shared.rejectUnauthorized)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); updateImapShared(side, "rejectUnauthorized", !shared.rejectUnauthorized); }}}>
                  <span className="email-toggle-track"><span className="email-toggle-thumb" /></span>
                </span>
                Allow self-signed certificates
            </label>
          </div>

            <div className="email-account-list">
              <p className="email-account-list-title">Accounts</p>
              {accounts.map((acc, index) => (
                <div className="email-account-row" key={index}>
                  <span className="email-account-number">{index + 1}</span>
                  <div className="email-account-fields">
                    <input aria-label="Email or username" value={acc.user} placeholder="Email / username" onChange={(e) => { updateImapAccount(side, index, "user", e.target.value); }} />
                    <input aria-label="Mailbox password" value={acc.pass} type="password" placeholder="Password" onChange={(e) => updateImapAccount(side, index, "pass", e.target.value)} />
                  </div>
                  <button className="secondary-action" type="button" onClick={() => handleTestImap(side, index)} disabled={imapMigrating || Boolean(imapTesting)}>
                    {imapTesting === `${side}-${index}` ? "Testing…" : "Test connection"}
                  </button>
                  {side === "source" && accounts.length > 1 && (
                    <button className="icon-action" type="button" onClick={() => removeImapAccountPair(index)} disabled={imapMigrating} title="Remove">
                      <WorkspaceIcon name="close" />
                    </button>
                  )}
                </div>
              ))}
              {side === "source" && !imapMigrating && (
                <button className="email-add-account" type="button" onClick={addImapAccountPair}>
                  + Add account
                </button>
              )}
            </div>
          </article>
        ))}
      </section>

      <section className="bento-card migration-controls" aria-label="Transfer controls">
        <div><p className="card-kicker">Date range (optional)</p>
          <div className="email-date-filters">
            <label>
              <span>From</span>
              <input type="text" inputMode="numeric" placeholder="Enter the date" value={imapDateFrom} onChange={(e) => setImapDateFrom(e.target.value)} />
            </label>
            <label>
              <span>To</span>
              <input type="text" inputMode="numeric" placeholder="Enter the date" value={imapDateTo} onChange={(e) => setImapDateTo(e.target.value)} />
            </label>
          </div>
        </div>
          <div className="email-hero-actions">
            {!imapMigrating ? (
              <>
                <button className="primary-action" type="button" onClick={handleStartImapMigration} disabled={Boolean(imapTesting)}>
                  Start Migration
                </button>
                <button className="secondary-action" type="button" onClick={handleExportBackup} disabled={Boolean(imapTesting)}>
                  Backup to .eml
                </button>
                <button className="secondary-action" type="button" onClick={chooseBackup} disabled={Boolean(imapTesting)}>
                  Restore from .eml
                </button>
              </>
            ) : (
              <>
                {imapPaused ? (
                  <button className="primary-action" type="button" onClick={handleResumeImapMigration}>
                    Resume
                  </button>
                ) : (
                  <button className="secondary-action" type="button" onClick={handlePauseImapMigration}>
                    Pause
                  </button>
                )}
                <button className="secondary-action" type="button" onClick={handleCancelImapMigration}>
                  Cancel
                </button>
              </>
            )}
            <button className="secondary-action" type="button" onClick={() => setImapLogs([])} disabled={imapLogs.length === 0}>
              Clear Logs
            </button>
          </div>
      </section>

      <section className="email-progress-grid">
        <article className="email-summary-card">
          <p className="card-kicker">Migration summary</p>
          <div className="email-summary-stats">
            <div>
              <span>Folders</span>
              <strong>{imapSummary?.folders || 0}</strong>
            </div>
            <div>
              <span>Messages</span>
              <strong>{imapSummary?.total || 0}</strong>
            </div>
            <div>
              <span>Copied</span>
              <strong>{imapSummary?.copied || 0}</strong>
            </div>
            <div>
              <span>Skipped</span>
              <strong>{imapSummary?.skipped || 0}</strong>
            </div>
            <div>
              <span>Failed</span>
              <strong>{imapSummary?.failed || 0}</strong>
            </div>
          </div>
        </article>

        <article className="email-log-card">
          <div className="email-log-head">
            <div>
              <p className="card-kicker">Live log</p>
              <h2>{imapMigrating ? "Migration running" : "Ready"}</h2>
            </div>
            <span>{imapLogs.length} events</span>
          </div>
          <div className="email-log-list" role="log" aria-live="polite">
            {imapLogs.length === 0 ? (
              <p className="muted">Test both mailboxes, then start the migration.</p>
            ) : (
              imapLogs.map((entry, index) => (
                <div className={`email-log-row email-log-${entry.level || "info"}`} key={`${entry.at}-${index}`}>
                  <span>{new Date(entry.at).toLocaleTimeString()}</span>
                  <p>{entry.message}</p>
                </div>
              ))
            )}
          </div>
        </article>
      </section>

      <section className="email-dns-section">
        <article className="email-summary-card">
          <div className="email-dns-header">
            <p className="card-kicker">DNS Records</p>
            <label className="email-checkbox-row email-dns-toggle-row">
              <span className={`email-toggle${imapShowDns ? " email-toggle-on" : ""}`} role="switch" aria-checked={imapShowDns} tabIndex={0} onClick={() => setImapShowDns((c) => !c)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setImapShowDns((c) => !c); }}}>
                <span className="email-toggle-track"><span className="email-toggle-thumb" /></span>
              </span>
              Show DNS records
            </label>
          </div>
          {imapShowDns && (
            <div className="email-dns-stacked">
              {([["Source", imapSourceShared], ["Target", imapTargetShared]] as const).map(([label, shared]) => {
                if (!shared.host || !DNS_RECORDS[shared.host]) return null;
                const records = DNS_RECORDS[shared.host];
                const provider = PROVIDERS.find((p) => p.host === shared.host);
                const rows: { name: string; type: string; value: string; placeholder?: boolean }[] = [];
                if (records.mx) {
                  records.mx.forEach((m) => rows.push({ name: "@", type: "MX", value: `${m.priority} ${m.value}` }));
                }
                if (records.spf) {
                  rows.push({ name: "@", type: "TXT", value: records.spf });
                }
                if (records.dkim) {
                  records.dkim.split("\n").forEach((v) => rows.push({ name: v.trim(), type: "CNAME", value: "(get target from provider)", placeholder: true }));
                }
                if (records.dmarc) {
                  rows.push({ name: "_dmarc", type: "TXT", value: records.dmarc });
                }
                const hasDkim = Boolean(records.dkim);
                return (
                  <div className="email-dns-provider" key={label}>
                    <h3 className="email-dns-provider-title">{label}: {provider?.name || shared.host}</h3>
                    <div className="email-dns-records">
                      <div className="email-dns-head">
                        <span className="email-dns-head-name">Name / Host</span>
                        <span className="email-dns-head-type">Type</span>
                        <span className="email-dns-head-value">Value</span>
                        <span />
                      </div>
                      {rows.map((row, i) => (
                        <div className="email-dns-row" key={i}>
                          <code className="email-dns-cell-name">{row.name}</code>
                          <span className="email-dns-cell-type">{row.type}</span>
                          <code className="email-dns-cell-value">{row.value}</code>
                          {row.placeholder ? (
                            <span className="email-dns-copy-disabled">—</span>
                          ) : (
                            <button className="email-dns-copy" type="button" title="Copy" onClick={() => { const key = `dns-${i}`; const text = row.value; const el = document.createElement("textarea"); el.value = text; el.style.position = "fixed"; el.style.opacity = "0"; document.body.appendChild(el); el.select(); try { document.execCommand("copy"); } catch {} document.body.removeChild(el); setDnsCopiedKey(key); window.setTimeout(() => setDnsCopiedKey(""), 1800); }}>{dnsCopiedKey === `dns-${i}` ? <b>Copied!</b> : <b>Copy</b>}</button>
                          )}
                        </div>
                      ))}
                    </div>
                    {hasDkim && (
                      <p className="email-dns-note">DKIM: Add a CNAME record using the selector above as the name. To get the target value: {(() => { switch (shared.host) { case "imap.gmail.com": return "open Google Workspace admin → Apps → Gmail → Authenticate email → Generate new record → copy the CNAME target shown."; case "outlook.office365.com": return "open Microsoft 365 admin → Exchange → Mail flow → DKIM → select domain → Enable → copy the CNAME target shown."; case "imap.mail.yahoo.com": return "log in to Yahoo Small Business → Email → DKIM → Generate DKIM key → copy the CNAME target."; case "imap.mail.me.com": return "log in to iCloud Mail → Account Settings → Custom Domain → DKIM → copy the CNAME target shown."; case "imap.zoho.com": return "open Zoho Mail admin → Mail → DKIM → Add DKIM → copy the CNAME target shown."; case "imap.fastmail.com": return "open Fastmail Settings → Advanced → DKIM Signing → copy the CNAME target shown."; case "imap.ionos.com": return "open IONOS Email → Settings → Security → DKIM → Activate → copy the CNAME target."; case "imap.privateemail.com": return "open Namecheap Private Email → Settings → DKIM → Enable → copy the CNAME target shown."; case "imap.emailsrvr.com": return "open Rackspace Email Admin → Domains → select domain → DKIM Settings → copy the CNAME target."; case "imap.hostinger.com": return "open Hostinger hPanel → Email → Email Settings → DKIM → Enable → copy the CNAME target."; case "imap.gmx.com": return "open GMX Settings → Email Security → DKIM → copy the CNAME target shown."; case "imap.mail.com": return "open Mail.com Settings → Email → Security → DKIM → copy the CNAME target shown."; case "imap.yandex.com": return "open Yandex Mail → Domains → DKIM → copy the CNAME target shown."; case "127.0.0.1": return "open Proton Mail Bridge → Account → DKIM → copy the DNS values shown."; default: return "check your email provider's admin panel under DKIM settings → generate a new record → copy the CNAME target value."; } })()}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </article>
      </section>
      <details className="bento-card migration-guidance"><summary>Transfer guidance</summary>
          <ul>
            <li>Use SSL/TLS IMAP whenever possible.</li>
            <li>Create the destination mailbox before migrating.</li>
            <li>Run this before changing MX records, then test mail delivery.</li>
            <li>Duplicate prevention uses Message-ID headers when available.</li>
            <li><strong>Backup to .eml</strong> downloads all emails as .eml files you can archive or manually upload.</li>
            <li><strong>Restore from .eml</strong> imports saved .eml files into the destination mailbox.</li>
          </ul>
      </details>
    </section>
  );
});
