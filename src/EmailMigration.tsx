import { memo, useRef, useState } from "react";
import type { LocalBackup, MailBackup, TransferEvent, TransferSummary } from "../platform/shared/contracts";
import { isElectron } from "./api";
import { WorkspaceHeading, WorkspaceIcon, WorkspaceSummary } from "./WorkspaceNavigation";
import WorkspaceSelect from "./WorkspaceSelect";
import WorkspaceDatePicker from "./WorkspaceDatePicker";
import { formatShortDate } from "./dateFormat";
import { MintSky } from "./MintStarfield";
import { blankMailbox, connection, emptyLogin, MailboxSetup, mailboxError, type Side } from "./MailboxSetup";
import { MailIllustration, MailTools, type LogEntry } from "./MailTools";
import "./EmailMigration.css";

const operations = {
  migrate: { label: "Migrate", icon: "send", action: "Start migration", noun: "Migration" },
  backup: { label: "Back up", icon: "download", action: "Create backup", noun: "Backup" },
  restore: { label: "Restore", icon: "upload", action: "Restore backup", noun: "Restore" },
};
type Operation = keyof typeof operations;
type Step = Side | "backup" | "review";
const labels = { source: "Source", target: "Destination", backup: "Backup", review: "Review" };
type Phase = "setup" | "running" | "paused" | "stopping" | "complete" | "cancelled" | "failed";
const formatDate = (iso: string) => iso ? iso.split("-").reverse().join("/") : "";
const backupLabel = (item: MailBackup) => new Date(item.createdAt).toLocaleString() + " · " + item.total + " messages";
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

export default memo(function EmailMigration({ active }: { active: boolean }) {
  const desktop = isElectron();
  const location = desktop ? "Runs on this computer." : "Runs on the WorkflowY server.";
  const [mode, setMode] = useState<Operation>("migrate");
  const [step, setStep] = useState<Step>("source");
  const [source, setSource] = useState(blankMailbox);
  const [migrationTarget, setMigrationTarget] = useState(blankMailbox);
  const [localTarget, setLocalTarget] = useState(blankMailbox);
  const [localBackup, setLocalBackup] = useState<LocalBackup>();
  const localRestore = desktop && mode === "restore";
  const target = localRestore ? localTarget : migrationTarget;
  const setTarget = localRestore ? setLocalTarget : setMigrationTarget;
  const [backups, setBackups] = useState<MailBackup[]>([]);
  const [backupId, setBackupId] = useState("");
  const [loading, setLoading] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState("");
  const [phase, setPhase] = useState<Phase>("setup");
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [activity, setActivity] = useState("");
  const [summary, setSummary] = useState<TransferSummary>();
  const [tool, setTool] = useState<"help" | "activity" | null>(null);
  const [pending, setPending] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const loadingId = useRef(0);
  const job = operations[mode];
  const steps: Step[] = mode === "migrate" ? ["source", "target", "review"] :
    mode === "backup" ? ["source", "review"] : ["backup", "target", "review"];
  const index = steps.indexOf(step);
  const running = phase === "running" || phase === "paused" || phase === "stopping";
  const box = step === "source" ? source : target;
  const update = step === "source" ? setSource : setTarget;
  const backup = localRestore ? localBackup : backups.find(item => item.id === backupId);
  const senders = mode === "migrate" ? source.accounts.map(account => account.user.trim()) : backup?.accounts;
  const allTested = box.accounts.every(account => account.result?.ok);

  function log(entry: TransferEvent) {
    setLogs(list => [{ ...entry, at: entry.at || new Date().toISOString() }, ...list].slice(0, 240));
  }

  function navigate(next: Step) {
    setStep(next);
    setError("");
    requestAnimationFrame(() => {
      title.current?.focus({ preventScroll: true });
      title.current?.scrollIntoView({ block: "nearest" });
    });
  }

  async function loadBackups() {
    const id = ++loadingId.current;
    setLoading(true);
    setBackups([]);
    setBackupId("");
    setError("");
    try {
      const list = await window.wizardImap.listBackups!();
      if (id === loadingId.current) setBackups(list.filter(item => item.createdAt));
    } catch (e) {
      if (id === loadingId.current) setError(message(e));
    } finally {
      if (id === loadingId.current) setLoading(false);
    }
  }

  async function chooseFolder() {
    const id = ++loadingId.current;
    setLoading(true);
    setError("");
    try {
      const selection = await window.wizardImap.chooseBackup?.();
      if (!selection || id !== loadingId.current) return;
      setLocalBackup(selection);
      setLocalTarget({ ...blankMailbox(), accounts: selection.accounts.map(user => ({ user, pass: "" })) });
    } catch (e) {
      if (id !== loadingId.current) return;
      setLocalBackup(undefined);
      setError(message(e));
    } finally {
      if (id === loadingId.current) setLoading(false);
    }
  }

  function changeMode(next: Operation) {
    loadingId.current++;
    setLoading(false);
    if (next !== "restore") {
      setLocalBackup(undefined);
      setLocalTarget(blankMailbox());
    }
    setMode(next);
    setPhase("setup");
    setBackupId("");
    navigate(next === "restore" ? "backup" : "source");
    if (next === "restore" && !desktop) void loadBackups();
  }

  function advance() {
    if (step === "review") return;
    if (step === "backup") {
      if (!backup) return setError("Choose a backup first.");
    } else {
      const problem = mailboxError(box);
      if (problem) return setError(problem);
      if (step === "target" && senders?.length && target.accounts.length !== senders.length) {
        return setError("Set up one destination per source. This transfer needs " + senders.length + " destination accounts.");
      }
      if (localRestore && new Set(target.accounts.map(account => account.user.trim().toLowerCase())).size !== target.accounts.length) {
        return setError("Use a different destination for each backup account to keep their messages separate.");
      }
      if (step === "target" && mode === "migrate" && target.host.trim().toLowerCase() === source.host.trim().toLowerCase() &&
        target.port === source.port && target.accounts.some((login, i) => login.user.trim() === senders?.[i])) {
        return setError("Choose a different destination. A mailbox cannot be copied to itself.");
      }
    }
    if (steps[index + 1] === "target" && senders && senders.length > target.accounts.length) {
      setTarget({ ...target, accounts: [...target.accounts, ...Array.from({ length: senders.length - target.accounts.length }, emptyLogin)] });
    }
    navigate(steps[index + 1]);
  }

  async function test() {
    const problem = mailboxError(box);
    if (problem) return setError(problem);
    setTesting(true);
    setError("");
    const accounts = box.accounts.map(({ user, pass }) => ({ user, pass }));
    update({ ...box, accounts });
    try {
      for (const [i, login] of accounts.entries()) {
        let result;
        try {
          const { folders } = await window.wizardImap.testConnection(connection(box, login));
          result = { ok: true, message: "Connected · " + folders + (folders === 1 ? " folder" : " folders") };
        } catch (e) {
          result = { ok: false, message: message(e) };
        }
        log({ level: result.ok ? "success" : "error", message: labels[step] + " " + (i + 1) + " · " + result.message });
        update(current => ({ ...current, accounts: current.accounts.map((item, n) => n === i ? { ...item, result } : item) }));
      }
    } finally {
      setTesting(false);
    }
  }

  async function run() {
    if (mode === "migrate" && dateFrom && dateTo && dateFrom > dateTo) return setError("The end date must be on or after the start date.");
    setError("");
    setSummary(undefined);
    setActivity("Preparing transfer…");
    setPhase("running");
    requestAnimationFrame(() => title.current?.focus());
    log({ message: job.noun + " started." });
    let unsubscribe: (() => void) | undefined;
    let last: TransferSummary | undefined;
    let failures = 0;
    let completed: TransferSummary | undefined;
    try {
      const bridge = window.wizardImap;
      unsubscribe = bridge.onProgress(event => {
        log(event);
        setActivity(event.message);
        if (event.type === "message-error") failures++;
        if (event.summary) {
          last = event.summary;
          // The IMAP engine reports progress per folder, then cumulative totals at each boundary.
          if (mode === "migrate" && event.type === "folder-progress" && completed) {
            last = {
              folders: completed.folders,
              total: completed.total + last.total,
              copied: completed.copied + last.copied,
              skipped: completed.skipped + last.skipped,
              failed: completed.failed + last.failed,
            };
          }
          if (event.type === "folder-complete") completed = last;
          setSummary(last);
        }
      });
      const inputs = source.accounts.map(account => connection(source, account));
      const outputs = target.accounts.map(account => connection(target, account));
      const result = mode === "migrate" ? await bridge.startMigration({
        pairs: inputs.map((source, i) => ({ source, target: outputs[i] })),
        dateFrom: formatDate(dateFrom), dateTo: formatDate(dateTo),
      }) : mode === "backup" ? await bridge.exportBackup({ pairs: inputs.map(source => ({ source })) })
        : await bridge.importBackup({
          backupId: backup?.id,
          pairs: outputs.map((target, i) => localRestore ? { target, backupAccount: senders?.[i] } : { target }),
        });
      setPhase(result.ok ? "complete" : "cancelled");
      const final = result.summary ?? last;
      const copied = result.total ?? final?.copied ?? 0;
      const failed = Math.max(final?.failed ?? 0, failures);
      setSummary({ folders: final?.folders ?? 0, total: result.summary?.total ?? result.total ?? final?.total ?? 0,
        copied, failed, skipped: final?.skipped ?? 0 });
      const text = !result.ok ? "Transfer cancelled. Messages already copied will remain in place." :
        failed ? "Some messages failed. Check Activity for details." :
        mode === "backup" ? desktop ? "Backup saved in the selected folder." : "Backup saved on the WorkflowY server." :
        "Check the messages in your destination mailbox.";
      setActivity(text);
      log({ level: result.ok && !failed ? "success" : "warning", message: text });
    } catch (e) {
      const text = message(e);
      setPhase(/cancelled/i.test(text) ? "cancelled" : "failed");
      setActivity(text);
      log({ level: "error", message: text });
    } finally {
      unsubscribe?.();
    }
  }

  async function control(action: "pause" | "resume" | "cancel") {
    setPending(true);
    setError("");
    try {
      const bridge = window.wizardImap;
      if (action === "pause") await bridge.pauseMigration();
      else if (action === "resume") await bridge.resumeMigration();
      else await bridge.cancelMigration();
      setPhase(current => current !== "running" && current !== "paused" ? current :
        action === "pause" ? "paused" : action === "resume" ? "running" : "stopping");
    } catch (e) {
      setError(message(e));
    } finally {
      setPending(false);
    }
  }

  if (!active) return null;
  const review = step === "review";
  const setup = phase === "setup";
  const destination = step === "target";
  const heading = !setup ? job.noun + " " + phase : review ? "Review " + job.noun.toLowerCase() :
    step === "backup" ? "Choose a backup" : labels[step] + " mailbox";
  const description = step === "source" ? mode === "backup" ? "Which mailboxes do you want to save?" : "Where are your messages now?" :
    destination ? "Where should the messages go?" : step === "backup" ? desktop ?
      "Select a backup folder on this computer to see its mailboxes." : "Select a completed backup from the server." :
    mode === "migrate" ? "Check the addresses before copying messages. Your originals stay in place." :
    mode === "backup" ? "All folders will be saved as .eml files." :
    "Restoring adds messages to each destination and may create duplicates.";
  const route = mode === "restore" ? target.accounts : source.accounts;

  return (
    <section className="mail-workspace" aria-label="Email migration">
      <WorkspaceHeading title="Email Migration" description="Copy, back up or restore your mailboxes.">
        <div className="mail-inline">
          <button className="secondary-action" type="button" aria-label="Help and DNS" title="Help and DNS" onClick={() => setTool("help")}>
            <WorkspaceIcon name="help" /><span>Help &amp; DNS</span>
          </button>
          <button className="secondary-action" type="button" aria-label="Activity" title="Activity" onClick={() => setTool("activity")}>
            <WorkspaceIcon name="history" /><span>Activity</span>
          </button>
        </div>
      </WorkspaceHeading>

      <div className="mail-shell">
        <div className="mail-modes" role="group" aria-label="Email operation">
          {(Object.keys(operations) as Operation[]).map(key => (
            <button key={key} type="button" aria-pressed={mode === key} disabled={running || testing}
              onClick={() => { if (key !== mode) changeMode(key); }}>
              <WorkspaceIcon name={operations[key].icon} />{operations[key].label}
            </button>
          ))}
        </div>
        <div className="mail-body">
          <aside className="mail-rail mint-feature">
            <MintSky layer="feature" scene="email" />
            <ol aria-label="Transfer steps">
              {steps.map((item, i) => (
                <li key={item}>
                  <button type="button" disabled={!setup || testing || i >= index}
                    aria-current={i === index ? "step" : undefined} onClick={() => navigate(item)}>
                    <span>{i < index ? <WorkspaceIcon name="check" /> : i + 1}</span>
                    {item === "review" && !setup ? "Transfer" : labels[item]}
                  </button>
                </li>
              ))}
            </ol>
            <MailIllustration />
            <small><WorkspaceIcon name="lock" />{location} Passwords are not saved.</small>
          </aside>
          <section className="mail-stage" aria-labelledby="mail-title">
            <div className="mail-stage-head">
              <h3 id="mail-title" ref={title} tabIndex={-1}>{heading}</h3>
              {setup && <p>{description}</p>}
            </div>

            {setup && (step === "source" || step === "target") && (
              <MailboxSetup key={step} box={box} testing={testing} sources={destination ? senders : undefined} fixedAccounts={localRestore}
                update={value => { setError(""); update(value); }} />
            )}
            {setup && step === "backup" && desktop && (
              <div className="mail-fields">
                {window.wizardImap.chooseBackup ? <>
                  {localBackup && <div className="mail-login">
                    <strong>{localBackup.name}</strong>
                    {localBackup.accounts.map(name => <span key={name}>{name}</span>)}
                  </div>}
                  <button type="button" className="secondary-action" disabled={loading} onClick={chooseFolder}>
                    <WorkspaceIcon name="upload" />{localBackup ? "Change folder" : "Choose folder"}
                  </button>
                </> : <p role="alert">Update the Windows app and restart it to match backup accounts safely.</p>}
              </div>
            )}
            {setup && step === "backup" && !desktop && (
              <div className="mail-fields">
                {loading ? <p role="status">Loading backups…</p> : backups.length ? (
                  <label>Server backup
                    <WorkspaceSelect label="Server backup" value={backupId} onChange={value => { setBackupId(value); setError(""); }}
                      options={[{ value: "", label: "Select a backup" }, ...backups.map(item => ({ value: item.id, label: backupLabel(item) }))]} />
                  </label>
                ) : !error && <p>No backups yet. Use Back up to save a mailbox here.</p>}
                {backup?.accounts?.map(account => <span key={account}>{account}</span>)}
                <button className="mail-link" disabled={loading} type="button" onClick={loadBackups}>Refresh backups</button>
              </div>
            )}
            {setup && review && (
              <div className="mail-review">
                {backup && <p>{"name" in backup ? backup.name : backupLabel(backup)}</p>}
                {route.map((_, i) => (
                  <div className="mail-route" key={i}>
                    <div><small>{mode === "restore" ? "Backup" : "From"}</small>
                      <strong>{senders?.[i] || (desktop ? "Local folder" : "Server backup")}</strong>
                      {mode !== "restore" && <small>{source.host}:{source.port}</small>}
                    </div>
                    <WorkspaceIcon name="arrow" />
                    <div><small>To</small>
                      <strong>{mode === "backup" ? desktop ? "Local folder" : "WorkflowY server" : target.accounts[i].user}</strong>
                      {mode !== "backup" && <small>{target.host}:{target.port}</small>}
                    </div>
                  </div>
                ))}
                {route.some((_, i) => (mode !== "restore" && source.accounts[i].result?.ok === false) ||
                  (mode !== "backup" && target.accounts[i].result?.ok === false)) &&
                  <p className="mail-danger">A connection test failed. Check the account before starting.</p>}
                {mode === "migrate" ? (
                  <details open={!!(dateFrom || dateTo) || undefined}>
                    <WorkspaceSummary icon="schedule">Date range <span>{dateFrom || dateTo ? [formatShortDate(dateFrom) || "Start", formatShortDate(dateTo) || "No end date"].join(" \u2013 ") : "All messages"}</span></WorkspaceSummary>
                    <div className="mail-dates">
                      <label>From<WorkspaceDatePicker label="From" value={dateFrom} onChange={value => { setDateFrom(value); setError(""); }} /></label>
                      <label>Through<WorkspaceDatePicker label="Through" value={dateTo} onChange={value => { setDateTo(value); setError(""); }} /></label>
                    </div>
                    <button type="button" className="mail-link" onClick={() => { setDateFrom(""); setDateTo(""); setError(""); }}>Clear dates</button>
                  </details>
                ) : desktop && mode === "backup" && <p>Choose the save folder in the next window.</p>}
              </div>
            )}
            {!setup && (
              <div className="mail-progress">
                {running && <div className="mail-meter" data-paused={phase !== "running"} />}
                <p role="status" className={phase === "failed" ? "mail-danger" : undefined}>{activity}</p>
                {summary && <dl>
                  {Object.entries({ Folders: summary.folders, Messages: summary.total, Copied: summary.copied, Skipped: summary.skipped, Failed: summary.failed })
                    .filter(([label]) => mode === "migrate" || label === "Copied" || label === "Failed")
                    .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value.toLocaleString()}</dd></div>)}
                </dl>}
                <button className="mail-link" type="button" onClick={() => setTool("activity")}><WorkspaceIcon name="history" />View activity</button>
              </div>
            )}
            {error && <p role="alert" className="mail-danger">{error}</p>}
            <footer className="mail-footer">
              {setup ? (
                <>
                  {review ? <button type="button" className="secondary-action" onClick={() => navigate(steps[index - 1])}>Back</button> :
                    step !== "backup" && <button type="button" className="secondary-action" disabled={testing} onClick={test}>
                      <WorkspaceIcon name={allTested ? "check" : "shield"} />{testing ? "Testing…" : allTested ? "Test again" : box.accounts.length > 1 ? "Test all" : "Test connection"}
                    </button>}
                  {review ? <button type="button" className="primary-action" onClick={run}>
                    <WorkspaceIcon name={job.icon} />{job.action}
                  </button> : <button type="button" className="primary-action" onClick={advance} disabled={testing || (step === "backup" && (loading || !backup))}>
                    {steps[index + 1] === "review" ? "Review" : "Continue"}<WorkspaceIcon name="arrow" />
                  </button>}
                </>
              ) : running ? (
                <>
                  <button type="button" className="secondary-action" disabled={pending || phase === "stopping"} onClick={() => control("cancel")}>
                    {phase === "stopping" ? "Cancelling…" : "Cancel"}
                  </button>
                  <button type="button" className="primary-action" disabled={pending || phase === "stopping"} onClick={() => control(phase === "paused" ? "resume" : "pause")}>
                    <WorkspaceIcon name={phase === "paused" ? "play" : "pause"} />{phase === "paused" ? "Resume" : "Pause"}
                  </button>
                </>
              ) : <>
                {phase !== "complete" && <button type="button" className="secondary-action" onClick={() => changeMode(mode)}>Edit setup</button>}
                <button type="button" className="primary-action" onClick={() => {
                  setLocalBackup(undefined);
                  setSource(blankMailbox()); setTarget(blankMailbox()); setDateFrom(""); setDateTo(""); changeMode(mode);
                }}>New transfer</button>
              </>}
            </footer>
            <small className="mail-mobile-note"><WorkspaceIcon name="lock" />{location} Passwords are not saved.</small>
          </section>
        </div>
      </div>
      {tool && <MailTools tool={tool} source={mode !== "restore" ? source : undefined} target={mode !== "backup" ? target : undefined}
        clear={() => setLogs([])} logs={logs} close={() => setTool(null)} />}
    </section>
  );
});
