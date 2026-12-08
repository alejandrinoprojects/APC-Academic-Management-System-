export interface CohortConfig {
  id: string;
  programCode: string;
  cohort: number;
  label: string;
  curriculum: string;
  baseAY: number;
}

export interface CourseRecord {
  id?: number | string;
  uid?: string;
  code: string;
  title: string;
  description?: string;
  desc?: string;
  year: number;
  term: number;
  row?: number;
  col?: number;
  lec?: number;
  lab?: number;
  units: number;
  category?: string;
  group?: string;
  categoryId?: string;
  chedBenchmarkId?: string;
  prereq?: string;
  prereqs?: string[];
  coreq?: string;
  coreqs?: string[];
  softPrereqs?: string[];
  soMap?: Record<string, string>;
  sos?: string[];
  cohort?: number;
  curriculum?: string;
  cohortLabel?: string;
  programCode?: string;
  ay?: string;
}

export interface CurriculumEdition {
  id?: string;
  code: string;
  title?: string;
  programCode?: string;
  program_code?: string;
  versionYear?: number;
  status?: string;
}

export function getCoursePrereqs(course: Partial<CourseRecord>): string[] {
  if (Array.isArray(course.prereqs) && course.prereqs.length > 0) {
    return course.prereqs
      .map((s) => String(s).trim().toUpperCase())
      .filter((s) => s && s !== 'NONE' && s !== 'N/A' && s !== '-');
  }
  return String(course.prereq ?? '')
    .split(/[,;/]+/)
    .map((s) => s.trim().toUpperCase())
    .filter((s) => s && s !== 'NONE' && s !== 'N/A' && s !== '-');
}

export function getCourseCoreqs(course: Partial<CourseRecord>): string[] {
  if (Array.isArray(course.coreqs) && course.coreqs.length > 0) {
    return course.coreqs
      .map((s) => String(s).trim().toUpperCase())
      .filter((s) => s && s !== 'NONE' && s !== 'N/A' && s !== '-');
  }
  return String(course.coreq ?? '')
    .split(/[,;/]+/)
    .map((s) => s.trim().toUpperCase())
    .filter((s) => s && s !== 'NONE' && s !== 'N/A' && s !== '-');
}

export function formatCoursePrereqs(course: Partial<CourseRecord>): string {
  const list = getCoursePrereqs(course);
  return list.length > 0 ? list.join(', ') : 'None';
}
