import { useEffect, useState } from "react";
import { apiFetch, getApiBase } from "./api";
import { editions, githubRepo, options, tag, type Distribution, type Product } from "./productModel";
import { CopyText, ProductDrawer } from "./ProductTools";
import WorkspaceSelect from "./WorkspaceSelect";
import RemovalDialog from "./RemovalDialog";

const api = "/api/updates/";
const message = (e: unknown) => e instanceof Error ? e.message : "Could not reach the update server.";

function Connect({ product }: { product: Product }) {
  const [edition, setEdition] = useState(editionFor(product));
  const origin = getApiBase() || location.origin;
  const code = "require_once __DIR__ . '/workflowy-updates.php';\nworkflowy_register_updates_v1(__FILE__, '" +
    product.id + "', '" + edition + "'" + (edition === "Pro" ? ", static function () {\n    return get_option('my_plugin_license_key', '');\n}" : "") + ");";
  const payload = JSON.stringify({ productId: product.id, edition, version: "1.0.0", installation: "example.com",
    key: edition === "Pro" ? "CUSTOMER_KEY" : undefined }, null, 2);
  return <details className="product-api">
    <summary>Connect WordPress or another app</summary>
    {product.plan === "Free + Pro" && <WorkspaceSelect label="Integration edition" value={edition} options={options(editions(product.plan))} onChange={setEdition}/>}
    <strong>WordPress</strong>
    <p>Include this file beside the main plugin file in every version you ship.</p>
    <a className="secondary-action" href={origin + api + "wordpress"} download="workflowy-updates.php">Download PHP connector</a>
    <p>Add this line to the main plugin header.</p>
    <code>Update URI: https://workflow.abdom.me/products/{product.id}</code>
    <p>Register updates in the main file.{edition === "Pro" && " Replace my_plugin_license_key with your license option name."}</p>
    <code>{code}</code>
    <CopyText label="Copy PHP" text={code}/>
    <p>Tell users about the domain check before enabling it. Install the connected version once and enable auto-updates on the WordPress Plugins screen.</p>
    <strong>Other apps</strong>
    <p>POST JSON to {origin + api}check with the installed version and a stable domain or device ID.</p>
    <code>{payload}</code>
    <CopyText label="Copy example" text={payload}/>
    <p>When update is true, send the same request to {origin + api}download with the new version. Verify the returned ZIP against the SHA-256 from the check before installing.</p>
  </details>;
}

function editionFor(product: Product) {
  return product.plan === "Pro" ? "Pro" : "Free";
}

export default function ProductUpdates({ product, close, edit }: { product: Product; close(): void; edit(product: Product): void }) {
  const base = api + encodeURIComponent(product.id);
  const [stats, setStats] = useState<Distribution>();
  const [refresh, setRefresh] = useState(0);
  const [selection, setSelection] = useState("");
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [confirm, setConfirm] = useState<Distribution["packages"][number]>();
  const versions = product.releases.filter(r => !r.draft && /^\d+(\.\d+){0,3}$/.test(r.version) &&
    !stats?.packages.some(build => build.releaseId === r.id));
  const selected = versions.find(r => r.id === selection);
  useEffect(() => {
    let active = true;
    setError("");
    let retry: number | undefined;
    const load = () => apiFetch<Distribution>(base).then(result => { if (active) setStats(result); })
      .catch(e => {
        if (!active) return;
        if (retry === undefined && message(e).startsWith("Waiting for this product")) {
          retry = window.setTimeout(load, 1400);
        } else setError(message(e));
      });
    void load();
    return () => { active = false; window.clearTimeout(retry); };
  }, [refresh, base, product.releases.length]);

  async function run(action: "sync" | "withdraw" | "publish") {
    setError("");
    setStatus("");
    setBusy(true);
    try {
      if (action === "sync") {
        const result = await apiFetch<{ added: number }>(base + "/github", { method: "POST" });
        setStatus(result.added ? "Imported " + result.added + " release(s)." : "Already up to date.");
      } else if (action === "publish" && selected && file) {
        if (file.size > 32 * 1024 ** 2) throw new Error("Choose a ZIP smaller than 32 MB.");
        const query = new URLSearchParams({ version: selected.version, edition: selected.edition });
        await apiFetch(base + "/" + encodeURIComponent(selected.id) + "/publish?" + query, { method: "POST", body: file });
        setStatus(selected.edition + " " + tag(selected.version) + " is available for updates.");
        setFile(undefined);
        setSelection("");
      } else if (confirm) {
        await apiFetch(base + "/" + encodeURIComponent(confirm.releaseId) + "/withdraw", { method: "POST" });
        setStatus("ZIP withdrawn. Release history kept.");
      }
      setRefresh(n => n + 1);
    } catch (e) { setError(message(e)); }
    finally { setConfirm(undefined); setBusy(false); }
  }

  return <ProductDrawer title="Updates" context={product.name} close={() => { if (!busy) close(); }}>
    <div className="product-form distribution">
      <div className="product-bar"><strong>Distribution</strong><button className="secondary-action" disabled={busy} onClick={() => setRefresh(n => n + 1)}>Refresh</button></div>
      {stats && <div className="distribution-totals">
        <div><b>{stats.active.toLocaleString()}</b>Active installs</div>
        <div><b>{stats.downloads.toLocaleString()}</b>ZIP downloads</div>
        {stats.github && <div><b>{stats.github.downloads.toLocaleString()}</b>GitHub downloads</div>}
      </div>}
      <p>Active installs checked in during the past 30 days. Downloads count completed transfers, separately from GitHub release assets.</p>
      <section className="product-license">
        <div className="product-bar"><strong>GitHub releases</strong>
          {product.syncGithub && !product.archived ? <button className="secondary-action" disabled={busy} onClick={() => run("sync")}>Sync now</button>
          : !product.archived && <button className="secondary-action" onClick={() => edit(product)}>Set up</button>}</div>
        <p>{product.syncGithub ? product.archived ? "Sync paused while archived." :
          githubRepo(product.repo) + " · " + editionFor(product) + " · Every 6 hours" : "Automatically add public releases and changelogs."}</p>
        {stats?.github && <small>Last check {new Date(stats.github.checked).toLocaleString()}</small>}
        {stats?.github?.error && <p role="alert">{stats.github.error}</p>}
      </section>
      <strong>Hosted updates</strong>
      {!product.archived && (versions.length ? <>
        <WorkspaceSelect label="Release to publish" disabled={busy} value={selection} onChange={id => { setSelection(id); setFile(undefined); }}
          options={[{value:"",label:"Choose a release"}, ...versions.map(v => ({ value: v.id, label: v.edition + " " + tag(v.version) }))]}/>
        {selected && <>
          <label>Update ZIP · 32 MB maximum<input key={selected.id} type="file" accept=".zip,application/zip" disabled={busy} onChange={e => setFile(e.target.files?.[0])}/></label>
          <p>{selected.edition === "Pro" ? "A valid license is required to download this ZIP." : "This ZIP will be available publicly."} The highest published version is offered automatically. For WordPress, keep the original plugin folder at the root of the ZIP.</p>
          <button className="primary-action" disabled={busy || !file || !stats} onClick={() => run("publish")}>Publish {selected.edition} {tag(selected.version)}</button>
        </>}
      </> : <p>Add a released version such as 1.2.0 to publish another ZIP.</p>)}
      {busy && <p role="status">Working…</p>}
      {error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      {stats?.packages.map(build => <div className="product-license" key={build.releaseId}>
        <strong>{build.edition} {tag(build.version)} · {build.live ? "Published" : "Paused"}</strong>
        <small>{Math.ceil(build.size / 1024).toLocaleString()} KB · {build.downloads} downloads</small>
        <button className="secondary-action" disabled={busy} onClick={() => setConfirm(build)}>Withdraw ZIP</button>
      </div>)}
      <Connect product={product}/>
    </div>
    {confirm && <RemovalDialog context={product.name} title="Withdraw this ZIP?" action="Withdraw ZIP"
      onConfirm={() => { setConfirm(undefined); void run("withdraw"); }} onCancel={() => setConfirm(undefined)}>
      This deletes the hosted file for {confirm.edition} {tag(confirm.version)}. Earlier published versions may still be available.
    </RemovalDialog>}
  </ProductDrawer>;
}
