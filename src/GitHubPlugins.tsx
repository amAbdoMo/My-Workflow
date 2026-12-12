import { useEffect, useState } from "react";
import { ChevronRight, GitBranch, RefreshCw } from "lucide-react";
import { apiFetch } from "./api";
import { ProductDrawer } from "./ProductTools";
import { readProducts, tag, type PluginDiscovery } from "./productModel";
import { refreshWorkspace, syncProductChanges } from "./sync";

const endpoint = "/api/github/plugins";

export default function GitHubPlugins({ close, select }: { close(): void; select(id: string, archived: boolean): void }) {
  const [data, setData] = useState<PluginDiscovery>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    async function status() {
      try {
        const result = await apiFetch<PluginDiscovery>(endpoint);
        if (!active) return;
        setData(result);
        setError("");
        if (result.scanning) timer = window.setTimeout(status, 1600);
        else refreshWorkspace();
      } catch {
        if (active) setError("Could not load GitHub imports. Check your connection and retry.");
      } finally { if (active) setBusy(false); }
    }
    void status();
    return () => { active = false; window.clearTimeout(timer); };
  }, [reload]);

  async function update(scan: boolean) {
    if (!data || busy) return;
    setBusy(true);
    setError("");
    try {
      if (scan) await syncProductChanges();
      const result = await apiFetch<PluginDiscovery>(endpoint, scan ? { method: "POST" } :
        { method: "PUT", body: { enabled: !data.enabled } });
      setData(result);
      if (scan) refreshWorkspace();
      if (result.scanning) setReload(n => n + 1);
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
          <p>New public WordPress plugins are added as Free products with their GitHub releases. ZIP files stay unpublished.</p>
          <div className="product-actions">
            <button className="primary-action" disabled={busy || data.scanning} onClick={() => update(true)}><RefreshCw/>Scan now</button>
            <button className="secondary-action" disabled={busy || data.scanning} onClick={() => update(false)}>
              {data.enabled ? "Pause imports" : "Resume imports"}
            </button>
          </div>
          <small>{data.checked ? "Last scan " + new Date(data.checked).toLocaleString() : "No scans yet"}</small>
        </section>
        {data.error && <p role="alert">{data.error}</p>}
        {data.plugins.some(p => p.releaseError) && <p role="alert">Some release histories are incomplete. WorkflowY retries in an hour. Open a flagged plugin’s Settings to check the error or retry sooner.</p>}
        <div className="github-results">
          <strong>Plugins found · {data.plugins.length}</strong>
          {data.plugins.map(plugin => <button type="button" key={plugin.repo} disabled={!plugin.productId} onClick={() => {
            const product = readProducts()?.find(p => p.id === plugin.productId);
            if (product) select(product.id, product.archived);
            else { refreshWorkspace(); setError("This product is still syncing. Try again in a moment."); }
          }}>
            <span><strong>{plugin.name}</strong><small>{plugin.repo.split("/")[1]}{plugin.version && " · " + tag(plugin.version)}</small></span>
            <span className={plugin.releaseError ? "product-badge product-draft" : "product-badge"}>{plugin.releaseError ? "Check releases" : plugin.status}</span>
            {plugin.productId && <ChevronRight/>}
          </button>)}
        </div>
        {data.plugins.some(p => p.status === "Name conflict") && <p>A product already uses this name. Add the repository to its settings or rename it and scan again.</p>}
        <p>Scans skip forks, archived repositories and deleted imports. Pausing leaves existing products and their release sync in place.</p>
      </>}
      {(busy || data?.scanning) && <p role="status">{data ? "Checking GitHub…" : "Loading imports…"}</p>}
      {error && <div className="product-bar"><p role="alert">{error}</p>
        <button className="secondary-action" onClick={() => setReload(n => n + 1)}>Retry</button></div>}
    </div>
  </ProductDrawer>;
}
