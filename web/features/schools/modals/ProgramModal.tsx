import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { coursesApi, queryKeys, schoolsApi, useBootstrapQuery } from '@/api';
import { BannerColorPicker } from '@/features/schools/BannerColorPicker';
import { resolveProgramTheme, type BannerThemeConfig } from '@/features/schools/bannerThemes';
import { useModalStore, useToastStore } from '@/store';
import type { CourseRecord } from '@/types/curriculum';
import type { ProgramRecord } from '@/types/school';

export function ProgramModal({
  mode,
  defaultSchoolId,
  program,
}: {
  mode: 'add' | 'edit';
  defaultSchoolId?: string;
  program?: ProgramRecord;
}) {
  const queryClient = useQueryClient();
  const { data: bootstrap } = useBootstrapQuery();
  const closeModal = useModalStore((s) => s.closeModal);
  const pushToast = useToastStore((s) => s.pushToast);
  const workbookInputRef = useRef<HTMLInputElement>(null);

  const schools = (bootstrap?.schools ?? []).filter((s) => !s.archived);
  const [schoolId, setSchoolId] = useState(
    program?.schoolId || defaultSchoolId || schools[0]?.id || 'soe',
  );
  const parentSchool = schools.find((s) => s.id === schoolId);

  const [code, setCode] = useState(program?.code || '');
  const [prefix, setPrefix] = useState('Bachelor of Science in');
  const [title, setTitle] = useState(program?.name || '');
  const [director, setDirector] = useState(
    program?.director || (program?.code ? `${program.code} Program Director` : 'Program Director'),
  );
  const [theme, setTheme] = useState<BannerThemeConfig>(() =>
    program
      ? resolveProgramTheme(program, parentSchool ?? schoolId)
      : { style: 'circuit', accent: '#FF6B00', secondary: '#E5A823', tertiary: '#38BDF8' },
  );
  const [uploadedFilename, setUploadedFilename] = useState('');
  const [saving, setSaving] = useState(false);

  const handleWorkbookUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const XLSX = await import('xlsx');
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      const parsed: CourseRecord[] = raw
        .map((r) => ({
          code: String(r.Code ?? r.code ?? r['Course Code'] ?? '').trim().toUpperCase(),
          title: String(r.Title ?? r.title ?? r['Descriptive Title'] ?? '').trim(),
          year: Number(r.Year ?? r.year ?? 1) || 1,
          term: Number(r.Term ?? r.term ?? 1) || 1,
          lec: Number(r.Lec ?? r.lec ?? 3) || 0,
          lab: Number(r.Lab ?? r.lab ?? 0) || 0,
          units: Number(r.Units ?? r.units ?? 3) || 0,
          category: String(r.Category ?? r.category ?? 'Professional Core'),
          prereq: String(r.Prerequisites ?? r.prereq ?? 'None'),
        }))
        .filter((c) => c.code && c.title);

      if (parsed.length > 0) {
        await coursesApi.save({
          action: 'bulk_import',
          programCode: code.trim().toUpperCase() || program?.code || 'BSCpE',
          courses: parsed,
        }).catch(() => {});
        setUploadedFilename(`${file.name} (${parsed.length} courses)`);
        pushToast(`Parsed ${parsed.length} courses from ${file.name}.`, 'success');
      } else {
        pushToast('No valid courses found in uploaded workbook.', 'warning');
      }
    } catch {
      pushToast('Failed to read Excel workbook.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode || !title.trim()) return;

    const fullTitle =
      mode === 'add' && prefix && !title.toLowerCase().startsWith(prefix.toLowerCase())
        ? `${prefix} ${title.trim()}`
        : title.trim();

    const nextProgram: ProgramRecord = {
      ...(program ?? {}),
      code: cleanCode,
      name: fullTitle,
      schoolId,
      director: director.trim(),
      color: theme.accent,
      secondaryColor: theme.secondary,
      tertiaryColor: theme.tertiary,
      bannerStyle: theme.style,
      archived: false,
    };

    const nextSchools = (bootstrap?.schools ?? []).map((s) => {
      if (s.id !== schoolId) return s;
      const list: ProgramRecord[] = (s.programs ?? []).map((p) =>
        typeof p === 'string' ? { code: p, name: p, schoolId: s.id } : p,
      );
      const exists = list.some((p) => p.code.toUpperCase() === cleanCode);
      const updated = exists
        ? list.map((p) => (p.code.toUpperCase() === cleanCode ? nextProgram : p))
        : [...list, nextProgram];
      return { ...s, programs: updated };
    });

    setSaving(true);
    try {
      await schoolsApi.save({ schools: nextSchools });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(
        mode === 'add' ? `Added program ${cleanCode}.` : `Updated program ${cleanCode}.`,
        'success',
      );
      closeModal();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save program.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!program) return;
    const nextSchools = (bootstrap?.schools ?? []).map((s) => {
      if (s.id !== schoolId) return s;
      const updated = (s.programs ?? []).map((p) => {
        const pObj: ProgramRecord = typeof p === 'string' ? { code: p, name: p } : p;
        return pObj.code.toUpperCase() === program.code.toUpperCase()
          ? { ...pObj, archived: true }
          : pObj;
      });
      return { ...s, programs: updated };
    });

    setSaving(true);
    try {
      await schoolsApi.save({ schools: nextSchools });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(`Archived program ${program.code}.`, 'warning');
      closeModal();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to delete program.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      id={mode === 'add' ? 'modalAddProgram' : 'modalEditProgram'}
      onClick={closeModal}
      className="apc-entity-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'add' ? 'Add Program' : 'Edit Program'}
    >
      <div className="apc-entity-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="apc-entity-header">
          <h3 className="apc-entity-title">
            {mode === 'add' ? 'Add Program' : `Edit ${program?.code || 'Program'}`}
          </h3>
          <button type="button" onClick={closeModal} className="apc-entity-close" aria-label="Close">
            &times;
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="apc-entity-form">
          <div className="apc-entity-body">
            {mode === 'add' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="apc-field-label">School</label>
                  <select
                    value={schoolId}
                    onChange={(e) => setSchoolId(e.target.value)}
                    required
                    className="apc-select"
                  >
                    {schools.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName || s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="apc-field-label">Code</label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="apc-input font-mono font-semibold uppercase"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="apc-field-label">Code</label>
                  <input
                    type="text"
                    value={code}
                    readOnly
                    className="apc-input font-mono font-semibold opacity-70"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="apc-field-label">Program title</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="apc-input"
                  />
                </div>
              </div>
            )}

            {mode === 'add' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="apc-field-label">Degree</label>
                  <select
                    value={prefix}
                    onChange={(e) => setPrefix(e.target.value)}
                    className="apc-select"
                  >
                    <option value="Bachelor of Science in">Bachelor of Science in</option>
                    <option value="Bachelor of Arts in">Bachelor of Arts in</option>
                    <option value="Bachelor of">Bachelor of</option>
                    <option value="Master of">Master of</option>
                    <option value="">Full title only</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="apc-field-label">Program title</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="apc-input"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="apc-field-label">Program director</label>
              <input
                type="text"
                required
                value={director}
                onChange={(e) => setDirector(e.target.value)}
                className="apc-input"
              />
            </div>

            <BannerColorPicker
              theme={theme}
              onThemeChange={setTheme}
              previewPrefix="DEGREE PROGRAM"
              previewTitle={code || title || 'PROGRAM'}
            />

            {mode === 'edit' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Curriculum
                  </span>
                  <a
                    href="/assets/Proposed_BS_CpE_Curriculum_2026_Final_Registrars_Copy.xlsx"
                    download="APC_Curriculum_Template_2026.xlsx"
                    className="text-[11px] font-medium text-[#002855] hover:underline dark:text-[#E5A823]"
                  >
                    Download template
                  </a>
                </div>
                <div className="flex items-center justify-between border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900">
                  <div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Workbook (.xlsx)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {uploadedFilename || 'Replace courses from Excel'}
                    </div>
                  </div>
                  <input
                    ref={workbookInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    onChange={(e) => void handleWorkbookUpload(e)}
                  />
                  <button
                    type="button"
                    onClick={() => workbookInputRef.current?.click()}
                    className="cursor-pointer border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Upload
                  </button>
                </div>
              </div>
            )}
          </div>

          <div
            className={`apc-entity-footer ${mode === 'edit' ? 'apc-entity-footer-split' : ''}`}
          >
            {mode === 'edit' && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDelete()}
                className="apc-btn-danger"
              >
                Delete program
              </button>
            )}
            <div className="flex items-center gap-2">
              <button type="button" onClick={closeModal} className="apc-btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="apc-btn-primary">
                {mode === 'add' ? 'Add Program' : 'Save changes'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
