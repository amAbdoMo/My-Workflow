import { useEffect, useState } from "react";
import { Archive, ArchiveRestore, ArrowUpRight, Boxes, ChevronDown, GitBranch, Globe, KeyRound, Pencil, Puzzle, Settings2, Tag } from "lucide-react";
import { WorkspaceHeading, WorkspaceIcon } from "./WorkspaceNavigation";
import WorkspaceSelect from "./WorkspaceSelect";
import { MintSky } from "./MintStarfield";
import { changelog, displayDate, editions, options, PRODUCTS_KEY, readProducts, safeLink, searchText, tag, type Product, type Release, type Distribution } from "./productModel";
import { ProductForm, ReleaseForm } from "./ProductForms";
import { CopyText, PackageArt } from "./ProductTools";
import ProductLicenses from "./ProductLicenses";
import GitHubPlugins from "./GitHubPlugins";
import { DeliveryStatus, ProductSettings, useDistribution } from "./ProductSettings";
import { apiFetch } from "./api";
import RemovalDialog from "./RemovalDialog";
import "./Products.css";

type Editor = { type: "product"; product?: Product };
type Build = Distribution["packages"][number];

function ProductLink({ href, children }: { href: string; children: React.ReactNode }) {
  return safeLink(href) ? <a href={safeLink(href)} target="_blank" rel="noopener noreferrer">{children}<ArrowUpRight /></a> : null;
}

function Timeline({ product, edit, stats, refresh }: {
  product: Product; edit(release?: Release): void; stats?: Distribution; refresh(): void;
}) {
  const [target, setTarget] = useState<Build>();
  const [error, setError] = useState("");
  async function withdraw(build: Build) {
    setTarget(undefined);
    setError("");
    try {
      await apiFetch("/api/updates/" + encodeURIComponent(product.id) + "/" + encodeURIComponent(build.releaseId) + "/withdraw", { method: "POST" });
      refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not withdraw ZIP."); }
  }
  const [filter, setFilter] = useState("All editions");
  const [query, setQuery] = useState("");
  const versions = product.releases.filter(r => (filter === "All editions" || r.edition === filter) &&
    [tag(r.version), r.notes, r.date].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const released = versions.filter(r => !r.draft);
  return <div className="product-timeline">
    <div className="product-bar">
      <h3>Version history <small>{product.releases.length}</small></h3>
      {!product.archived && <button type="button" className="primary-action" onClick={() => edit()}><WorkspaceIcon name="plus" />Add version</button>}
    </div>
    {stats && <div className="release-stats">
      <span>{stats.active.toLocaleString()} active {stats.active === 1 ? "install" : "installs"} · 30 days</span>
      <span>{stats.downloads.toLocaleString()} ZIP {stats.downloads === 1 ? "download" : "downloads"}</span>
      {stats.github && <span>{stats.github.downloads.toLocaleString()} GitHub downloads</span>}
    </div>}
    {error && <p role="alert">{error}</p>}
    {product.releases.length > 0 && <div className="product-history-tools">
      <input aria-label="Search versions" placeholder="Search versions or changes" value={query} onChange={e => setQuery(e.target.value)} />
      {product.plan === "Free + Pro" && <WorkspaceSelect label="Filter editions" options={options(["All editions", "Free", "Pro"])} value={filter} onChange={setFilter} />}
      {released.length > 0 && <CopyText label="Copy changelog" text={changelog(released)} />}
    </div>}
    {!versions.length && <p className="product-prompt">{product.releases.length ? "No matching versions." : product.archived ?
      "No releases recorded." : "Add your first version to record what changed, or save a draft for the next release."}</p>}
    {versions.map((r, i) => {
      const build = stats?.packages.find(b => b.releaseId === r.id && b.version === r.version && b.edition === r.edition);
      return <details key={r.id} className="product-release" open={i === 0 || !!query} data-draft={r.draft}>
      <summary>
        <Tag/><strong>{tag(r.version)}</strong>
        <span className="product-badge">{r.edition}</span>
        {r.draft && <span className="product-badge product-draft">Draft</span>}
        {build && <span className="product-badge">{build.live ? "ZIP live" : r.draft ? "Private ZIP" : "ZIP paused"}</span>}
        <time dateTime={r.date}>{displayDate(r.date)}</time><ChevronDown/>
      </summary>
      <div className="product-notes">
        <p dir="auto">{r.notes || "No changes recorded."}</p>
        {build && <div className="product-bar release-zip">
          <small>{Math.ceil(build.size / 1024).toLocaleString()} KB · {build.downloads} downloads</small>
          <button type="button" className="secondary-action" onClick={() => setTarget(build)}>Withdraw ZIP</button>
        </div>}
        <div className="product-actions">
          <ProductLink href={r.url}>Release page</ProductLink>
          <CopyText label="Copy notes" text={changelog([r])}/>
          {!product.archived && <button className="secondary-action" type="button" onClick={() => edit(r)}><Pencil/>{r.draft ? "Edit draft" : "Edit version"}</button>}
        </div>
      </div>
    </details>;})}
    {stats?.packages.filter(b => !product.releases.some(r => r.id === b.releaseId && r.version === b.version && r.edition === b.edition)).map(b =>
      <div className="product-bar release-zip" key={b.releaseId}>
        <span>Unlinked ZIP · {b.edition} {tag(b.version)}</span>
        <button className="secondary-action" onClick={() => setTarget(b)}>Withdraw ZIP</button>
      </div>)}
    {target && <RemovalDialog context={product.name} title="Withdraw this ZIP?" action="Withdraw ZIP"
      onConfirm={() => withdraw(target)} onCancel={() => setTarget(undefined)}>
      This deletes the hosted file for {target.edition} {tag(target.version)} and keeps its changelog. Earlier releases may still be available.
    </RemovalDialog>}
  </div>;
}


const sections = [["Releases", Tag], ["Licenses", KeyRound], ["Settings", Settings2]] as const;
function ProductWorkspace({ current, edit, save, archive, remove }: {
  current: Product; edit(): void; save(next: Product, previous: Product): string; archive(): void; remove(): void;
}) {
  const [tab, setTab] = useState("Releases");
  const [editor, setEditor] = useState<{ product: Product; release?: Release }>();
  const { stats, error, refresh } = useDistribution(current);
  return <div className="product-detail">
        <div className="product-cover mint-feature">
          <MintSky layer="feature" scene="products" />
          <PackageArt />
          <div className="product-info">
            <p className="card-kicker">{current.archived && "Archived · "}{current.kind} · {current.plan}{current.githubPrivate && " · Private"}</p>
            <h3 dir="auto">{current.name}</h3>
            {current.summary && <p>{current.summary}</p>}
            <div className="product-actions">{editions(current.plan).map(edition => {
              const latest = current.releases.find(r => !r.draft && r.edition === edition);
              return latest && <span className="product-badge" key={edition}>{edition} {tag(latest.version)}</span>;
            })}</div>
            <div className="product-actions">
              <ProductLink href={current.repo}><GitBranch/>Repository</ProductLink>
              <ProductLink href={current.website}><Globe/>Product page</ProductLink>
            </div>
          </div>

          <DeliveryStatus product={current} stats={stats} error={error}/>
        </div>
        <div className="product-tabs" role="tablist" aria-label="Product sections">
          {sections.map(([name, Icon], index) => <button type="button" key={name} role="tab"
            id={"product-tab-" + name} aria-selected={tab === name} aria-controls="product-panel"
            tabIndex={tab === name ? 0 : -1} onClick={() => setTab(name)} onKeyDown={event => {
              const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
              if (!step && event.key !== "Home" && event.key !== "End") return;
              event.preventDefault();
              const next = step ? (index + step + sections.length) % sections.length : event.key === "Home" ? 0 : sections.length - 1;
              const name = sections[next][0];
              setTab(name);
              document.getElementById("product-tab-" + name)?.focus();
            }}>
            <Icon/>{name}
          </button>)}
        </div>
        {error && <div className="product-bar"><span>Update status unavailable.</span><button className="secondary-action" onClick={refresh}>Retry</button></div>}
        <div id="product-panel" role="tabpanel" aria-labelledby={"product-tab-" + tab}>
        {tab === "Releases" && <Timeline key={current.plan} product={current} stats={stats} refresh={refresh}
          edit={release => setEditor({ product: current, release })} />}
        {tab === "Licenses" && (current.hadPro || current.plan !== "Free" ? <ProductLicenses product={current}/> :
          <div className="product-timeline product-form"><h3>Free edition</h3>
            <p>Free installations don’t need a key. Add a Pro edition to start issuing licenses.</p>
            {!current.archived && <button className="secondary-action" onClick={edit}>Edit product</button>}
          </div>)}
        {tab === "Settings" && <ProductSettings product={current} stats={stats} edit={edit} refresh={refresh}>
            <button type="button" className="secondary-action product-archive" aria-label={current.archived ? "Restore product" : "Archive product"}
              title={current.archived ? "Restore product" : "Archive product"} onClick={() => archive()}>
              {current.archived ? <><ArchiveRestore/>Restore</> : <><Archive/><span>Archive</span></>}
            </button>
            {current.archived && <button className="secondary-action product-danger" type="button" onClick={() => remove()}>Delete product</button>}
          {current.archived && current.hadPro && <small>Archiving leaves existing license keys active.</small>}

        </ProductSettings>}
        </div>
        {editor && <ReleaseForm product={editor.product} release={editor.release}
          build={stats?.packages.find(b => b.releaseId === editor.release?.id)}
          close={() => setEditor(undefined)} save={save} refresh={refresh}/>}
      </div>;
}

export default function Products({ jump }: { jump?: { id: string } }) {
  const [products, setProducts] = useState(readProducts);
  const [selected, setSelected] = useState(jump?.id);
  const [editor, setEditor] = useState<Editor>();
  const [githubOpen, setGithubOpen] = useState(false);
  const [removing, setRemoving] = useState<Product>();
  const [filter, setFilter] = useState("Active");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const refresh = () => setProducts(readProducts());
    window.addEventListener("wizard-remote-sync", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("wizard-remote-sync", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  useEffect(() => {
    if (!jump) return;
    setSelected(jump.id);
    setQuery("");
    setFilter(readProducts()?.find(p => p.id === jump.id)?.archived ? "Archived" : "Active");
  }, [jump]);

  if (!products) return <p role="alert">Unable to read your products. Reload the workspace before editing.</p>;
  const visible = products.filter(p => p.archived === (filter === "Archived") &&
    (["Active", "Archived"].includes(filter) || editions(p.plan).includes(filter)) &&
    searchText(p).includes(query.trim().toLowerCase()));
  const current = visible.find(p => p.id === selected) ?? visible[0];
  const close = () => setEditor(undefined);
  async function remove(product: Product) {
    setRemoving(undefined);
    try {
      const distribution = await apiFetch<{ packages: unknown[] }>("/api/updates/" + encodeURIComponent(product.id));
      if (distribution.packages.length) return setError("Withdraw the ZIP files in Releases before deleting this product.");
      if (product.hadPro || product.plan !== "Free") {
        const keys = await apiFetch<unknown[]>("/api/licenses/" + encodeURIComponent(product.id));
        if (keys.length) return setError("Keep this product archived to retain access to its issued keys.");
      }
      const latest = readProducts();
      if (!latest || JSON.stringify(latest.find(p => p.id === product.id)) !== JSON.stringify(product)) {
        return setError("This product has changed. Check it again before deleting.");
      }
      const remaining = latest.filter(p => p.id !== product.id);
      localStorage.setItem(PRODUCTS_KEY, JSON.stringify(remaining));
      setProducts(remaining);
      setError("");
      if (!remaining.some(p => p.archived)) setFilter("Active");
    } catch { setError("Cannot delete this product. Check your connection and try again."); }
  }
  function save(next: Product, previous = editor?.product) {
    const latest = readProducts();
    if (!latest || JSON.stringify(latest.find(p => p.id === next.id)) !== JSON.stringify(previous)) {
      return "This product changed elsewhere. Reopen it to see the latest version.";
    }
    if (latest.some(p => p.id !== next.id && p.name.toLowerCase() === next.name.toLowerCase())) {
      return "This name is already in your active or archived products.";
    }
    const updated = previous ? latest.map(p => p.id === next.id ? next : p) : [next, ...latest];
    try { localStorage.setItem(PRODUCTS_KEY, JSON.stringify(updated)); }
    catch { return "Could not save this product. Check the available space on your device."; }
    setProducts(updated);
    setError("");
    if (!previous || editor?.type === "product" || previous.archived !== next.archived) {
      setQuery("");
      setFilter("Active");
    }
    setSelected(next.id);
    close();
    return "";
  }

  return <section className="products">
    <WorkspaceHeading title="Products" description="Manage your plugins, apps and releases.">
      <div className="product-actions">
        <button type="button" className="secondary-action" onClick={() => setGithubOpen(true)}><GitBranch/>GitHub import</button>
        {products.length > 0 && <button type="button" className="primary-action" onClick={() => setEditor({ type: "product" })}>
          <WorkspaceIcon name="plus" />Add product</button>}
      </div>
    </WorkspaceHeading>
    {githubOpen && <GitHubPlugins close={() => setGithubOpen(false)} select={(id, archived) => {
      setSelected(id);
      setFilter(archived ? "Archived" : "Active");
      setQuery("");
      setGithubOpen(false);
    }}/>}
    {error && <p role="alert">{error}</p>}
    {!products.length ? <div className="product-start mint-feature">
      <MintSky layer="feature" scene="products" />
      <PackageArt/>
      <div><p className="card-kicker">Release history</p><h3>Track your first plugin or app</h3>
        <p>Keep free GitHub releases and paid editions together. Save a changelog for each version and issue keys for Pro customers.</p>
        <button type="button" className="primary-action" onClick={() => setEditor({ type: "product" })}><WorkspaceIcon name="plus"/>Add product</button>
      </div>
    </div> : <div className="product-layout">
      <aside className="product-shelf" aria-label="Product library">
        <div className="product-filters">
          <input type="search" aria-label="Search products" placeholder="Search products" value={query} onChange={e => setQuery(e.target.value)}/>
          <WorkspaceSelect label="Product filter" options={options(["Active", "Free", "Pro", "Archived"])} value={filter} onChange={value => { setError(""); setFilter(value); }}/>
        </div>
        {current && <div className="product-picker"><WorkspaceSelect label="Choose product" value={current.id}
          options={visible.map(p => ({ label: p.name, value: p.id }))} onChange={setSelected}/></div>}
        <div className="product-rows">
          {visible.map(p => <button type="button" key={p.id} aria-pressed={p.id === current?.id} onClick={() => setSelected(p.id)}>
            <span className="product-glyph">{p.kind === "Plugin" ? <Puzzle/> : <Boxes/>}</span>
            <span><strong>{p.name}</strong><small>{p.kind} · {p.plan}</small></span><WorkspaceIcon name="chevron"/>
          </button>)}
        </div>
      </aside>
      {!current ? <div className="product-prompt"><p>No products match this view.</p>
        <button type="button" className="secondary-action" onClick={() => { setQuery(""); setFilter(filter === "Active" && !query ? "Archived" : "Active"); }}>
          {filter === "Active" && !query ? "Show archive" : "Show active products"}</button></div> :
      <ProductWorkspace key={current.id} current={current} edit={() => setEditor({ type: "product", product: current })}
        save={(next, previous) => save(next, previous)} remove={() => setRemoving(current)}
        archive={() => setError(save({ ...current, archived: !current.archived }, current))} />}
    </div>}
    {editor?.type === "product" && <ProductForm product={editor.product} close={close} save={save} />}
    {removing && <RemovalDialog title={"Delete " + removing.name + "?"} action="Delete product" context="Products"
      onCancel={() => setRemoving(undefined)} onConfirm={() => remove(removing)}>
      This permanently removes its versions and changelogs from WorkflowY. External repositories and downloads stay in place.
    </RemovalDialog>}
  </section>;
}
