export interface ProgramRecord {
  id?: string;
  code: string;
  name: string;
  schoolId?: string;
  director?: string;
  degree?: string;
  color?: string | null;
  secondaryColor?: string | null;
  tertiaryColor?: string | null;
  bannerStyle?: string | null;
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
  secondaryColor?: string | null;
  tertiaryColor?: string | null;
  bannerStyle?: string | null;
  bannerTheme?: string;
  programs?: Array<ProgramRecord | string>;
  archived?: boolean;
}
