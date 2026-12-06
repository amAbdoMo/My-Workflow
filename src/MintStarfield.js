import { memo, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore } from "react";

const FEATURE_SEEDS = {
  schedule: 311,
  snippets: 448,
  email: 585,
  todos: 722,
  clients: 859,
  settings: 996,
  notifications: 1133,
};

function scatterStars(count, seed, aspect) {
  const stars = [];
  const brightCount = Math.max(1, Math.round(count * 0.08));
  function random() {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  for (let index = 0; index < count; index++) {
    const bright = index < brightCount;
    const gap = bright ? 0.098 : 0.029;
    let x, y;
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
const DRAWER_STARS = Object.fromEntries(["clients", "notifications"].map((scene) => [scene, scatterStars(14, FEATURE_SEEDS[scene] + 283, 0.9)]));

export const MintSky = memo(function MintSky({ layer, scene }) {
  const stars = layer === "rail" ? RAIL_STARS : layer === "workspace" ? WORKSPACE_STARS
    : layer === "drawer" ? DRAWER_STARS[scene] : FEATURE_STARS[scene];
  return (
    <span className={`mint-sky mint-sky-${layer}`} data-sky={scene || layer} aria-hidden="true">
      {stars.map(({ x, y, style, twinkle }) => <span key={`${x}:${y}`} className={`mint-star${twinkle ? " mint-star-twinkle" : ""}`} style={style} />)}
    </span>
  );
});

function subscribeVisibility(onChange) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

function isPageHidden() {
  return document.hidden;
}

export function useStarfieldPaused() {
  return useSyncExternalStore(subscribeVisibility, isPageHidden);
}

export function ReplayMeteors({ onClick }) {
  return (
    <button type="button" className="mint-replay" aria-label="Replay meteors" title="Replay meteors" onClick={onClick}>
      <span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
    </button>
  );
}

export function MintMeteors({ ref }) {
  const [replay, setReplay] = useState(0);
  const tracks = useRef(null);
  useImperativeHandle(ref, () => ({ replay: () => setReplay((count) => count + 1) }), []);

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      for (const { target, contentRect: { width, height } } of entries) {
        if (width && height) target.style.setProperty("--meteor-angle", `${Math.atan2(height, width)}rad`);
      }
    });
    for (const track of tracks.current.children) observer.observe(track);
    return () => observer.disconnect();
  }, [replay]);

  return (
    <span key={replay} ref={tracks} className="mint-meteors" data-replay={replay > 0 || undefined} aria-hidden="true">
      {["lead", "echo"].map((track) => (
        <span key={track} className={`mint-meteor mint-meteor-${track}`}>
          <span className="mint-meteor-x"><span className="mint-meteor-y"><span className="mint-meteor-tail" /></span></span>
        </span>
      ))}
    </span>
  );
}
