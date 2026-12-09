import { getCoursePrereqs, type CourseRecord } from '@/types/curriculum';

export interface LayoutNode {
  course: CourseRecord;
  code: string;
  colIndex: number;
  rowIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  prereqs: string[];
  coreqs: string[];
  softPrereqs: string[];
  accent: string;
  categoryLabel: string;
}

export interface LayoutEdge {
  id: string;
  from: string;
  to: string;
  kind: 'prereq' | 'coreq' | 'soft';
  path: string;
}

export interface YearBand {
  year: number;
  title: string;
  ay: string;
  x: number;
  width: number;
  units: number;
}

export interface SwimlaneHeader {
  colIndex: number;
  year: number;
  term: number;
  label: string;
  x: number;
  width: number;
  units: number;
}

export const CARD_W = 216;
export const CARD_H = 92;
export const COL_GAP = 54;
export const ROW_GAP = 22;
export const YEAR_BAND_H = 44;
export const TOP_BUS_OFFSET = 26;
export const PADDING = 24;

const YEAR_TITLES: Record<number, string> = {
  1: 'General Engineering & Foundation',
  2: 'Intermediate Hardware & Software Core',
  3: 'Advanced Systems & Professional Core',
  4: 'Specialization, Capstone & Immersion',
};

export function categoryAccentColor(category?: string): string {
  const c = String(category ?? '').toLowerCase();
  if (c.includes('general') || c.includes('gen ed')) return '#0284C7'; // sky
  if (c.includes('basic')) return '#D97706'; // amber
  if (c.includes('allied')) return '#7C3AED'; // purple
  if (c.includes('elective')) return '#E11D48'; // rose
  if (c.includes('inst') || c.includes('pe') || c.includes('nstp')) return '#059669'; // emerald
  return '#4F46E5'; // indigo (Professional Core)
}

export function parseCodeList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((s) => String(s).trim().toUpperCase()).filter(Boolean);
  }
  return String(raw ?? '')
    .split(/[,;/]+/)
    .map((s) => s.trim().toUpperCase())
    .filter((s) => s && s !== 'NONE' && s !== 'N/A' && s !== '-');
}

function buildOrthogonalPath(
  source: LayoutNode,
  target: LayoutNode,
  laneOffset: number,
  busY: number,
): string {
  const x1 = source.x + source.width;
  const y1 = source.y + source.height / 2;
  const x2 = target.x;
  const y2 = target.y + target.height / 2;
  const r = 6;

  // Adjacent column straight or 1-bend orthogonal path
  if (target.colIndex === source.colIndex + 1) {
    if (Math.abs(y1 - y2) < 2) {
      return `M ${x1} ${y1} L ${x2} ${y2}`;
    }
    const midX = x1 + COL_GAP * 0.45 + laneOffset;
    const dirY = y2 > y1 ? 1 : -1;
    return [
      `M ${x1} ${y1}`,
      `L ${midX - r} ${y1}`,
      `Q ${midX} ${y1} ${midX} ${y1 + dirY * r}`,
      `L ${midX} ${y2 - dirY * r}`,
      `Q ${midX} ${y2} ${midX + r} ${y2}`,
      `L ${x2} ${y2}`,
    ].join(' ');
  }

  // Same column (e.g. co-requisite): route cleanly along right gutter
  if (target.colIndex === source.colIndex) {
    const gutterX = x1 + 18 + laneOffset;
    return `M ${x1} ${y1} L ${gutterX} ${y1} L ${gutterX} ${y2} L ${source.x + source.width} ${y2}`;
  }

  // Multi-column jump: route cleanly into top horizontal bus channel so lines never cut across cards!
  const exitX = x1 + 16 + laneOffset;
  const entryX = x2 - 16 - laneOffset;
  const dirUp = busY < y1 ? -1 : 1;
  const dirDown = y2 > busY ? 1 : -1;

  return [
    `M ${x1} ${y1}`,
    `L ${exitX - r} ${y1}`,
    `Q ${exitX} ${y1} ${exitX} ${y1 + dirUp * r}`,
    `L ${exitX} ${busY - dirUp * r}`,
    `Q ${exitX} ${busY} ${exitX + r} ${busY}`,
    `L ${entryX - r} ${busY}`,
    `Q ${entryX} ${busY} ${entryX} ${busY + dirDown * r}`,
    `L ${entryX} ${y2 - dirDown * r}`,
    `Q ${entryX} ${y2} ${entryX + r} ${y2}`,
    `L ${x2} ${y2}`,
  ].join(' ');
}

export function computeFlowchartLayout(courses: CourseRecord[], baseAY = 2026) {
  const buckets = new Map<number, CourseRecord[]>();
  for (let i = 0; i < 12; i++) buckets.set(i, []);

  for (const c of courses) {
    const y = Math.min(4, Math.max(1, Number(c.year) || 1));
    const t = Math.min(3, Math.max(1, Number(c.term) || 1));
    const colIdx = (y - 1) * 3 + (t - 1);
    buckets.get(colIdx)?.push(c);
  }

  const nodes: LayoutNode[] = [];
  const nodeByCode = new Map<string, LayoutNode>();
  const headers: SwimlaneHeader[] = [];
  const yearBands: YearBand[] = [];
  let maxRows = 1;

  const cardsTopY = PADDING + YEAR_BAND_H + TOP_BUS_OFFSET;

  for (let colIdx = 0; colIdx < 12; colIdx++) {
    const list = (buckets.get(colIdx) ?? []).sort(
      (a, b) => (Number(a.row ?? 99) - Number(b.row ?? 99)) || a.code.localeCompare(b.code),
    );
    maxRows = Math.max(maxRows, list.length);
    const x = PADDING + colIdx * (CARD_W + COL_GAP);
    const year = Math.floor(colIdx / 3) + 1;
    const term = (colIdx % 3) + 1;
    const units = list.reduce((s, c) => s + (Number(c.units) || 0), 0);

    headers.push({
      colIndex: colIdx,
      year,
      term,
      label: `Year ${year} • Term ${term}`,
      x,
      width: CARD_W,
      units,
    });

    list.forEach((course, rowIndex) => {
      const y = cardsTopY + rowIndex * (CARD_H + ROW_GAP);
      const code = course.code.toUpperCase();
      const rawObj = course as unknown as Record<string, unknown>;
      const node: LayoutNode = {
        course,
        code,
        colIndex: colIdx,
        rowIndex,
        x,
        y,
        width: CARD_W,
        height: CARD_H,
        prereqs: getCoursePrereqs(course),
        coreqs: parseCodeList(rawObj.coreqs ?? course.coreq),
        softPrereqs: parseCodeList(rawObj.softPrereqs),
        accent: categoryAccentColor(course.category),
        categoryLabel: course.category || 'Professional Core',
      };
      nodes.push(node);
      nodeByCode.set(code, node);
    });
  }

  // Year header bands spanning 3 trimesters each
  for (let year = 1; year <= 4; year++) {
    const startCol = (year - 1) * 3;
    const x = PADDING + startCol * (CARD_W + COL_GAP);
    const width = 3 * CARD_W + 2 * COL_GAP;
    const units = headers
      .filter((h) => h.year === year)
      .reduce((sum, h) => sum + h.units, 0);
    const ayStart = baseAY + (year - 1);
    yearBands.push({
      year,
      title: YEAR_TITLES[year] || `Year ${year}`,
      ay: `AY ${ayStart}–${ayStart + 1}`,
      x,
      width,
      units,
    });
  }

  const edges: LayoutEdge[] = [];
  let busIdx = 0;

  for (const target of nodes) {
    target.prereqs.forEach((prereqCode, idx) => {
      const source = nodeByCode.get(prereqCode);
      if (!source || source.code === target.code) return;
      const laneOffset = ((idx % 3) - 1) * 5;
      const busY = PADDING + YEAR_BAND_H + 8 + (busIdx % 4) * 4;
      if (Math.abs(target.colIndex - source.colIndex) > 1) busIdx++;
      edges.push({
        id: `pre:${source.code}->${target.code}`,
        from: source.code,
        to: target.code,
        kind: 'prereq',
        path: buildOrthogonalPath(source, target, laneOffset, busY),
      });
    });

    target.coreqs.forEach((coreqCode) => {
      const source = nodeByCode.get(coreqCode);
      if (!source || source.code === target.code) return;
      const busY = PADDING + YEAR_BAND_H + 14;
      edges.push({
        id: `co:${source.code}->${target.code}`,
        from: source.code,
        to: target.code,
        kind: 'coreq',
        path: buildOrthogonalPath(source, target, 6, busY),
      });
    });

    target.softPrereqs.forEach((softCode) => {
      const source = nodeByCode.get(softCode);
      if (!source || source.code === target.code) return;
      const busY = PADDING + YEAR_BAND_H + 18;
      edges.push({
        id: `soft:${source.code}->${target.code}`,
        from: source.code,
        to: target.code,
        kind: 'soft',
        path: buildOrthogonalPath(source, target, -6, busY),
      });
    });
  }

  const canvasWidth = PADDING * 2 + 12 * CARD_W + 11 * COL_GAP;
  const canvasHeight = cardsTopY + maxRows * (CARD_H + ROW_GAP) + PADDING;

  return { nodes, nodeByCode, edges, headers, yearBands, canvasWidth, canvasHeight };
}

export function getRelatedChain(
  focusCode: string | null,
  edges: LayoutEdge[],
): { ancestors: Set<string>; descendants: Set<string>; activeEdges: Set<string>; upEdges: Set<string>; downEdges: Set<string> } {
  const ancestors = new Set<string>();
  const descendants = new Set<string>();
  const activeEdges = new Set<string>();
  const upEdges = new Set<string>();
  const downEdges = new Set<string>();
  if (!focusCode) return { ancestors, descendants, activeEdges, upEdges, downEdges };

  const target = focusCode.toUpperCase();

  const upQueue = [target];
  while (upQueue.length) {
    const cur = upQueue.shift()!;
    for (const e of edges) {
      if (e.to === cur && !ancestors.has(e.from)) {
        ancestors.add(e.from);
        activeEdges.add(e.id);
        upEdges.add(e.id);
        upQueue.push(e.from);
      }
    }
  }

  const downQueue = [target];
  while (downQueue.length) {
    const cur = downQueue.shift()!;
    for (const e of edges) {
      if (e.from === cur && !descendants.has(e.to)) {
        descendants.add(e.to);
        activeEdges.add(e.id);
        downEdges.add(e.id);
        downQueue.push(e.to);
      }
    }
  }

  return { ancestors, descendants, activeEdges, upEdges, downEdges };
}
