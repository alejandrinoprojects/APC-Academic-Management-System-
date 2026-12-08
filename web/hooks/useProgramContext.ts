import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { PROGRAM_SLUGS, PROGRAM_TO_SCHOOL } from '@/router/slugs';
import { useNavigationStore } from '@/store';

export function useProgramContext() {
  const { programSlug } = useParams<{ programSlug?: string }>();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const activeSchoolId = useNavigationStore((s) => s.activeSchoolId);
  const setActiveProgram = useNavigationStore((s) => s.setActiveProgram);
  const setActiveSchool = useNavigationStore((s) => s.setActiveSchool);

  useEffect(() => {
    if (!programSlug) return;
    const resolved = PROGRAM_SLUGS[programSlug.toLowerCase()];
    if (resolved && resolved !== activeProgramCode) {
      setActiveProgram(resolved);
      const school = PROGRAM_TO_SCHOOL[resolved];
      if (school) setActiveSchool(school);
    }
  }, [programSlug, activeProgramCode, setActiveProgram, setActiveSchool]);

  return { activeProgramCode, activeSchoolId };
}
