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
    const size = bright ? 8.3 + random() * 3.4 : 2.65 + random() ** 2 * 4.55;
    const opacity = bright ? 0.7 + random() * 0.22 : 0.21 + size * 0.04 + random() * 0.14;
    const stretch = 0.88 + random() * 0.59;
    const tilt = -19 + random() * 38;
    const tint = random() ** 1.6 * 66;
    const duration = 3.1 + random() * 4.2;
    const twinkle = bright || random() < 0.18;
    stars.push({ x, y, bright, twinkle, style: {
      "--star-x": `${x * 100}%`, "--star-y": `${y * 100}%`, "--star-size": `${size}px`,
      "--star-stretch": stretch, "--star-tilt": `${tilt}deg`, "--star-rest": opacity,
      "--star-tint": `${tint}%`, "--star-duration": `${duration}s`, "--star-delay": `${-random() * duration}s`,
    } });
  }
  return stars;
}

const RAIL_STARS = scatterStars(25, 96, 0.29);
const WORKSPACE_STARS = scatterStars(60, 460, 1.6);
const FEATURE_STARS = Object.fromEntries(Object.entries(FEATURE_SEEDS).map(([scene, seed]) => [scene, scatterStars(9, seed, 1.6)]));
const DRAWER_STARS = Object.fromEntries(["clients", "notifications", "payments", "products"].map((scene) => [scene, scatterStars(14, FEATURE_SEEDS[scene as keyof typeof FEATURE_SEEDS] + 283, 0.9)]));

function Sky({ layer, scene = "" }: { layer: "rail" | "workspace" | "feature" | "drawer"; scene?: string }) {
  const stars = layer === "rail" ? RAIL_STARS : layer === "workspace" ? WORKSPACE_STARS
    : layer === "drawer" ? DRAWER_STARS[scene] : FEATURE_STARS[scene];
  return (
    <span className={`mint-sky mint-sky-${layer}`} data-sky={scene || layer} aria-hidden="true">
      {stars.map(({ x, y, style, twinkle }) => <span key={`${x}:${y}`} className={`mint-star${twinkle ? " mint-star-twinkle" : ""}`} style={style} />)}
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
      <span className="orbit-ring" />
      <span className="orbit-planet" />
      <span className="orbit-ring orbit-front" />
      <span className="orbit-moon" />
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
              <path id="meteor-spark" d="M0-10Q1-1 9 0Q1 1 0 10Q-1 1-9 0Q-1-1 0-10" />
            </defs>
            <g fill="url(#meteor-wake)">
              <path d="M0 33C104 20 170 50 252 28V52C174 32 110 55 0 33Z" opacity=".35" />
              <path d="M2 39C100 29 180 48 250 35L250 45C189 37 106 48 2 39Z" />
              <path d="M58 18Q154 31 236 31Q156 34 58 18Z" />
              <path d="M30 63Q150 44 232 49Q132 49 30 63Z" />
            </g>
            <path d="M134 39L247 40L214 42Z" fill="var(--meteor-tip)" />
            <g className="mint-meteor-dust" fill="var(--meteor-tip)">
              <use href="#meteor-spark" transform="translate(200 19) scale(.82)" />
              <use href="#meteor-spark" transform="translate(153 56) scale(.59)" />
              <use href="#meteor-spark" transform="translate(94 25) scale(.38)" />
              <circle cx="177" cy="27" r="1.5" />
              <circle cx="216" cy="58" r="2" />
              <circle cx="122" cy="51" r="1.4" />
            </g>
            <g transform="translate(252 40)">
              <circle r="36" fill="url(#meteor-glow)" />
              <path fill="var(--meteor-mint)" d="M0-21L6-6 19 0 6 6 0 21-6 6-19 0-6-6Z" />
              <path fill="var(--iris)" d="M0 0L19 0 6 6 0 21ZM0 0L-19 0-6-6 0-21Z" />
              <use href="#meteor-spark" transform="scale(1.82)" fill="var(--meteor-tip)" />
            </g>
          </svg>
        </span>
      </span>
    </span>
  );
}
