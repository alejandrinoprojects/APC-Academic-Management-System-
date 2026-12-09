import type { CourseRecord } from '@/types/curriculum';

export const CHED_CAT_LABELS: Record<string, string> = {
  'cat-gened': 'General Education',
  'cat-eng': 'Basic Engineering',
  'cat-allied': 'Allied',
  'cat-core': 'Professional Core',
  'cat-elec': 'Technical Electives',
  'cat-inst': 'Institutional',
};

export const CHED_CAT_ORDER = [
  'cat-gened',
  'cat-eng',
  'cat-allied',
  'cat-core',
  'cat-elec',
  'cat-inst',
] as const;

export interface ChedCmoRecord {
  id: string;
  programCode: string;
  cmoReference: string;
  title?: string;
  effectiveYear?: number | string;
  status?: string;
  totalMinUnits?: number;
  sourceUrl?: string;
}

export interface ChedBenchmarkRecord {
  id: string;
  cmoRegistryId?: string;
  programCode: string;
  categoryId?: string;
  sectionGroup?: string;
  courseClassification?: string;
  courseTitle: string;
  minLecHours?: number;
  minLabHours?: number;
  minCreditUnits: number;
}

export interface ChedStagingRecord {
  id: string;
  programCode?: string;
  cmoReference?: string;
  sourceType?: string;
  filename?: string;
  itemCount?: number;
  status?: string;
  createdAt?: string;
}

export interface ParsedCmoItem {
  courseTitle: string;
  courseClassification: string;
  sectionGroup?: string;
  categoryId: string;
  minLecHours?: number;
  minLabHours?: number;
  minCreditUnits: number;
}

export function resolveCourseCatId(course: Partial<CourseRecord> & { categoryId?: string; group?: string }): string {
  if (course.categoryId && CHED_CAT_LABELS[course.categoryId]) return course.categoryId;
  const g = String(course.category ?? course.group ?? '').toLowerCase();
  if (g.includes('general') || g.includes('gen ed')) return 'cat-gened';
  if (g.includes('basic')) return 'cat-eng';
  if (g.includes('allied')) return 'cat-allied';
  if (g.includes('elective')) return 'cat-elec';
  if (g.includes('inst') || g.includes('pe') || g.includes('nstp')) return 'cat-inst';
  return 'cat-core';
}

export function computeProgramCompliance(
  programCode: string,
  courses: CourseRecord[],
  registry: ChedCmoRecord[],
  allBenchmarks: ChedBenchmarkRecord[],
) {
  const progLower = programCode.toLowerCase();
  const activeCmo =
    registry.find((r) => r.programCode?.toLowerCase() === progLower && r.status === 'Active') ??
    registry.find((r) => r.programCode?.toLowerCase() === progLower) ??
    null;

  const benchmarks = allBenchmarks.filter(
    (b) =>
      b.programCode?.toLowerCase() === progLower &&
      (!activeCmo || !b.cmoRegistryId || b.cmoRegistryId === activeCmo.id),
  );

  const requiredByCat: Record<string, number> = {};
  benchmarks.forEach((b) => {
    const cid = b.categoryId || 'cat-core';
    requiredByCat[cid] = (requiredByCat[cid] || 0) + (Number(b.minCreditUnits) || 0);
  });

  const totalMinUnits =
    benchmarks.reduce((sum, b) => sum + (Number(b.minCreditUnits) || 0), 0) ||
    Number(activeCmo?.totalMinUnits || 0);

  const actualByCat: Record<string, number> = {};
  let totalActualUnits = 0;
  const courseTitlesLower: string[] = [];

  courses.forEach((c) => {
    const u = Number(c.units) || 0;
    totalActualUnits += u;
    const cid = resolveCourseCatId(c);
    actualByCat[cid] = (actualByCat[cid] || 0) + u;
    if (c.title) courseTitlesLower.push(c.title.toLowerCase());
  });

  const benchmarkStatus = benchmarks.map((b) => {
    const needle = b.courseTitle.toLowerCase().trim();
    const matched =
      needle.length > 2 &&
      courseTitlesLower.some((t) => t.includes(needle) || needle.includes(t));
    return { ...b, matched };
  });

  const categories = CHED_CAT_ORDER.filter(
    (cid) => (requiredByCat[cid] || 0) > 0 || (actualByCat[cid] || 0) > 0,
  ).map((cid) => {
    const minUnits = requiredByCat[cid] || 0;
    const actualUnits = actualByCat[cid] || 0;
    const pct = minUnits > 0 ? Math.min(100, Math.round((actualUnits / minUnits) * 100)) : 100;
    return {
      categoryId: cid,
      label: CHED_CAT_LABELS[cid],
      minUnits,
      actualUnits,
      delta: actualUnits - minUnits,
      pct,
      compliant: actualUnits >= minUnits,
    };
  });

  return {
    activeCmo,
    benchmarks: benchmarkStatus,
    categories,
    totalMinUnits,
    totalActualUnits,
    totalDelta: totalActualUnits - totalMinUnits,
    matchedCount: benchmarkStatus.filter((b) => b.matched).length,
  };
}

/**
 * Pure TypeScript CMO text/CSV line parser ported from js/ched_local_parser.js.
 */
export function parseCmoRawText(rawText: string): ParsedCmoItem[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 2);

  let currentCat = 'cat-core';
  let currentClass = 'Professional Core';
  const items: ParsedCmoItem[] = [];

  for (const line of lines) {
    const lower = line.toLowerCase();

    // Detect section headers
    if (lower.includes('general education') || lower.includes('gen ed')) {
      currentCat = 'cat-gened';
      currentClass = 'General Education';
      if (!/\d+(\.\d+)?\s*(units?|u)?$/.test(lower)) continue;
    } else if (lower.includes('basic engineering') || lower.includes('mathematics') || lower.includes('natural sciences')) {
      currentCat = 'cat-eng';
      currentClass = 'Basic Engineering';
      if (!/\d+(\.\d+)?\s*(units?|u)?$/.test(lower)) continue;
    } else if (lower.includes('allied')) {
      currentCat = 'cat-allied';
      currentClass = 'Allied Courses';
      if (!/\d+(\.\d+)?\s*(units?|u)?$/.test(lower)) continue;
    } else if (lower.includes('elective')) {
      currentCat = 'cat-elec';
      currentClass = 'Technical Electives';
      if (!/\d+(\.\d+)?\s*(units?|u)?$/.test(lower)) continue;
    } else if (lower.includes('nstp') || lower.includes('pathfit') || lower.includes('physical education')) {
      currentCat = 'cat-inst';
      currentClass = 'Institutional / Mandated';
    }

    // Delimited format: Title | Classification | Units  or CSV
    const delimited = line.split(/\t|\||,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((s) => s.replace(/^"|"$/g, '').trim());
    if (delimited.length >= 2) {
      const lastNum = parseFloat(delimited[delimited.length - 1]);
      if (!Number.isNaN(lastNum) && lastNum > 0 && lastNum <= 60) {
        const title = delimited[0];
        const classification = delimited.length >= 3 ? delimited[1] : currentClass;
        if (title && !/^course\s*title$/i.test(title)) {
          items.push({
            courseTitle: title,
            courseClassification: classification,
            categoryId: resolveCourseCatId({ category: classification }) || currentCat,
            minCreditUnits: lastNum,
          });
          continue;
        }
      }
    }

    // Freeform line ending with a unit number (e.g. "Differential Equations  3" or "Calculus 1 - 3 units")
    const m = line.match(/^(.+?)[\s\-–:]+(\d+(?:\.\d+)?)\s*(?:units?|u)?$/i);
    if (m) {
      const units = parseFloat(m[2]);
      const title = m[1].trim();
      if (title.length >= 3 && !Number.isNaN(units) && units > 0 && units <= 60 && !/^total\b/i.test(title)) {
        items.push({
          courseTitle: title,
          courseClassification: currentClass,
          categoryId: currentCat,
          minCreditUnits: units,
        });
      }
    }
  }

  return items;
}
