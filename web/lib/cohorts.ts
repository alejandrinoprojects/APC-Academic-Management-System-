import type { CohortConfig, CourseRecord, CurriculumEdition } from '@/types';

export function getProgramCohorts(
  cohorts: CohortConfig[],
  editions: CurriculumEdition[],
  programCode: string,
): CohortConfig[] {
  const target = programCode.trim().toLowerCase() || 'bscpe';
  const scoped = cohorts.filter(
    (c) => String(c.programCode || 'BSCpE').toLowerCase() === target,
  );

  // Include active/draft/pending editions for this program that are not already in cohorts
  // (e.g., CPE2027 Unlocked Draft appears at the top of BY ACADEMIC YEAR just like legacy).
  const existingCodes = new Set(scoped.map((c) => String(c.curriculum || '').toUpperCase()));
  const extraDrafts = editions
    .filter((e) => {
      const pCode = String(e.programCode || e.program_code || '').toLowerCase();
      const status = String(e.status || '').toUpperCase();
      const code = String(e.code || '').toUpperCase();
      return (
        pCode === target &&
        !status.includes('ARCHIVED') &&
        !existingCodes.has(code) &&
        (status.includes('DRAFT') || status.includes('PENDING') || status.includes('RETURNED'))
      );
    })
    .sort((a, b) => Number(b.versionYear || 2027) - Number(a.versionYear || 2027))
    .map((e, i) => ({
      id: `draft_${e.code}`,
      programCode,
      cohort: -(i + 1),
      label: `${e.code} Curriculum`,
      curriculum: e.code,
      baseAY: Number(e.versionYear || 2027),
    }));

  if (scoped.length > 0) {
    return [...extraDrafts, ...scoped];
  }

  const progEds = editions.filter(
    (e) =>
      String(e.programCode || e.program_code || '').toLowerCase() === target &&
      !String(e.status || '').toUpperCase().includes('ARCHIVED'),
  );
  if (progEds.length > 0) {
    return progEds.map((e, i) => ({
      id: `synth_${programCode}_${i + 1}`,
      programCode,
      cohort: i + 1,
      label: e.title || `${e.code} Curriculum`,
      curriculum: e.code,
      baseAY: Number(e.versionYear || 2026),
    }));
  }

  return cohorts.filter((c) => String(c.programCode || 'BSCpE') === 'BSCpE');
}

export function generateCurriculumCourses(
  cohorts: CohortConfig[],
  coursesByEdition: Record<string, CourseRecord[]>,
  programCode: string,
): CourseRecord[] {
  const result: CourseRecord[] = [];
  for (const cohort of cohorts) {
    const editionCourses = coursesByEdition[cohort.curriculum] ?? [];
    for (const course of editionCourses) {
      const startAy = cohort.baseAY + (course.year - 1);
      result.push({
        ...course,
        cohort: cohort.cohort,
        curriculum: cohort.curriculum,
        cohortLabel: cohort.label,
        programCode: cohort.programCode || programCode,
        ay: `AY ${startAy}–${startAy + 1}`,
        uid: `${cohort.curriculum}_${course.code}_Y${course.year}T${course.term}`,
      });
    }
  }
  return result;
}
