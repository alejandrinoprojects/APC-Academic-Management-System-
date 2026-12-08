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
  accent: string;
}

export interface LayoutEdge {
  id: string;
  from: string;
  to: string;
  path: string;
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

export const CARD_W = 204;
export const CARD_H = 88;
export const COL_GAP = 54;
export const ROW_GAP = 18;
export const HEADER_H = 56;
export const PADDING = 24;

export function categoryAccentColor(category?: string): string {
  const c = String(category ?? '').toLowerCase();
  if (c.includes('general') || c.includes('gen ed')) return '#0EA5E9';
  if (c.includes('basic')) return '#F97316';
  if (c.includes('allied')) return '#14B8A6';
  if (c.includes('elective')) return '#8B5CF6';
  if (c.includes('inst') || c.includes('pe') || c.includes('nstp')) return '#64748B';
  return '#002855';
}

export function parsePrereqCodes(raw?: string): string[] {
  return String(raw ?? '')
    .split(/[,;/]+/)
    .map((s) => s.trim().toUpperCase())
    .filter((s) => s && s !== 'NONE' && s !== 'N/A' && s !== '-');
}

export function computeFlowchartLayout(courses: CourseRecord[]) {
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
  let maxRows = 1;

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
      const y = PADDING + HEADER_H + rowIndex * (CARD_H + ROW_GAP);
      const code = course.code.toUpperCase();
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
        accent: categoryAccentColor(course.category),
      };
      nodes.push(node);
      nodeByCode.set(code, node);
    });
  }

  const edges: LayoutEdge[] = [];
  for (const target of nodes) {
    for (const prereqCode of target.prereqs) {
      const source = nodeByCode.get(prereqCode);
      if (!source || source.code === target.code) continue;

      const x1 = source.x + source.width;
      const y1 = source.y + source.height / 2;
      const x2 = target.x;
      const y2 = target.y + target.height / 2;
      const dx = Math.max(36, Math.abs(x2 - x1) * 0.45);
      const path = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
      edges.push({
        id: `${source.code}->${target.code}`,
        from: source.code,
        to: target.code,
        path,
      });
    }
  }

  const canvasWidth = PADDING * 2 + 12 * CARD_W + 11 * COL_GAP;
  const canvasHeight = PADDING * 2 + HEADER_H + maxRows * (CARD_H + ROW_GAP);

  return { nodes, nodeByCode, edges, headers, canvasWidth, canvasHeight };
}

export function getRelatedChain(
  focusCode: string | null,
  edges: LayoutEdge[],
): { ancestors: Set<string>; descendants: Set<string>; activeEdges: Set<string> } {
  const ancestors = new Set<string>();
  const descendants = new Set<string>();
  const activeEdges = new Set<string>();
  if (!focusCode) return { ancestors, descendants, activeEdges };

  const target = focusCode.toUpperCase();

  // BFS upstream
  const upQueue = [target];
  while (upQueue.length) {
    const cur = upQueue.shift()!;
    for (const e of edges) {
      if (e.to === cur && !ancestors.has(e.from)) {
        ancestors.add(e.from);
        activeEdges.add(e.id);
        upQueue.push(e.from);
      }
    }
  }

  // BFS downstream
  const downQueue = [target];
  while (downQueue.length) {
    const cur = downQueue.shift()!;
    for (const e of edges) {
      if (e.from === cur && !descendants.has(e.to)) {
        descendants.add(e.to);
        activeEdges.add(e.id);
        downQueue.push(e.to);
      }
    }
  }

  return { ancestors, descendants, activeEdges };
}
