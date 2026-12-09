import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import { usePermissions } from '@/hooks';
import { cn } from '@/lib';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useModalStore, useNavigationStore } from '@/store';
import { FlowchartCanvas } from './FlowchartCanvas';

interface CategoryChip {
  id: string;
  name: string;
  short: string;
  badgeBg?: string;
}

const FALLBACK_CATEGORIES: CategoryChip[] = [
  { id: 'cat-core', name: 'Professional Core', short: 'Core', badgeBg: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  { id: 'cat-eng', name: 'Basic Engineering', short: 'Basic Eng', badgeBg: 'bg-amber-50 text-amber-800 border-amber-200' },
  { id: 'cat-gened', name: 'General Education', short: 'Gen Ed', badgeBg: 'bg-sky-50 text-sky-800 border-sky-200' },
  { id: 'cat-allied', name: 'Allied', short: 'Allied', badgeBg: 'bg-purple-50 text-purple-800 border-purple-200' },
  { id: 'cat-elec', name: 'Technical Electives', short: 'Elective', badgeBg: 'bg-rose-50 text-rose-800 border-rose-200' },
  { id: 'cat-inst', name: 'Institutional', short: 'Inst', badgeBg: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
];

export function FlowchartPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { data: bootstrap } = useBootstrapQuery();
  const { isPdOrUp } = usePermissions();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const openModal = useModalStore((s) => s.openModal);

  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();
  const focusCode = searchParams.get('focus');

  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const courses = useMemo(() => bootstrap?.courses2026 ?? [], [bootstrap?.courses2026]);
  const totalUnits = useMemo(
    () => courses.reduce((s, c) => s + (Number(c.units) || 0), 0),
    [courses],
  );

  const categories = useMemo<CategoryChip[]>(() => {
    const raw = (bootstrap as unknown as { categories?: CategoryChip[] })?.categories;
    return raw && raw.length > 0 ? raw : FALLBACK_CATEGORIES;
  }, [bootstrap]);

  return (
    <section id="view-flowchart" className="space-y-3 font-sans">
      {/* Top Header Strip (1:1 Legacy Match) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 bg-white px-5 py-3.5 shadow-2xs dark:border-slate-800 dark:bg-[#131923]">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(`/${progSlug}/curriculum-home`)}
            className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            &larr; Back
          </button>
          <h2 className="text-lg font-black uppercase tracking-tight text-slate-900 dark:text-white">
            CURRICULUM FLOWCHART
          </h2>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {courses.length} Courses &bull; {totalUnits.toFixed(1)} Units
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openModal('cycleSimulator', { courses })}
            className="cursor-pointer border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Cycle Check
          </button>
          <button
            type="button"
            onClick={() => openModal('chedReference')}
            className="cursor-pointer border border-[#002855] bg-[#002855] px-3.5 py-1.5 text-xs font-bold text-[#E5A823] hover:bg-[#003875]"
          >
            CHED Standards
          </button>
        </div>
      </div>

      {/* Category Chips & Requisite Legend Bar (1:1 Legacy Match) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 bg-white px-5 py-2.5 text-xs shadow-2xs dark:border-slate-800 dark:bg-[#131923]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
            CATEGORIES:
          </span>
          {categories.map((cat) => {
            const active = categoryFilter === cat.name;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(active ? null : cat.name)}
                className={cn(
                  'cursor-pointer border px-2 py-0.5 text-[11px] font-bold transition',
                  cat.badgeBg || 'border-slate-200 bg-slate-100 text-slate-700',
                  active && 'ring-2 ring-[#002855] dark:ring-[#E5A823]',
                )}
              >
                {cat.short}
              </button>
            );
          })}
          {isPdOrUp && (
            <button
              type="button"
              onClick={() => openModal('categoryManager')}
              className="ml-1 cursor-pointer text-[11px] font-bold text-[#002855] underline hover:text-[#003875] dark:text-[#E5A823]"
            >
              + Manage
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
          <span className="text-slate-600 dark:text-slate-300">Prerequisite</span>
          <span className="text-orange-600 dark:text-orange-400">Co-Requisite</span>
          <span className="text-violet-600 dark:text-violet-400">Soft Requisite</span>
          <span className="text-blue-600 dark:text-blue-400">Feeder [In]</span>
          <span className="text-emerald-600 dark:text-emerald-400">Unlocks [Out]</span>
        </div>
      </div>

      {/* Main Flowchart Canvas + Detail Drawer */}
      <FlowchartCanvas
        courses={courses}
        focusCode={focusCode}
        categoryFilter={categoryFilter}
        readOnly={!isPdOrUp}
      />
    </section>
  );
}

interface PastEditionMeta {
  id?: string;
  editionTitle?: string;
  generation?: string;
  academicYears?: string;
  badge?: string;
  bannerBorder?: string;
  totalTerms?: number;
  totalUnits?: string;
  totalCourses?: string;
}

export function PastCurriculumsPage() {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();

  const pastMeta = Object.entries(
    (bootstrap?.pastEditionsMeta ?? {}) as Record<string, PastEditionMeta>,
  );

  const items =
    pastMeta.length > 0
      ? pastMeta.map(([code, meta]) => ({
          code,
          editionTitle: meta.editionTitle || `${code} Historical Curriculum`,
          generation: meta.generation || 'Archived Baseline Edition',
          academicYears: meta.academicYears || 'Archived',
          badge: meta.badge || 'ARCHIVE',
          bannerBorder: meta.bannerBorder || 'border-t-[#002855]',
          totalTerms: meta.totalTerms ?? 12,
          totalUnits: meta.totalUnits || '169.0 u',
          totalCourses: meta.totalCourses || '69 Subj',
        }))
      : [
          {
            code: 'BSCpE-2021',
            editionTitle: 'BSCpE Curriculum 2021 Edition',
            generation: 'OBE Generation 2 Baseline',
            academicYears: 'AY 2021–2025',
            badge: 'REV 2',
            bannerBorder: 'border-t-emerald-600',
            totalTerms: 12,
            totalUnits: '169.0 u',
            totalCourses: '69 Subj',
          },
        ];

  return (
    <section id="view-past-curriculums" className="space-y-4">
      <div className="space-y-4 border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/${progSlug}/curriculum-home`)}
              className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              &larr; Back
            </button>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Historical Curriculums Archive
            </h2>
          </div>
          <button
            type="button"
            onClick={() => navigate(`/${progSlug}/versioning-history`)}
            className="cursor-pointer border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Open Versions Archive &rarr;
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {items.map((item) => (
            <div
              key={item.code}
              className={cn(
                'flex flex-col justify-between border border-slate-200 border-t-4 bg-white p-5 shadow-xs dark:border-slate-700 dark:bg-[#181D26]',
                item.bannerBorder,
              )}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="bg-[#002855] px-2 py-0.5 font-mono text-[10px] font-black text-white">
                      {item.badge}
                    </span>
                    <span className="font-mono text-xs font-bold text-slate-500">
                      {item.academicYears}
                    </span>
                  </div>
                  <span className="border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-500 dark:border-slate-700 dark:bg-slate-900">
                    Archived
                  </span>
                </div>
                <h3 className="mt-3 text-base font-black uppercase tracking-tight text-slate-900 dark:text-white">
                  {item.editionTitle}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {item.generation}
                </p>

                <div className="mt-4 grid grid-cols-3 border-y border-slate-100 py-3 text-center dark:border-slate-800">
                  <div>
                    <div className="font-mono text-[10px] uppercase text-slate-400">TERMS</div>
                    <div className="mt-0.5 text-xs font-black text-slate-900 dark:text-white">
                      {item.totalTerms} Trimester
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase text-slate-400">UNITS</div>
                    <div className="mt-0.5 text-xs font-black text-slate-900 dark:text-white">
                      {item.totalUnits}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase text-slate-400">COURSES</div>
                    <div className="mt-0.5 text-xs font-black text-slate-900 dark:text-white">
                      {item.totalCourses}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/${progSlug}/past-flowchart?edition=${encodeURIComponent(item.code)}`)
                  }
                  className="cursor-pointer bg-[#002855] px-3 py-2 text-xs font-bold text-white hover:bg-[#003875]"
                >
                  Flowchart
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/${progSlug}/spreadsheet?edition=${encodeURIComponent(item.code)}`)
                  }
                  className="cursor-pointer border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Spreadsheet
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/${progSlug}/documents?edition=${encodeURIComponent(item.code)}`)
                  }
                  className="cursor-pointer border border-[#E5A823] bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 dark:bg-amber-950/30 dark:text-amber-300"
                >
                  Official Docs
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function PastFlowchartPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { data: bootstrap } = useBootstrapQuery();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();

  const edition = searchParams.get('edition') || 'BSCpE-2021';
  const pastMap = (bootstrap?.pastEditionsData ?? {}) as Record<string, NonNullable<typeof bootstrap>['courses2026']>;
  const courses =
    pastMap[edition]?.length
      ? pastMap[edition]
      : bootstrap?.pastCourses2021?.length
        ? bootstrap.pastCourses2021
        : bootstrap?.courses2026 ?? [];

  return (
    <section id="view-past-flowchart" className="space-y-4 font-sans">
      <div className="space-y-4 border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/${progSlug}/historical`)}
              className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              &larr; Archive
            </button>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Historical Flowchart &mdash; {edition} (Read-Only)
            </h2>
          </div>
        </div>

        <FlowchartCanvas courses={courses} readOnly baseAY={2021} />
      </div>
    </section>
  );
}
