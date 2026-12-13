import type { Id } from "../platform/shared/contracts";
import "./ProjectIcon.css";

const columns = 4;
const count = columns * columns;

// Assign in saved order, before sorting or filtering. Use every tile before repeating.
export function projectPlanets(projects: { id: Id }[]) {
  const used = new Set<number>();
  return projects.map(({ id }) => {
    if (used.size === count) used.clear();
    let tile = 0;
    for (const char of String(id)) tile = (tile * 31 + char.charCodeAt(0)) % count;
    while (used.has(tile)) tile = (tile + 1) % count;
    used.add(tile);
    return tile;
  });
}

export default function ProjectIcon({ planet }: { planet: number }) {
  const x = (planet % columns) * 100 / (columns - 1);
  const y = Math.floor(planet / columns) * 100 / (columns - 1);
  return <span className="project-icon" aria-hidden="true" style={{ backgroundPosition: x + "% " + y + "%" }} />;
}
