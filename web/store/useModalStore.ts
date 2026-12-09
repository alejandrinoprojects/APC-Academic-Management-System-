import { create } from 'zustand';

export type ModalId =
  | 'courseEdit'
  | 'login'
  | 'assignTask'
  | 'addFaculty'
  | 'personalAiAgent'
  | 'aiImport'
  | 'categoryManager'
  | 'institutionalVersioning'
  | 'pillar'
  | 'createDomainVersion'
  | 'excelImportStaging'
  | 'obeDefinitionEdit'
  | 'obeItemAdd'
  | 'flowGraphLink'
  | 'addProgram'
  | 'editProgram'
  | 'addSchool'
  | 'editSchool'
  | 'auditDiff'
  | 'saveRevisionNotes'
  | 'exdReviewProposal'
  | 'submitApproval'
  | 'terminalCourseWarning'
  | 'chedReference'
  | 'cycle'
  | 'cycleSimulator'
  | 'batch'
  | 'batchEdit';

interface ActiveModal {
  id: ModalId;
  props?: Record<string, unknown>;
}

interface ModalState {
  activeModal: ActiveModal | null;
  openModal: (id: ModalId, props?: Record<string, unknown>) => void;
  closeModal: () => void;
}

export const useModalStore = create<ModalState>((set) => ({
  activeModal: null,
  openModal: (id, props) => set({ activeModal: { id, props } }),
  closeModal: () => set({ activeModal: null }),
}));
