import { memo, useEffect, useRef, useSyncExternalStore } from "react";

const FEATURE_SEEDS = {
  schedule: 311,
  payments: 1270,
  products: 1624,
  snippets: 448,
  email: 585,
  todos: 722,
  clients: 859,
  settings: 996,
  notifications: 1133,
};

function scatterStars(count: number, seed: number, aspect: number) {
  const stars: { x: number; y: number; bright: boolean; twinkle: boolean; style: React.CSSProperties }[] = [];
  const brightCount = Math.max(1, Math.round(count * 0.08));
  function random() {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  for (let index = 0; index < count; index++) {
    const bright = index < brightCount;
    const gap = bright ? 0.098 : 0.029;
    let x = 0, y = 0;
    for (let attempt = 0; attempt < 28; attempt++) {
      const candidateX = 0.04 + random() * 0.92;
      const candidateY = 0.035 + random() * 0.9;
      x = candidateX;
      y = candidateY;
      if (stars.every((star) => Math.hypot((candidateX - star.x) * aspect, candidateY - star.y) >= gap + (star.bright ? 0.014 : 0))) break;
    }
    const size = bright ? 2.3 + random() : 1.1 + random() ** 2 * 1.2;
    const opacity = bright ? 0.78 + random() * 0.2 : 0.24 + size * 0.12 + random() * 0.18;
    const stretch = 0.8 + random() * 0.5;
    const tilt = -14 + random() * 28;
    const tint = random();
    const duration = 4.8 + random() * 5.2;
    const twinkle = bright || random() < 0.18;
    stars.push({ x, y, bright, twinkle, style: {
      "--star-x": `${x * 100}%`, "--star-y": `${y * 100}%`, "--star-size": `${size}px`,
      "--star-stretch": stretch, "--star-tilt": `${tilt}deg`, "--star-rest": opacity,
      "--star-hue": tint < .15 ? "var(--star-gold)" : tint < .55 ? "var(--star-ice)" : "var(--star-mint)",
      "--star-duration": `${duration}s`, "--star-delay": `${-random() * duration}s`,
    } });
  }
  return stars;
}

const RAIL_STARS = scatterStars(25, 96, 0.29);
const WORKSPACE_STARS = scatterStars(60, 460, 1.6);
const PREVIEW_STARS = scatterStars(82, 842, 1.2);
const FEATURE_STARS = Object.fromEntries(Object.entries(FEATURE_SEEDS).map(([scene, seed]) => [scene, scatterStars(9, seed, 1.6)]));
const DRAWER_STARS = Object.fromEntries(["clients", "notifications", "payments", "products"].map((scene) => [scene, scatterStars(14, FEATURE_SEEDS[scene as keyof typeof FEATURE_SEEDS] + 283, 0.9)]));

function Sky({ layer, scene = "" }: { layer: "rail" | "workspace" | "feature" | "drawer" | "preview"; scene?: string }) {
  const stars = layer === "rail" ? RAIL_STARS : layer === "workspace" ? WORKSPACE_STARS
    : layer === "preview" ? PREVIEW_STARS
    : layer === "drawer" ? DRAWER_STARS[scene] : FEATURE_STARS[scene];
  return (
    <span className={`mint-sky mint-sky-${layer}`} data-sky={scene || layer} aria-hidden="true">
      {stars.map(({ x, y, style, bright, twinkle }) => (
        <span key={`${x}:${y}`} className={`mint-star${bright ? " mint-star-bright" : ""}${twinkle ? " mint-star-twinkle" : ""}`} style={style} />
      ))}
    </span>
  );
}

export const MintSky = memo(Sky);

function subscribeVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

function isPageHidden() {
  return document.hidden;
}

export function useStarfieldPaused() {
  return useSyncExternalStore(subscribeVisibility, isPageHidden);
}

export function Orbit() {
  return (
    <span className="orbit-art" aria-hidden="true">
      <img className="orbit-planet" src="./mint-giant.webp" alt="" />
      <img className="orbit-moon" src="./rocky-moon.webp" alt="" />
    </span>
  );
}

export function RingedPlanet() {
  return (
    <span className="ringed-planet" aria-hidden="true">
      <span className="planet-surface" />
      <img src="./rocky-moon.webp" alt="" />
    </span>
  );
}

export function MintMeteor() {
  const track = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      for (const { target, contentRect: { width, height } } of entries) {
        if (width && height && target instanceof HTMLElement) target.style.setProperty("--meteor-angle", `${Math.atan2(height, width)}rad`);
      }
    });
    if (track.current) observer.observe(track.current);
    return () => observer.disconnect();
  }, []);

  return (
    <span className="mint-meteor-layer" aria-hidden="true">
      <span ref={track} className="mint-meteor">
        <span className="mint-meteor-flight">
          <svg className="mint-meteor-art" viewBox="0 0 288 80" fill="none" focusable="false">
            <defs>
              <linearGradient id="meteor-wake">
                <stop stopColor="var(--iris)" stopOpacity="0" />
                <stop offset=".42" stopColor="var(--iris)" stopOpacity=".54" />
                <stop offset=".8" stopColor="var(--meteor-mint)" />
                <stop offset="1" stopColor="var(--meteor-tip)" />
              </linearGradient>
              <radialGradient id="meteor-glow">
                <stop stopColor="var(--meteor-tip)" />
                <stop offset=".37" stopColor="var(--meteor-mint)" stopOpacity=".54" />
                <stop offset="1" stopColor="var(--meteor-mint)" stopOpacity="0" />
              </radialGradient>
            </defs>
            <g fill="url(#meteor-wake)">
              <path d="M0 33C104 20 170 50 252 28V52C174 32 110 55 0 33Z" opacity=".35" />
              <path d="M2 39C100 29 180 48 250 35L250 45C189 37 106 48 2 39Z" />
              <path d="M58 18Q154 31 236 31Q156 34 58 18Z" />
              <path d="M30 63Q150 44 232 49Q132 49 30 63Z" />
            </g>
            <path d="M134 39L247 40L214 42Z" fill="var(--meteor-tip)" />
            <g className="mint-meteor-dust" fill="var(--meteor-tip)">
              <circle cx="200" cy="19" r="1.7" />
              <circle cx="153" cy="56" r="1.3" />
              <circle cx="94" cy="25" r=".9" />
              <circle cx="177" cy="27" r="1.5" />
              <circle cx="216" cy="58" r="2" />
              <circle cx="122" cy="51" r="1.4" />
            </g>
            <g transform="translate(252 40)">
              <circle r="36" fill="url(#meteor-glow)" />
              <ellipse rx="15" ry="8" fill="url(#meteor-glow)" />
              <circle r="4.8" fill="var(--meteor-tip)" />
            </g>
          </svg>
        </span>
      </span>
    </span>
  );
}
