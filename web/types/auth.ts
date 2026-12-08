export type UserRole = 'admin' | 'exd' | 'pd' | 'faculty' | 'student';

export interface AuthUser {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  fullName: string;
  avatarInitials: string;
  roleId: UserRole;
  roleName: string;
  clearanceLevel?: number;
  accessScope?: string;
  defaultHome?: string;
  schoolId?: string | null;
  schoolShortCode?: string | null;
  schoolName?: string | null;
  programCode?: string | null;
  programName?: string | null;
  assignedPrograms?: string[];
  assignedSchoolIds?: string[];
  department?: string;
  permissions?: string[];
  isActive?: boolean;
}

export interface AuthSessionResponse {
  authenticated: boolean;
  mode: 'password' | 'switch' | 'session';
  user: AuthUser;
  sessionId?: string;
  sessionToken?: string;
  sessionExpiresAt?: string;
}
