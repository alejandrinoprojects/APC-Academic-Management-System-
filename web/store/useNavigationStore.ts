import { create } from 'zustand';

interface NavigationState {
  activeSchoolId: string;
  activeProgramCode: string;
  activeYearFilter: number | null;
  activeCohort: number | null;
  sidebarOpenMobile: boolean;
  setActiveSchool: (schoolId: string) => void;
  setActiveProgram: (programCode: string) => void;
  setActiveYearFilter: (year: number | null) => void;
  setActiveCohort: (cohort: number | null) => void;
  setSidebarOpenMobile: (open: boolean) => void;
}

export const useNavigationStore = create<NavigationState>((set) => ({
  activeSchoolId: 'soe',
  activeProgramCode: 'BSCpE',
  activeYearFilter: null,
  activeCohort: null,
  sidebarOpenMobile: false,
  setActiveSchool: (activeSchoolId) => set({ activeSchoolId }),
  setActiveProgram: (activeProgramCode) => set({ activeProgramCode }),
  setActiveYearFilter: (activeYearFilter) => set({ activeYearFilter }),
  setActiveCohort: (activeCohort) => set({ activeCohort }),
  setSidebarOpenMobile: (sidebarOpenMobile) => set({ sidebarOpenMobile }),
}));
