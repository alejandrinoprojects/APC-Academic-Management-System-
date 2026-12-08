import type { AuthUser } from './auth';
import type { CohortConfig, CourseRecord, CurriculumEdition } from './curriculum';
import type { SchoolRecord } from './school';

export interface AmsBootstrapData {
  roles: Array<Record<string, unknown>>;
  permissions: Array<Record<string, unknown>>;
  rolePermissions: Record<string, string[]>;
  users: AuthUser[];
  systemTypes: Array<Record<string, unknown>>;
  programSystemTypes: Array<Record<string, unknown>>;
  schools: SchoolRecord[];
  archivedSchools: SchoolRecord[];
  pillars: Record<string, unknown>;
  categories: Array<Record<string, unknown>>;
  cohorts: CohortConfig[];
  courses2026: CourseRecord[];
  coursesByEdition: Record<string, CourseRecord[]>;
  pastCourses2021: CourseRecord[];
  pastEditionsData: Record<string, unknown>;
  curriculumEditions: CurriculumEdition[];
  pastEditionsMeta: Record<string, unknown>;
  chedCmoRegistry: Array<Record<string, unknown>>;
  chedImportStaging: Array<Record<string, unknown>>;
  chedBenchmarks: Array<Record<string, unknown>>;
  chedCategoryMinimums: Record<string, unknown>;
  termUnitLoads: Array<Record<string, unknown>>;
  registrarDocsMeta: Array<Record<string, unknown>>;
  flowGas: Array<Record<string, unknown>>;
  flowPeos: Array<Record<string, unknown>>;
  flowSos: Array<Record<string, unknown>>;
  mvvStatements: Array<Record<string, unknown>>;
  soPeoMappings: Array<Record<string, unknown>>;
  peoGaMappings: Array<Record<string, unknown>>;
  versions: {
    so: Array<Record<string, unknown>>;
    peo: Array<Record<string, unknown>>;
    ga: Array<Record<string, unknown>>;
    mvv: Array<Record<string, unknown>>;
  };
  curriculumMaps: Array<Record<string, unknown>>;
  faculty: Array<Record<string, unknown>>;
  curriculumDelegations: Array<Record<string, unknown>>;
  approvalRequests: Array<Record<string, unknown>>;
  auditLogs: Array<Record<string, unknown>>;
  settings: Record<string, unknown>;
}

export interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export const EMPTY_BOOTSTRAP_DATA: AmsBootstrapData = {
  roles: [],
  permissions: [],
  rolePermissions: {},
  users: [],
  systemTypes: [],
  programSystemTypes: [],
  schools: [],
  archivedSchools: [],
  pillars: {},
  categories: [],
  cohorts: [],
  courses2026: [],
  coursesByEdition: {},
  pastCourses2021: [],
  pastEditionsData: {},
  curriculumEditions: [],
  pastEditionsMeta: {},
  chedCmoRegistry: [],
  chedImportStaging: [],
  chedBenchmarks: [],
  chedCategoryMinimums: {},
  termUnitLoads: [],
  registrarDocsMeta: [],
  flowGas: [],
  flowPeos: [],
  flowSos: [],
  mvvStatements: [],
  soPeoMappings: [],
  peoGaMappings: [],
  versions: { so: [], peo: [], ga: [], mvv: [] },
  curriculumMaps: [],
  faculty: [],
  curriculumDelegations: [],
  approvalRequests: [],
  auditLogs: [],
  settings: {},
};
