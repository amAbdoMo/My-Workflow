import { useEffect, useState } from "react";
import type { ProductLicense } from "../platform/shared/contracts";
import { apiFetch, getApiBase } from "./api";
import { displayDate, type Product } from "./productModel";
import { CopyText, ProductDrawer } from "./ProductTools";
import RemovalDialog from "./RemovalDialog";
import "./Products.css";

const endpoint = "/api/licenses/";
const message = (e: unknown) => e instanceof Error ? e.message : "Unable to reach the license server.";

export default function ProductLicenses({ product, close, filter = "" }: { product: Product; close(): void; filter?: string }) {
  const base = endpoint + encodeURIComponent(product.id);
  const [licenses, setLicenses] = useState<ProductLicense[]>([]);
  const [customer, setCustomer] = useState("");
  const [expires, setExpires] = useState("");
  const [seats, setSeats] = useState("1");
  const [change, setChange] = useState<ProductLicense>();
  const [key, setKey] = useState("");
  const [issuing, setIssuing] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState(filter);
  const today = new Date().toISOString().slice(0, 10);
  const verify = (getApiBase() || location.origin) + endpoint + "verify";
  const canIssue = !filter && !product.archived && product.plan !== "Free";
  useEffect(() => {
    let active = true;
    setBusy(true);
    setError("");
    apiFetch<ProductLicense[]>(base).then(items => { if (active) setLicenses(items); })
      .catch(e => { if (active) setError(message(e)); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [base, reload]);

  async function issue() {
    setBusy(true);
    setIssuing(true);
    setError("");
    try {
      const result = await apiFetch<{ key: string; license: ProductLicense }>(base, { method: "POST", body: { customer, expires, seats: Number(seats) } });
      setKey(result.key);
      setLicenses(list => [result.license, ...list]);
      setCustomer("");
      setExpires("");
      setQuery("");
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); setIssuing(false); }
  }

  async function update(item: ProductLicense, patch: { revoked: boolean } | { expires: string } | { seats: number } | { release: string }) {
    setBusy(true);
    setError("");
    try {
      await apiFetch(base + "/" + item.id, { method: "PUT", body: patch });
      const change = "release" in patch ? { installations: item.installations.filter(site => site !== patch.release) } : patch;
      setLicenses(list => list.map(row => row.id === item.id ? { ...row, ...change } : row));
      setChange(undefined);
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }

  const filtered = licenses.filter(item => (item.customer + " " + item.suffix).toLowerCase().includes(query.toLowerCase().trim()));
  return <ProductDrawer title="License keys" context={product.name} close={() => {
    if (issuing) return;
    if (key) setConfirmClose(true);
    else close();
  }}>
    <div className="product-form">
      {key ? <div className="product-secret" role="status">
        <strong>Save this key now</strong>
        <p>WorkflowY shows the full key once. Share it only with the customer.</p>
        <code>{key}</code>
        <div className="product-actions"><CopyText label="Copy key" text={key} />
          <button type="button" className="primary-action" onClick={() => setKey("")}>Done</button></div>
      </div> : canIssue && <form className="product-form" onSubmit={event => { event.preventDefault(); void issue(); }}>
        <label>Customer<input required maxLength={160} placeholder="Name or email" value={customer} onChange={e => setCustomer(e.target.value)} /></label>
        <label>Expires on<input type="date" min={today} value={expires} onChange={e => setExpires(e.target.value)} /></label>
        <p className="muted">Blank means lifetime. For dated keys, Payments reminds you seven days before expiry at 09:00 UTC.</p>
        <label>Installation limit<input type="number" required min="0" max="10000" value={seats} onChange={e => setSeats(e.target.value)}/></label>
        <p>Use 0 for unlimited installations or clients that only send a key.</p>
        <button disabled={busy || !customer.trim()} className="primary-action">Issue key</button>
      </form>}
      <details className="product-api">
        <summary>Connect your plugin or app</summary>
        <p>Send a JSON POST request to this URL from your product. Require a valid response before enabling Pro features.</p>
        <code>{verify}</code>
        <code>{JSON.stringify({ productId: product.id, key: "CUSTOMER_KEY", installation: "example.com" }, null, 2)}</code>
        <p>Use a domain or stable device ID. The first successful check registers the installation. Future checks reuse that slot.</p>
        <p>Check that <code>valid</code> is true. The response also includes the expiration date for valid keys.</p>
        <div className="product-actions"><CopyText label="Copy URL" text={verify}/><CopyText label="Copy product ID" text={product.id}/></div>
      </details>
      <div className="product-actions"><strong>Issued keys ({licenses.length})</strong>
        <button type="button" disabled={busy} className="secondary-action" onClick={() => setReload(n => n + 1)}>Refresh</button></div>
      {error && <p role="alert">{error}</p>}
      {busy && <span role="status">Contacting server…</span>}
      {licenses.length > 0 && <input aria-label="Find a key" placeholder="Customer or last six characters" value={query} onChange={e => setQuery(e.target.value)} />}
      {!busy && !error && !filtered.length && <p className="muted">{licenses.length ? "No matching keys." : "No keys issued yet."}</p>}
      {filtered.map(item => <article className="product-license" key={item.id}>
        <strong>{item.customer}</strong>
        <p>•••• {item.suffix} · {item.revoked ? "Revoked" : item.expires && item.expires < today ? "Expired" : "Active"}</p>
        <small>Issued {displayDate(item.issued.slice(0, 10))} · {item.expires ? "Expires " + displayDate(item.expires) : "Lifetime"}</small>
        <details className="license-slots">
          <summary>Installations · {item.installations.length} / {item.seats || "Unlimited"}</summary>
          {item.installations.map(site => <div className="product-bar" key={site}><span>{site}</span>
            <button className="secondary-action" disabled={busy} onClick={() => update(item, { release: site })}>Free slot</button>
          </div>)}
          <form key={item.seats} className="product-bar" onSubmit={e => {
            e.preventDefault();
            void update(item, { seats: Number(new FormData(e.currentTarget).get("limit")) });
          }}>
            <label>Limit (0 for unlimited)<input type="number" name="limit" required min="0" max="10000" defaultValue={item.seats}/></label>
            <button className="secondary-action" disabled={busy}>Save limit</button>
          </form>
        </details>
        {change?.id === item.id ? <>
          <label>New expiry<input type="date" min={today} value={change.expires} onChange={e => setChange({ ...item, expires: e.target.value })} /></label>
          <div className="product-actions">
            <button type="button" className="secondary-action" onClick={() => setChange(undefined)}>Cancel</button>
            <button type="button" className="primary-action" disabled={busy} onClick={() => update(item, { expires: change.expires })}>Save expiry</button>
          </div>
        </> : <div className="product-actions">
          <button type="button" disabled={busy} className="secondary-action" onClick={() => setChange(item)}>Edit expiry</button>
          <button type="button" disabled={busy} className="secondary-action" onClick={() => update(item, { revoked: !item.revoked })}>
            {item.revoked ? "Reactivate" : "Revoke"}
          </button>
        </div>}
      </article>)}
    </div>
    {confirmClose && <RemovalDialog title="Have you saved the key?" context="License keys" action="Close key"
      onCancel={() => setConfirmClose(false)} onConfirm={close}>
      You will only see the last six characters after closing this window.
    </RemovalDialog>}
  </ProductDrawer>;
}
