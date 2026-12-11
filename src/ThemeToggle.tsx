import { WorkspaceIcon } from "./WorkspaceNavigation";
import "./ThemeToggle.css";

export default function ThemeToggle({ theme, onToggle }: { theme: string; onToggle(): void }) {
  const light = theme === "light";
  return (
    <button
      className="theme-toggle"
      type="button"
      role="switch"
      aria-label="Light mode"
      aria-checked={light}
      title={light ? "Switch to dark mode" : "Switch to light mode"}
      onClick={onToggle}
    >
      <WorkspaceIcon name={light ? "sun" : "moon"} />
      <span>{light ? "Light" : "Dark"} mode</span>
      <span className="theme-landscape" aria-hidden="true">
        <svg viewBox="0 0 68 32" fill="none">
          <g className="theme-stars" fill="#dcfffa">
            <path d="M41 3q0 4 3.5 4Q41 7 41 11q0-4-3.5-4Q41 7 41 3M58 9q0 3 3 3-3 0-3 3 0-3-3-3 3 0 3-3" />
            <circle cx="33" cy="13" r="1" /><circle cx="51" cy="5" r=".9" />
            <circle cx="48" cy="14" r=".8" /><circle cx="28" cy="5" r=".65" />
          </g>
          <g className="theme-clouds" fill="#fff">
            <path d="M2 15q0-3 4-3a5 5 0 0 1 9-2q5-1 6 5Z" />
            <path opacity=".75" d="M21 9q1-3 4-2a4 4 0 0 1 7 0q4 0 4 2Z" />
          </g>
          <path className="theme-peaks" d="M0 24 14 15l12 7 10-7 8 5 8-3 16 7v8H0Z" />
          <path className="theme-ridge" d="M0 21q13-3 26 4t42-7v14H0Z" />
          <path className="theme-hills" d="M0 25q10-5 28 2t40-3v8H0Z" />
        </svg>
        <span className="theme-orb" />
      </span>
    </button>
  );
}
