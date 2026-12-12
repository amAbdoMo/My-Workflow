import { useEffect, useState } from "react";
import { apiFetch, getApiBase } from "./api";
import { WorkspaceSummary } from "./WorkspaceNavigation";
import { editions, githubRepo, hasPro, options, type Distribution, type Product } from "./productModel";
import { CopyText } from "./ProductTools";
import WorkspaceSelect from "./WorkspaceSelect";
import { syncPrivatePlugins, syncProductChanges } from "./sync";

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
    <WorkspaceSummary icon="code">Connect WordPress or another app</WorkspaceSummary>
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


export function useDistribution(product: Product) {
  const [stats, setStats] = useState<Distribution>();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const refresh = () => setRevision(n => n + 1);
  useEffect(() => {
    let active = true;
    setError("");
    async function load() {
      try {
        await syncProductChanges();
        if (!active) return;
        const result = await apiFetch<Distribution>(api + encodeURIComponent(product.id));
        if (active) setStats(result);
      } catch (e) {
        if (active) { setStats(undefined); setError(message(e)); }
      }
    }
    void load();
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [product, revision]);
  return { stats, error, refresh };
}

export function DeliveryStatus({ product, stats, error }: { product: Product; stats?: Distribution; error: string }) {
  if (product.archived) return <span className="delivery-status">Updates paused</span>;
  if (!stats) return <span className="delivery-status">{error ? "Status unavailable" : "Checking updates…"}</span>;
  return <div className="delivery-list">{editions(product.plan).map(edition => {
    const check = stats.checks?.find(c => c.edition === edition);
    const recent = check && Date.now() - check.checked < 30 * 86400000;
    const live = stats.packages.some(b => b.live && b.edition === edition);
    return <span key={edition} className="delivery-status" data-ready={live && recent ? "yes" : live || recent ? "partial" : "no"}>
      {product.plan === "Free + Pro" && edition + " · "}
      {live ? recent ? "Updates connected" : "ZIP live · No recent checks" : recent ? "Connected · No live ZIP" : "Updates not set up"}
    </span>;
  })}</div>;
}

export function ProductSettings({ product, stats, edit, refresh, children }: {
  product: Product; stats?: Distribution; edit(): void; refresh(): void; children: React.ReactNode;
}) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const verify = (getApiBase() || location.origin) + "/api/licenses/verify";
  async function sync() {
    setBusy(true);
    try {
      if (product.githubPrivate) {
        const result = await syncPrivatePlugins(true);
        setStatus(result.privateError || (result.privateRequested ? "Private scan queued for Windows." :
          result.plugins.some(p => p.productId === product.id) ? "Private scan complete." : "Check access to this private repository."));
        return;
      }
      const { added } = await apiFetch<{ added: number }>(api + encodeURIComponent(product.id) + "/github", { method: "POST" });
      setStatus(added ? "Imported " + added + (added === 1 ? " release." : " releases.") : "Already up to date.");
    } catch (e) { setStatus(message(e)); }
    finally { setBusy(false); refresh(); }
  }
  return <div className="product-timeline product-form distribution">
    <div className="product-bar"><h3>Product settings</h3>
      {!product.archived && <button className="secondary-action" onClick={edit}>Edit product</button>}</div>
    <section className="product-license">
      <div className="product-bar"><strong>GitHub releases</strong>
        {!product.archived && (product.syncGithub ?
          <button className="secondary-action" disabled={busy} onClick={sync}>{busy ? "Syncing…" : "Sync now"}</button> :
          <button className="secondary-action" onClick={edit}>Set up sync</button>)}</div>
      <p>{product.syncGithub ? product.archived ? "Sync paused while archived." :
        githubRepo(product.repo) + " · " + editionFor(product) + " · Every six hours" :
        "Import new releases and changelogs from GitHub."}</p>
      {stats?.github && <small>Last check {new Date(stats.github.checked).toLocaleString()}</small>}
      {stats?.github?.error && <p role="alert">{stats.github.error}</p>}
      {status && <p role="status">{status}</p>}
    </section>
    <section className="product-license">
      <div className="product-bar"><strong>Automatic updates</strong>
        <button className="secondary-action" onClick={refresh}>Refresh status</button></div>
      <p>Connect your plugin or app once. Publish a ZIP under Releases to offer it to connected installations.</p>
      {editions(product.plan).map(edition => {
        const check = stats?.checks?.find(c => c.edition === edition);
        return <small key={edition}>{edition} · {check ? "Last update check " + new Date(check.checked).toLocaleString() :
          stats ? "No update checks received yet" : "Status unavailable"}</small>;
      })}
    </section>
    <Connect key={product.plan} product={product}/>
    {hasPro(product) && <details className="product-api">
        <WorkspaceSummary icon="shield">Verify Pro licenses</WorkspaceSummary>
        <p>Send a JSON POST request to this URL from your product. Require a valid response before enabling Pro features.</p>
        <code>{verify}</code>
        <code>{JSON.stringify({ productId: product.id, key: "CUSTOMER_KEY", installation: "example.com" }, null, 2)}</code>
        <p>Use a domain or stable device ID. The first successful check registers the installation. Future checks reuse that slot.</p>
        <p>Check that <code>valid</code> is true. The response also includes the expiration date for valid keys.</p>
        <div className="product-actions"><CopyText label="Copy URL" text={verify}/><CopyText label="Copy product ID" text={product.id}/></div>
      </details>}
    <div className="product-bar product-maintenance">{children}</div>
  </div>;
}
