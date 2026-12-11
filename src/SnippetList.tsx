import type { Snippet } from "../platform/shared/contracts";
import { memo } from "react";
import { MintSky } from "./MintStarfield";
import { WorkspaceIcon } from "./WorkspaceNavigation";

export default memo(function SnippetList({ filteredSnippets, showSnippetLibrarySky, selectedSnippet, setSelectedSnippetId, setSnippetView, appScrollRef }: { filteredSnippets: Snippet[]; showSnippetLibrarySky: boolean; selectedSnippet: Snippet | null; setSelectedSnippetId(id: string): void; setSnippetView(view: string): void; appScrollRef: React.RefObject<HTMLElement | null> }) {
  return (
    <aside className="snippet-list" aria-label="Snippet library">
      <div className={`snippet-list-label${showSnippetLibrarySky ? " mint-feature" : ""}`}>
        {showSnippetLibrarySky && <MintSky layer="feature" scene="snippets" />}
        <strong>Snippet library</strong><span>{filteredSnippets.length} shown</span>
      </div>
      {filteredSnippets.length === 0 ? (
        <div className="empty-inline">No snippets found.</div>
      ) : (
        filteredSnippets.map((snippet) => (
          <button
            className={selectedSnippet?.id === snippet.id ? "snippet-list-item snippet-list-item-active" : "snippet-list-item"}
            type="button"
            key={snippet.id}
            onClick={() => { setSelectedSnippetId(snippet.id); setSnippetView("preview"); appScrollRef.current?.scrollTo?.(0, 0); }}
          >
            <div><strong>{snippet.title}</strong><span>{snippet.category || "Uncategorized"}</span></div>
            <WorkspaceIcon name="chevron" />
          </button>
        ))
      )}
    </aside>
  );
});
