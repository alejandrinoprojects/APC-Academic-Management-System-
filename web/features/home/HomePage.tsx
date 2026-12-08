import { useParams, useSearchParams } from 'react-router-dom';
import { PROGRAM_SLUGS } from '@/router/slugs';
import { useAuthStore, useNavigationStore } from '@/store';
import { AdminInstitutionalView } from './AdminInstitutionalView';
import { ExdProgramsView } from './ExdProgramsView';
import { FacultyHomeView } from './FacultyHomeView';
import { PdProgramWorkbench } from './PdProgramWorkbench';

export function HomePage() {
  const { programSlug } = useParams<{ programSlug?: string }>();
  const [searchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);

  const role = user?.roleId ?? 'admin';
  const schoolQuery = searchParams.get('school');

  // 1. Program-scoped route (e.g. /cpe or /cpe/workbench)
  if (programSlug) {
    const resolvedProg =
      PROGRAM_SLUGS[programSlug.toLowerCase()] ?? activeProgramCode ?? 'BSCpE';
    if (role === 'faculty') {
      return (
        <section id="view-home" className="space-y-6 font-sans">
          <FacultyHomeView programCode={resolvedProg} />
          <PdProgramWorkbench programCode={resolvedProg} />
        </section>
      );
    }
    return (
      <section id="view-home" className="space-y-6 font-sans">
        <PdProgramWorkbench programCode={resolvedProg} />
      </section>
    );
  }

  // 2. Explicit ?school=<id> query or ExD role landing
  if (schoolQuery || role === 'exd') {
    const targetSchool = schoolQuery || user?.schoolId || 'soe';
    return (
      <section id="view-home" className="space-y-6 font-sans">
        <ExdProgramsView schoolId={targetSchool} />
      </section>
    );
  }

  // 3. PD / Faculty / Student hitting root "/"
  if (role === 'pd' || role === 'student') {
    return (
      <section id="view-home" className="space-y-6 font-sans">
        <PdProgramWorkbench programCode={user?.programCode || activeProgramCode || 'BSCpE'} />
      </section>
    );
  }

  if (role === 'faculty') {
    const prog = user?.programCode || activeProgramCode || 'BSCpE';
    return (
      <section id="view-home" className="space-y-6 font-sans">
        <FacultyHomeView programCode={prog} />
        <PdProgramWorkbench programCode={prog} />
      </section>
    );
  }

  // 4. Default: System Administrator Institutional Overview
  return (
    <section id="view-home" className="space-y-6 font-sans">
      <AdminInstitutionalView />
    </section>
  );
}
