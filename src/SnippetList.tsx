import type { Snippet } from "../platform/shared/contracts";
import { memo } from "react";
import { Star } from "lucide-react";
import { MintSky } from "./MintStarfield";
import { languages, snippetLanguage } from "./snippetLanguage";

function LanguageLabel({ snippet }: { snippet: Snippet }) {
  const lang = snippetLanguage(snippet);
  return <span className="snippet-type" data-language={lang} title={languages[lang]}>
    {lang === "text" ? "TXT" : lang.toUpperCase()}
  </span>;
}

type ToggleFavorite = (id: string, keyboard: boolean) => void;

export function SnippetStar({ snippet, onToggle }: { snippet: Snippet; onToggle: ToggleFavorite }) {
  const action = snippet.favorite ? "Remove from favorites" : "Add to favorites";
  return (
    <button type="button" className="snippet-star" aria-label={"Favorite " + snippet.title}
      title={action} aria-pressed={Boolean(snippet.favorite)} onClick={event => onToggle(snippet.id, event.detail === 0)}>
      <Star size={17} aria-hidden="true" />
    </button>
  );
}

interface SnippetListProps {
  filteredSnippets: Snippet[];
  showSnippetLibrarySky: boolean;
  selectedSnippet: Snippet | null;
  setSelectedSnippetId(id: string): void;
  setSnippetView(view: string): void;
  appScrollRef: React.RefObject<HTMLElement | null>;
  favoritesOnly: boolean;
  setFavoritesOnly(value: boolean): void;
  favoritesButton: React.RefObject<HTMLButtonElement | null>;
  toggleSnippetFavorite: ToggleFavorite;
}

export default memo(function SnippetList({
  filteredSnippets, showSnippetLibrarySky, selectedSnippet, setSelectedSnippetId, setSnippetView,
  appScrollRef, favoritesOnly, setFavoritesOnly, favoritesButton, toggleSnippetFavorite,
}: SnippetListProps) {
  return (
    <aside className="snippet-list" aria-label="Snippet library">
      <div className={showSnippetLibrarySky ? "snippet-list-label mint-feature" : "snippet-list-label"}>
        {showSnippetLibrarySky && <MintSky layer="feature" scene="snippets" />}
        <strong>Snippet library</strong>
        <span aria-live="polite">{filteredSnippets.length} shown</span>
        <button ref={favoritesButton} type="button" className="snippet-favorites" aria-pressed={favoritesOnly}
          onClick={() => setFavoritesOnly(!favoritesOnly)}>
          <Star size={15} aria-hidden="true" />Favorites
        </button>
      </div>
      {filteredSnippets.length === 0 ? (
        <div className="empty-inline">{favoritesOnly ? "No matching favorites. Turn off Favorites to see other snippets." : "No snippets found."}</div>
      ) : (
        filteredSnippets.map(snippet => (
          <div className="snippet-list-row" key={snippet.id}>
            <button
              className="snippet-list-item"
              type="button"
              aria-current={selectedSnippet?.id === snippet.id ? "true" : undefined}
              onClick={() => { setSelectedSnippetId(snippet.id); setSnippetView("preview"); appScrollRef.current?.scrollTo?.(0, 0); }}
            >
              <div><strong>{snippet.title}</strong><span>{snippet.category || "Uncategorized"}</span></div>
              <LanguageLabel snippet={snippet} />
            </button>
            <SnippetStar snippet={snippet} onToggle={toggleSnippetFavorite} />
          </div>
        ))
      )}
    </aside>
  );
});
