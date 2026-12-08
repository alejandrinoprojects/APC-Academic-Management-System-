export interface ProgramRecord {
  id?: string;
  code: string;
  name: string;
  schoolId?: string;
  director?: string;
  degree?: string;
  color?: string | null;
  bannerTheme?: string;
  archived?: boolean;
}

export interface SchoolRecord {
  id: string;
  code?: string;
  name: string;
  fullName?: string;
  bannerTitle?: string;
  shortName?: string;
  dean?: string;
  executiveDirector?: string;
  color?: string;
  bannerTheme?: string;
  programs?: Array<ProgramRecord | string>;
  archived?: boolean;
}
