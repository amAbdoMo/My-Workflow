import { memo, useId, useState } from "react";
import { projectHost } from "../platform/shared/projectHost";
import { apiFetch } from "./api";
import "./ProjectIcon.css";

const loaded = new Map<string, string>();

// Project links have already been parsed by getProjectHref. Only request public
// website icons over HTTPS, without any project paths, query strings or ports.
function websiteHost(href: string) {
  if (!href) return "";
  const { hostname, port } = new URL(href);
  return port ? "" : projectHost(hostname);
}

function WebsiteIcon({ host }: { host: string }) {
  const origin = "https://" + host;
  const [sources, setSources] = useState(() => {
    const preferred = loaded.get(host);
    const standard = origin + "/favicon.ico";
    return preferred && preferred !== standard ? [preferred, standard] : [standard];
  });
  const [ready, setReady] = useState(false);
  const [source, ...remaining] = sources;
  if (!source) return null;
  async function next() {
    if (loaded.get(host) === source) loaded.delete(host);
    if (source !== origin + "/favicon.ico") {
      setSources(remaining);
      return;
    }
    const icons = await apiFetch<string[]>("/api/project-icons", { method: "POST", body: { host } }).catch(() => []);
    const candidates = new Set([...(Array.isArray(icons) ? icons : []),
      origin + "/apple-touch-icon.png", origin + "/favicon.svg"]);
    candidates.delete(source);
    setSources([...candidates]);
  }
  return (
    <img
      key={source}
      className={ready ? "project-favicon is-ready" : "project-favicon"}
      src={source}
      alt="" loading="lazy" decoding="async" fetchPriority="low" referrerPolicy="no-referrer"
      onLoad={({ currentTarget }) => {
        if (currentTarget.naturalWidth < 8 || currentTarget.naturalHeight < 8) void next();
        else {
          loaded.set(host, source);
          setReady(true);
        }
      }}
      onError={next}
    />
  );
}

function Planet({ seed }: { seed: string }) {
  const gradient = useId();
  let hash = 0;
  for (const char of seed) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  const hue = hash % 360;
  const tilt = (hash & 16 ? 1 : -1) * (13 + (hash >>> 5) % 19);
  return (
    <svg viewBox="0 0 40 40" fill="none" className="project-planet">
      <defs>
        <radialGradient id={gradient} cx=".28" cy=".18" r=".86">
          <stop stopColor="white" />
          <stop offset=".25" stopColor={`hsl(${hue} 92% 78%)`} />
          <stop offset=".63" stopColor={`hsl(${hue + 12} 78% 54%)`} />
          <stop offset="1" stopColor={`hsl(${hue + 35} 60% 26%)`} />
        </radialGradient>
      </defs>
      <path fill="#f3fffd" d="M8 4q0 4 3.5 4Q8 8 8 12q0-4-3.5-4Q8 8 8 4M31 28q0 3 3 3-3 0-3 3 0-3-3-3 3 0 3-3" />
      <circle cx="31" cy="8" r="2.2" fill={`hsl(${hue} 86% 83%)`} />
      <circle cx="12" cy="33" r=".9" fill="#b8fff8" />
      <g transform={`rotate(${tilt} 20 20)`}>
        <ellipse cx="20" cy="20" rx="16.6" ry="4.6" stroke="#e1faff" strokeOpacity=".58" />
        <circle cx="20" cy="20" r="10.8" fill={`url(#${gradient})`} />
        <path d="M11 14q8 3 18 0M9.5 18q8 3 21 0M13 28q7 2 14 0" stroke="#fff" strokeOpacity=".2" />
        <path d="M3.4 20a16.6 4.6 0 0 0 33.2 0" stroke="#e1faff" strokeWidth="1.3" />
      </g>
    </svg>
  );
}

export default memo(function ProjectIcon({ href, name }: { href: string; name: string }) {
  const host = websiteHost(href);
  return (
    <span className="project-icon" aria-hidden="true">
      <Planet seed={host || name} />
      {host && <WebsiteIcon key={host} host={host} />}
    </span>
  );
});
