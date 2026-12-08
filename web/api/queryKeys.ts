export const queryKeys = {
  bootstrap: ['ams', 'bootstrap'] as const,
  health: ['ams', 'health'] as const,
  schools: ['ams', 'schools'] as const,
  courses: (programCode?: string, edition?: string) =>
    ['ams', 'courses', programCode ?? 'all', edition ?? 'all'] as const,
  obe: (programCode?: string) => ['ams', 'obe', programCode ?? 'all'] as const,
  versions: (programCode?: string) => ['ams', 'versions', programCode ?? 'all'] as const,
  benchmarks: (programCode?: string) => ['ams', 'benchmarks', programCode ?? 'all'] as const,
  pillars: ['ams', 'pillars'] as const,
  faculty: ['ams', 'faculty'] as const,
  registrar: ['ams', 'registrar'] as const,
  registrarPdf: (sheet?: number | string) => ['ams', 'registrar-pdf', sheet ?? 'status'] as const,
  audit: ['ams', 'audit'] as const,
  subsystems: ['ams', 'subsystems'] as const,
  kv: (key: string) => ['ams', 'kv', key] as const,
} as const;
