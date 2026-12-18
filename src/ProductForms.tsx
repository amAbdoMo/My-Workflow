import { WorkspaceSummary } from "./WorkspaceNavigation";
import { useState, type FormEvent } from "react";
import { changeEditions, editions, githubRepo, kinds, options, plans, releaseOrder, safeLink, tag, today, type Product, type Release } from "./productModel";
import { apiFetch } from "./api";
import { syncProductChanges } from "./sync";
import type { Distribution } from "./productModel";
import { ProductDrawer } from "./ProductTools";
import WorkspaceSelect from "./WorkspaceSelect";
import WorkspaceDatePicker from "./WorkspaceDatePicker";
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
    if (form.syncGithub && !githubRepo(repo)) return setError("Use a GitHub repository URL or switch off automatic sync.");
    if (!form.name.trim()) return setError("Enter a product name.");
    if ((form.repo.trim() && !repo) || (form.website.trim() && !website)) return setError("Use a web address without embedded credentials.");
    const updated = changeEditions({ ...form, plan: product?.plan ?? form.plan }, form.plan);
    setError(save({ ...updated, name: form.name.trim(), summary: form.summary.trim(), repo, website }));
  }
  return <ProductDrawer title={product ? "Edit product" : "Add product"} context="Products" close={close}>
    <form className="product-form" onSubmit={submit}>
      <label>Product name<input required data-dialog-focus maxLength={100} placeholder="My plugin or app" value={form.name} onChange={e => set({ ...form, name: e.target.value })} /></label>
      <div className="product-fields">
        <label>Type<WorkspaceSelect label="Type" options={options(kinds)} value={form.kind} onChange={kind => set({ ...form, kind })} /></label>
        <label>Editions<WorkspaceSelect label="Editions" options={options(plans)} value={form.plan} onChange={plan => set({ ...form, plan })} /></label>
      </div>
      <p className="muted">{form.plan === "Free" ? "Free updates work without a key." : "Only the Pro edition uses license keys."}</p>
      {product && product.plan !== form.plan && <p className="product-secret" role="status">
        {form.plan === "Free + Pro" ? "Both editions will be available." :
          form.releases.some(r => r.edition === form.plan) || form.pausedReleases?.length
            ? "Each edition keeps its history. Choose Free + Pro to see both."
            : "Versions and changelogs move to " + form.plan + "."}
        {form.plan === "Free" && " Pro keys and Pro downloads will pause."}
      </p>}
      <label>Short description<input value={form.summary} maxLength={200} placeholder="What does it do?" onChange={e => set({ ...form, summary: e.target.value })} /></label>
      <label>Repository<input inputMode="url" placeholder="github.com/owner/repository" value={form.repo} onChange={e => set({ ...form, repo: e.target.value })} /></label>
      {product && <label className="product-check"><input type="checkbox" checked={!!form.syncGithub} onChange={e => set({ ...form, syncGithub: e.target.checked })}/>Sync GitHub releases</label>}
      {form.syncGithub && <p className="muted">Import new stable releases into {form.plan === "Pro" ? "Pro" : "Free"} every six hours. Add a ZIP from Releases when you want to deliver an update.</p>}
      <label>Product page<input inputMode="url" placeholder="https://example.com/product" value={form.website} onChange={e => set({ ...form, website: e.target.value })} /></label>
      {error && <p role="alert">{error}</p>}
      <footer><button className="secondary-action" type="button" onClick={close}>Cancel</button>
        <button className="primary-action">{product ? "Save changes" : "Save product"}</button></footer>
    </form>
  </ProductDrawer>;
}


export function ReleaseForm({ product, release, build, close, save, refresh }: {
  product: Product; release?: Release; build?: Distribution["packages"][number];
  close(): void; save(next: Product, previous: Product): string; refresh(): void;
}) {
  const [form, set] = useState<Release>(() => release ?? {
    id: crypto.randomUUID(), date: today(), edition: editions(product.plan)[0], version: "", draft: true, notes: "", url: "",
  });
  const [base, setBase] = useState(product);
  const [file, setFile] = useState<File>();
  const [remove, setRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const others = base.releases.filter(r => r.id !== form.id);
  const existing = base.releases.find(r => r.id === form.id);
  const published = existing && !existing.draft;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    const draft = action ? action === "draft" : !published;
    const version = form.version.trim().replace(/^v(?=\d)/i, "");
    if (!version || !form.date) return setError("Enter a version and a date.");
    if (others.some(r => r.edition === form.edition && tag(r.version).toLowerCase() === tag(version).toLowerCase())) {
      return setError("This edition already has that version. Edit the existing entry or choose another version.");
    }
    if (!draft && form.date > today()) return setError("Choose today or an earlier release date, or save a draft.");
    const url = link(form.url);
    if (form.url.trim() && !url) return setError("Use a web address without embedded credentials.");
    if (file && (!/^\d+(?:\.\d+){0,3}$/.test(version) || !file.size || file.size > 32 * 1024 ** 2)) {
      return setError("Use a numeric version like 1.2.0 and a ZIP up to 32 MB.");
    }
    const next = { ...form, version, draft, notes: form.notes.trim(), url };
    const withRelease = (item: Release) => ({ ...base, releases: [item, ...others].sort(releaseOrder) });
    let previous = base;
    function persist(item: Release) {
      const updated = withRelease(item);
      const problem = save(updated, previous);
      if (problem) throw new Error(problem);
      previous = updated;
      setBase(updated);
    }
    setBusy(true);
    setError("");
    try {
      if (file && !build) {
        // Stage a new ZIP privately. Only a successful upload may turn a draft into a release.
        const stage = { ...next, draft: !published || draft };
        persist(stage);
        await syncProductChanges();
        const query = new URLSearchParams({ version, edition: next.edition, draft: String(stage.draft) });
        await apiFetch("/api/updates/" + encodeURIComponent(product.id) + "/" + encodeURIComponent(form.id) +
          "/publish?" + query, { method: "POST", body: file });
        setFile(undefined);
        if (stage.draft !== draft) persist(next);
      } else persist(next);
      if (file || build) {
        await syncProductChanges();
        refresh();
      }
      close();
    } catch (e) {
      refresh();
      const saved = previous !== base ? (previous.releases.find(r => r.id === form.id)?.draft ? "Draft saved. " : "Version saved. ") : "";
      setError(saved + (e instanceof Error ? e.message : "Could not save this release."));
    } finally { setBusy(false); }
  }

  return <ProductDrawer title={release ? "Edit version" : "Add version"} context={product.name} close={() => { if (!busy) close(); }}>
    <form className="product-form" onSubmit={submit}>
      <fieldset disabled={busy} className="release-fields">
        <div className="product-fields">
          <label>Version<input data-dialog-focus required disabled={!!build} maxLength={50} placeholder="1.0.0" value={form.version} onChange={e => set({ ...form, version: e.target.value })} /></label>
          {product.plan === "Free + Pro" && <label>Edition<WorkspaceSelect label="Edition" value={form.edition} options={options(editions(product.plan))}
            disabled={!!build} onChange={edition => set({ ...form, edition })} /></label>}
        </div>
        <label>Changelog<textarea rows={5} placeholder={"Added…\nImproved…\nFixed…"} value={form.notes} onChange={e => set({ ...form, notes: e.target.value })} /></label>
        {build && build.edition !== form.edition ? <p className="product-secret">The {build.edition} ZIP is paused. Withdraw it in Releases before uploading a {form.edition} ZIP.</p> :
          build ? <p className="product-secret">ZIP attached · {Math.ceil(build.size / 1024)} KB. Withdraw the ZIP from Releases to change its version or edition.</p> :
          <label>Upload ZIP (optional)<input type="file" accept=".zip,application/zip" onChange={e => setFile(e.target.files?.[0])}/></label>}
        <p>{file || build?.edition === form.edition ? "Drafts keep the ZIP private. Publishing offers it to connected " + form.edition + " installations." :
          "Without a ZIP, publishing only adds this version to your release history."}</p>
        <details className="release-options" open={form.date > today() || undefined}>
          <WorkspaceSummary icon="schedule">Date and release link</WorkspaceSummary>
          <label>Release date<WorkspaceDatePicker label="Release date" value={form.date} onChange={date => set({ ...form, date })} /></label>
          <label>Release link<input inputMode="url" placeholder="GitHub or product page" value={form.url} onChange={e => set({ ...form, url: e.target.value })} /></label>
          {release?.githubId && product.syncGithub && <p>GitHub sync keeps your edits. Deleted versions may return on the next sync.</p>}
        </details>
        {error && <p role="alert">{error}</p>}
        {busy && <p role="status">{file ? "Uploading ZIP…" : "Saving…"}</p>}
        <footer>
          {existing && !build && <button className="secondary-action product-danger" type="button" onClick={() => setRemove(true)}>Delete</button>}
          <button className="secondary-action" type="button" onClick={close}>Cancel</button>
          {!published && <button className="secondary-action" value="draft">Save draft</button>}
          <button className="primary-action" value="publish">{published && !file ? "Save changes" : "Publish release"}</button>
          {published && <button className="secondary-action" value="draft">Move to draft</button>}
        </footer>
      </fieldset>
    </form>
    {remove && existing && <RemovalDialog context={product.name} title={"Delete " + tag(existing.version) + "?"} action="Delete version"
      onCancel={() => setRemove(false)} onConfirm={() => {
        setRemove(false);
        const error = save({ ...base, releases: others }, base);
        if (error) setError(error);
        else close();
      }}>
      This removes the version and its changelog from WorkflowY. Files on GitHub stay in place.
    </RemovalDialog>}
  </ProductDrawer>;
}
