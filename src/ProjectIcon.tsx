import { memo, useState } from "react";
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
  let hash = 0;
  for (const char of seed) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  const ringed = hash % 2 === 0;
  return (
    <svg viewBox="0 0 40 40" className="project-planet" style={{ filter: `hue-rotate(${hash % 360}deg)` }}>
      <circle cx="6" cy="7" r=".8" fill="#e1faff" />
      <circle cx="34" cy="31" r=".55" fill="#b8fff8" />
      {ringed ? <image href="./mint-giant.webp" y="7.5" width="40" height="25" />
        : <image href="./ocean-world.webp" x="4" y="4" width="32" height="32" />}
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
