import { PersonalAiAgentDrawer } from '@/features/ai-agent/PersonalAiAgentDrawer';
import { AuditDiffModal } from '@/features/audit/AuditDiffModal';
import type { AuditLogRecord } from '@/features/audit/types';
import { RoleSettingsModal } from '@/features/auth/RoleSettingsModal';
import { ChedReferenceDrawer } from '@/features/ched/ChedReferenceDrawer';
import { CategoryManagerModal } from '@/features/curriculum/CategoryManagerModal';
import { CourseEditModal } from '@/features/curriculum/CourseEditModal';
import { AssignTaskModal } from '@/features/delegation/AssignTaskModal';
import { CycleSimulatorModal } from '@/features/flowchart/CycleSimulatorModal';
import { ExdReviewProposalModal } from '@/features/home/ExdReviewProposalModal';
import { AddFacultyModal } from '@/features/schools/modals/AddFacultyModal';
import { PillarModal } from '@/features/schools/modals/PillarModal';
import { ProgramModal } from '@/features/schools/modals/ProgramModal';
import { SchoolModal } from '@/features/schools/modals/SchoolModal';
import { BatchEditModal } from '@/features/spreadsheet/BatchEditModal';
import { SaveRevisionNotesModal } from '@/features/spreadsheet/SaveRevisionNotesModal';
import { CreateDomainVersionModal } from '@/features/versioning/CreateDomainVersionModal';
import { InstitutionalVersioningModal } from '@/features/versioning/InstitutionalVersioningModal';
import { useModalStore } from '@/store';
import type { CourseRecord } from '@/types/curriculum';
import type { ProgramRecord, SchoolRecord } from '@/types/school';

export function ModalHost() {
  const activeModal = useModalStore((s) => s.activeModal);
  const closeModal = useModalStore((s) => s.closeModal);

  if (!activeModal) return null;

  switch (activeModal.id) {
    case 'login':
      return <RoleSettingsModal />;
    case 'chedReference':
      return <ChedReferenceDrawer />;
    case 'personalAiAgent':
      return <PersonalAiAgentDrawer />;
    case 'courseEdit':
      return (
        <CourseEditModal
          course={activeModal.props?.course as CourseRecord | undefined}
          editionCode={activeModal.props?.editionCode as string | undefined}
        />
      );
    case 'categoryManager':
      return <CategoryManagerModal />;
    case 'cycle':
    case 'cycleSimulator':
      return (
        <CycleSimulatorModal
          courses={activeModal.props?.courses as CourseRecord[] | undefined}
        />
      );
    case 'batch':
    case 'batchEdit':
      return (
        <BatchEditModal
          courses={activeModal.props?.courses as CourseRecord[] | undefined}
        />
      );
    case 'saveRevisionNotes':
      return (
        <SaveRevisionNotesModal
          target={activeModal.props?.target as string | undefined}
        />
      );
    case 'createDomainVersion':
      return (
        <CreateDomainVersionModal
          defaultDomain={activeModal.props?.defaultDomain as string | undefined}
        />
      );
    case 'exdReviewProposal':
      return (
        <ExdReviewProposalModal
          request={activeModal.props?.request as never}
          schoolName={activeModal.props?.schoolName as string | undefined}
        />
      );
    case 'auditDiff': {
      const record = activeModal.props?.record as AuditLogRecord | undefined;
      return record ? <AuditDiffModal record={record} /> : null;
    }
    case 'assignTask':
      return (
        <AssignTaskModal
          defaultFacultyId={activeModal.props?.defaultFacultyId as string | undefined}
          defaultEdition={activeModal.props?.defaultEdition as string | undefined}
        />
      );
    case 'pillar':
      return <PillarModal pillarKey={activeModal.props?.pillarKey as string | undefined} />;
    case 'institutionalVersioning':
      return <InstitutionalVersioningModal />;
    case 'addSchool':
      return <SchoolModal mode="add" />;
    case 'editSchool':
      return (
        <SchoolModal
          mode="edit"
          school={activeModal.props?.school as SchoolRecord | undefined}
        />
      );
    case 'addProgram':
      return (
        <ProgramModal
          mode="add"
          defaultSchoolId={activeModal.props?.defaultSchoolId as string | undefined}
        />
      );
    case 'editProgram':
      return (
        <ProgramModal
          mode="edit"
          defaultSchoolId={activeModal.props?.schoolId as string | undefined}
          program={activeModal.props?.program as ProgramRecord | undefined}
        />
      );
    case 'addFaculty':
      return <AddFacultyModal />;
    default:
      break;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs no-print"
      onClick={closeModal}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-lg border-2 border-[#002855] bg-white p-6 shadow-2xl dark:border-[#E5A823] dark:bg-[#111722]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-700">
          <h2 className="text-sm font-bold text-[#002855] dark:text-[#E5A823]">
            Modal: {activeModal.id}
          </h2>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer px-2 py-1 text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
