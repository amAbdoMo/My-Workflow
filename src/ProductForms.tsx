import { useState, type FormEvent } from "react";
import { editions, githubRepo, kinds, options, plans, releaseOrder, safeLink, tag, today, type Product, type Release } from "./productModel";
import { ProductDrawer } from "./ProductTools";
import WorkspaceSelect from "./WorkspaceSelect";
import RemovalDialog from "./RemovalDialog";

interface EditorProps {
  close(): void;
  save(next: Product): string;
}

function link(value: string) {
  const input = value.trim();
  if (!input) return "";
  return safeLink(/^[a-z]+:/i.test(input) ? input : "https://" + input);
}

export function ProductForm({ product, close, save }: EditorProps & { product?: Product }) {
  const [form, set] = useState<Product>(() => product ?? {
    id: crypto.randomUUID(), name: "", kind: "Plugin", plan: "Free", summary: "", repo: "", website: "", releases: [], archived: false,
  });
  const [error, setError] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    const repo = link(form.repo);
    const website = link(form.website);
    if (form.syncGithub && !githubRepo(repo)) return setError("Use a public GitHub repository URL or switch off automatic sync.");
    if (!form.name.trim()) return setError("Enter a product name.");
    if ((form.repo.trim() && !repo) || (form.website.trim() && !website)) return setError("Use a web address without embedded credentials.");
    if (form.releases.some(r => !editions(form.plan).includes(r.edition))) {
      return setError("Choose Free + Pro to keep the editions in your release history.");
    }
    setError(save({ ...form, name: form.name.trim(), summary: form.summary.trim(), repo, website,
      hadPro: !!form.hadPro || form.plan !== "Free" }));
  }
  return <ProductDrawer title={product ? "Edit product" : "Add product"} context="Products" close={close}>
    <form className="product-form" onSubmit={submit}>
      <label>Product name<input required data-dialog-focus maxLength={100} placeholder="My plugin or app" value={form.name} onChange={e => set({ ...form, name: e.target.value })} /></label>
      <div className="product-fields">
        <label>Type<WorkspaceSelect label="Type" options={options(kinds)} value={form.kind} onChange={kind => set({ ...form, kind })} /></label>
        <label>Editions<WorkspaceSelect label="Editions" options={options(plans)} value={form.plan} onChange={plan => set({ ...form, plan })} /></label>
      </div>
      <p className="muted">{form.plan === "Free" ? "You can add a Pro edition later." : "Manage license keys for the Pro edition on your server."}</p>
      <label>Short description<input value={form.summary} maxLength={200} placeholder="What does it do?" onChange={e => set({ ...form, summary: e.target.value })} /></label>
      <label>Repository<input inputMode="url" placeholder="github.com/owner/repository" value={form.repo} onChange={e => set({ ...form, repo: e.target.value })} /></label>
      <label className="product-check"><input type="checkbox" checked={!!form.syncGithub} onChange={e => set({ ...form, syncGithub: e.target.checked })}/>Sync public GitHub releases</label>
      {form.syncGithub && <p className="muted">Import new stable releases into {form.plan === "Pro" ? "Pro" : "Free"} every six hours. Publish ZIPs separately under Updates.</p>}
      <label>Product page<input inputMode="url" placeholder="https://example.com/product" value={form.website} onChange={e => set({ ...form, website: e.target.value })} /></label>
      {error && <p role="alert">{error}</p>}
      <footer><button className="secondary-action" type="button" onClick={close}>Cancel</button>
        <button className="primary-action">{product ? "Save changes" : "Save product"}</button></footer>
    </form>
  </ProductDrawer>;
}

export function ReleaseForm({ product, release, close, save }: EditorProps & { product: Product; release?: Release }) {
  const [form, set] = useState<Release>(() => release ?? {
    id: crypto.randomUUID(), date: today(), edition: editions(product.plan)[0], version: "", draft: false, notes: "", url: "",
  });
  const [remove, setRemove] = useState(false);
  const [error, setError] = useState("");
  const others = product.releases.filter(r => r.id !== form.id);
  function submit(event: FormEvent) {
    event.preventDefault();
    const version = form.version.trim().replace(/^v(?=\d)/i, "");
    if (!version || !form.date) return setError("Enter a version and a date.");
    if (others.some(r => r.edition === form.edition && tag(r.version).toLowerCase() === tag(version).toLowerCase())) {
      return setError("This edition already has that version. Edit the existing entry or choose another version.");
    }
    if (!form.draft && form.date > today()) return setError("Save future releases as drafts until they ship.");
    const url = link(form.url);
    if (form.url.trim() && !url) return setError("Use a web address without embedded credentials.");
    const next = { ...form, version, notes: form.notes.trim(), url };
    setError(save({ ...product, releases: [next, ...others].sort(releaseOrder) }));
  }
  return <ProductDrawer title={release ? "Edit version" : "Add version"} context={product.name} close={close}>
    <form className="product-form" onSubmit={submit}>
      <div className="product-fields">
        <label>Version<input data-dialog-focus required maxLength={50} placeholder="1.0.0" value={form.version} onChange={e => set({ ...form, version: e.target.value })} /></label>
        <label>Edition<WorkspaceSelect label="Edition" value={form.edition} options={options(editions(product.plan))}
          disabled={editions(product.plan).length === 1} onChange={edition => set({ ...form, edition })} /></label>
      </div>
      {release?.githubId && product.syncGithub && <p className="muted">GitHub sync keeps your edits. Deleted GitHub versions may return on the next sync.</p>}
      <div className="product-fields">
        <label>Status<WorkspaceSelect label="Status" options={options(["Released", "Draft"])} value={form.draft ? "Draft" : "Released"}
          onChange={status => set({ ...form, draft: status === "Draft" })} /></label>
        <label>{form.draft ? "Target date" : "Release date"}<input type="date" required value={form.date} onChange={e => set({ ...form, date: e.target.value })} /></label>
      </div>
      <label>Changelog<textarea rows={8} placeholder={"Added…\nImproved…\nFixed…"} value={form.notes} onChange={e => set({ ...form, notes: e.target.value })} /></label>
      <label>Release link<input inputMode="url" placeholder="GitHub release or hosted download page" value={form.url} onChange={e => set({ ...form, url: e.target.value })} /></label>
      <p className="muted">This records the version in WorkflowY. Publish the files on GitHub or your host separately.</p>
      {error && <p role="alert">{error}</p>}
      <footer>
        {release && <button className="secondary-action product-danger" type="button" onClick={() => setRemove(true)}>Delete</button>}
        <button className="secondary-action" type="button" onClick={close}>Cancel</button>
        <button className="primary-action">{form.draft ? "Save draft" : "Save version"}</button>
      </footer>
    </form>
    {remove && release && <RemovalDialog context={product.name} title={"Delete " + tag(release.version) + "?"} action="Delete version"
      onCancel={() => setRemove(false)} onConfirm={() => { setRemove(false); setError(save({ ...product, releases: others })); }}>
      This removes the version and its changelog from WorkflowY. Files on GitHub or your host will stay in place.
    </RemovalDialog>}
  </ProductDrawer>;
}
