import { useEffect, useState } from "react";
import { WorkspaceSummary } from "./WorkspaceNavigation";
import { ChevronRight, GitBranch, LockKeyhole, RefreshCw } from "lucide-react";
import { apiFetch, getApiBase } from "./api";
import { ProductDrawer } from "./ProductTools";
import { readProducts, tag, type PluginDiscovery } from "./productModel";
import { refreshWorkspace, syncPrivatePlugins, syncProductChanges } from "./sync";

const endpoint = "/api/github/plugins";
const scanTime = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });

export default function GitHubPlugins({ close, select }: { close(): void; select(id: string, archived: boolean): void }) {
  const [data, setData] = useState<PluginDiscovery>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [reload, setReload] = useState(0);
  const [connecting, setConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState("");

  async function changeAccess(form: HTMLFormElement | null) {
    if (connecting) return;
    setConnecting(true);
    setConnectionError("");
    const body = form ? { token: String(new FormData(form).get("access")).trim() } : { disconnect: true };
    form?.reset();
    try {
      if (form) await syncProductChanges();
      const next = await apiFetch<PluginDiscovery>(endpoint + "/access", { method: "PUT", body });
      setData(next);
      setReload(n => n + 1);
    } catch (e) {
      setConnectionError(e instanceof Error ? e.message : "Could not change the GitHub connection.");
    } finally { setConnecting(false); }
  }

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    async function status() {
      try {
        const result = await apiFetch<PluginDiscovery>(endpoint);
        if (!active) return;
        setData(result);
        setError("");
        if (result.scanning || result.privateRequested) timer = window.setTimeout(status, result.scanning ? 1600 : 5000);
        else refreshWorkspace();
      } catch {
        if (active) setError("Could not load GitHub imports. Check your connection and retry.");
      } finally { if (active) setBusy(false); }
    }
    void status();
    const receive = (event: Event) => setData((event as CustomEvent<PluginDiscovery>).detail);
    window.addEventListener("wizard-private-result", receive);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener("wizard-private-result", receive);
    };
  }, [reload]);

  async function update(scan: boolean) {
    if (!data || busy) return;
    setBusy(true);
    setError("");
    try {
      if (scan) await syncProductChanges();
      const initial = await apiFetch<PluginDiscovery>(endpoint, scan ? { method: "POST" } :
        { method: "PUT", body: { enabled: !data.enabled } });
      const result = scan ? await syncPrivatePlugins(true) : initial;
      setData(result);
      if (scan) refreshWorkspace();
      if (result.scanning || result.privateRequested) setReload(n => n + 1);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not reach GitHub."); }
    finally { setBusy(false); }
  }

  return <ProductDrawer title="GitHub import" context="Products" close={close}>
    <div className="product-form github-import">
      {data && <>
        <section className="product-license">
          <div className="product-bar">
            <strong><GitBranch size={17}/> {data.owner}</strong>
            <span className={data.enabled ? "product-badge" : "product-badge product-draft"}>{data.enabled ? "Every 6 hours" : "Paused"}</span>
          </div>
          <p>Public plugins start as Free and private plugins as Pro. ZIP files stay unpublished.</p>
          <div className="product-actions">
            <button className="primary-action" disabled={busy || connecting || data.scanning} onClick={() => update(true)}><RefreshCw/>Scan now</button>
            <button className="secondary-action" disabled={busy || connecting || data.scanning} onClick={() => update(false)}>
              {data.enabled ? "Pause imports" : "Resume imports"}
            </button>
          </div>
          <small>{data.checked ? "Public scan · " + scanTime(data.checked) : "No public scans yet"}</small>
          <small className="private-check"><LockKeyhole size={14}/>Private · {data.privateSource === "server" ? "Server" : "Windows"}
            {data.privateChecked ? " · " + scanTime(data.privateChecked) : ""}</small>
          {data.privateSource === "desktop" && <p>{data.privateRequested ? "Scan queued. Open WorkflowY on your Windows PC to finish." :
            "The Windows app checks private plugins while it’s running."}</p>}
          {!data.managedByHost && (getApiBase() || window.location.href).startsWith("https://") && (
            <details className="github-access" key={data.privateSource}>
              <WorkspaceSummary icon="lock">{data.privateSource === "desktop" ? "Import while Windows is off" : "Manage server access"}</WorkspaceSummary>
              <form onSubmit={event => { event.preventDefault(); void changeAccess(event.currentTarget); }} autoComplete="off">
                <p>Select only your private plugin repositories and keep Contents and Metadata read-only.
                  WorkflowY encrypts the token on the server.</p>
                <a href={"https://github.com/settings/personal-access-tokens/new?name=WorkflowY+imports&contents=read&target_name=" + encodeURIComponent(data.owner)}
                  target="_blank" rel="noreferrer">Create a fine-grained token on GitHub ↗</a>
                <label>GitHub token
                  <input type="password" name="access" required maxLength={255} autoComplete="new-password" spellCheck={false} />
                </label>
                <div className="product-actions">
                  <button className="primary-action" disabled={busy || connecting || data.scanning}>
                    {connecting ? "Updating…" : data.privateSource === "desktop" ? "Connect and import" : "Replace token and import"}
                  </button>
                  {data.privateSource === "server" && <button type="button" className="secondary-action"
                    disabled={busy || connecting || data.scanning} onClick={() => changeAccess(null)}>Remove token and use Windows</button>}
                </div>
                {connectionError && <p role="alert">{connectionError}</p>}
              </form>
            </details>
          )}
        </section>
        {data.error && <p role="alert">{data.error}</p>}
        {data.privateError && <p role="alert">{data.privateError}</p>}
        {data.plugins.some(p => p.releaseError) && <p role="alert">Some release histories are incomplete. WorkflowY retries in an hour. Open a flagged plugin’s Settings to check the error or retry sooner.</p>}
        <div className="github-results">
          <strong>Plugins found · {data.plugins.length}</strong>
          {data.plugins.map(plugin => <button type="button" key={plugin.repo} disabled={!plugin.productId} onClick={() => {
            const product = readProducts()?.find(p => p.id === plugin.productId);
            if (product) select(product.id, product.archived);
            else { refreshWorkspace(); setError("This product is still syncing. Try again in a moment."); }
          }}>
            <span><strong>{plugin.name}</strong><small>{plugin.private && <b>Private · </b>}{plugin.repo.split("/")[1]}{plugin.version && " · " + tag(plugin.version)}</small></span>
            <span className={plugin.releaseError ? "product-badge product-draft" : "product-badge"}>{plugin.releaseError ? "Check releases" : plugin.status}</span>
            {plugin.productId && <ChevronRight/>}
          </button>)}
        </div>
        {data.plugins.some(p => p.status === "Name conflict") && <p>A product already uses this name. Add the repository to its settings or rename it and scan again.</p>}
        <p>Scans skip forks, archived repositories and deleted imports. Pausing stops discovery and private scans. Existing public release sync continues.</p>
      </>}
      {(busy || data?.scanning) && <p role="status">{data ? "Checking GitHub…" : "Loading imports…"}</p>}
      {error && <div className="product-bar"><p role="alert">{error}</p>
        <button className="secondary-action" onClick={() => setReload(n => n + 1)}>Retry</button></div>}
    </div>
  </ProductDrawer>;
}
