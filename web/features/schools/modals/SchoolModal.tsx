import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys, schoolsApi, useBootstrapQuery } from '@/api';
import { BannerColorPicker } from '@/features/schools/BannerColorPicker';
import { resolveSchoolTheme, type BannerThemeConfig } from '@/features/schools/bannerThemes';
import { useModalStore, useToastStore } from '@/store';
import type { ProgramRecord, SchoolRecord } from '@/types/school';

interface EditableProgRow {
  code: string;
  name: string;
}

export function SchoolModal({
  mode,
  school,
}: {
  mode: 'add' | 'edit';
  school?: SchoolRecord;
}) {
  const queryClient = useQueryClient();
  const { data: bootstrap } = useBootstrapQuery();
  const closeModal = useModalStore((s) => s.closeModal);
  const pushToast = useToastStore((s) => s.pushToast);

  const rawSchool = school as (SchoolRecord & { exd?: string; director?: string }) | undefined;
  const [bannerTitle, setBannerTitle] = useState(school?.bannerTitle || 'SCHOOL OF');
  const [name, setName] = useState(school?.name || '');
  const [director, setDirector] = useState(
    rawSchool?.director ||
      rawSchool?.executiveDirector ||
      rawSchool?.dean ||
      rawSchool?.exd ||
      (school?.id ? `${school.id.toUpperCase()} Executive Director` : ''),
  );
  const [theme, setTheme] = useState<BannerThemeConfig>(() =>
    school
      ? resolveSchoolTheme(school)
      : { style: 'blueprint', accent: '#FF6B00', secondary: '#E5A823', tertiary: '#38BDF8' },
  );
  const [progRows, setProgRows] = useState<EditableProgRow[]>(() =>
    (school?.programs ?? []).map((p) =>
      typeof p === 'string' ? { code: p, name: p } : { code: p.code, name: p.name },
    ),
  );
  const [saving, setSaving] = useState(false);

  const addProgramRow = () => setProgRows((prev) => [...prev, { code: '', name: '' }]);

  const updateProgramRow = (idx: number, field: keyof EditableProgRow, val: string) => {
    setProgRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: val } : r)));
  };

  const removeProgramRow = (idx: number) => {
    setProgRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const existing = bootstrap?.schools ?? [];
    const id =
      mode === 'edit' && school
        ? school.id
        : name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '')
            .slice(0, 10) || `sch${Date.now()}`;

    const cleanPrograms: ProgramRecord[] = progRows
      .filter((r) => r.code.trim() || r.name.trim())
      .map((r) => ({
        code: r.code.trim().toUpperCase(),
        name: r.name.trim() || r.code.trim().toUpperCase(),
        schoolId: id,
      }));

    const nextRecord: SchoolRecord = {
      ...(school ?? {}),
      id,
      bannerTitle: bannerTitle.trim() || 'SCHOOL OF',
      name: name.trim(),
      fullName: `${bannerTitle.trim() || 'SCHOOL OF'} ${name.trim()}`,
      dean: director.trim(),
      executiveDirector: director.trim(),
      color: theme.accent,
      secondaryColor: theme.secondary,
      tertiaryColor: theme.tertiary,
      bannerStyle: theme.style,
      programs: cleanPrograms,
      archived: false,
    };

    const nextSchools =
      mode === 'edit'
        ? existing.map((s) => (s.id === id ? nextRecord : s))
        : [...existing, nextRecord];

    setSaving(true);
    try {
      await schoolsApi.save({ schools: nextSchools });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(
        mode === 'edit' ? `Updated ${nextRecord.fullName}.` : `Added ${nextRecord.fullName}.`,
        'success',
      );
      closeModal();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Unable to save school changes.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!school) return;
    const existing = bootstrap?.schools ?? [];
    const nextSchools = existing.map((s) => (s.id === school.id ? { ...s, archived: true } : s));
    setSaving(true);
    try {
      await schoolsApi.save({ schools: nextSchools });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(`Archived ${school.fullName || school.name}.`, 'warning');
      closeModal();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to archive school.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      id={mode === 'add' ? 'modalAddSchool' : 'modalEditSchool'}
      onClick={closeModal}
      className="apc-entity-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'add' ? 'Add School' : 'Edit School'}
    >
      <div className="apc-entity-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="apc-entity-header">
          <h3 className="apc-entity-title">
            {mode === 'add' ? 'Add School' : `Edit ${(school?.name || 'School').toUpperCase()}`}
          </h3>
          <button
            type="button"
            onClick={closeModal}
            className="apc-entity-close"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="apc-entity-form">
          <div className="apc-entity-body">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="apc-field-label">Prefix</label>
                <input
                  type="text"
                  value={bannerTitle}
                  onChange={(e) => setBannerTitle(e.target.value)}
                  className="apc-input"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="apc-field-label">School name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="apc-input"
                />
              </div>
            </div>

            <div>
              <label className="apc-field-label">Executive director</label>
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
              previewPrefix={bannerTitle || 'SCHOOL OF'}
              previewTitle={name || 'SCHOOL NAME'}
            />

            <div>
              <div className="apc-section-head">
                <span className="apc-section-title">Programs</span>
                <button type="button" onClick={addProgramRow} className="apc-btn-subtle">
                  + Add program
                </button>
              </div>
              <div className="apc-card-group space-y-2 p-2">
                {progRows.length === 0 ? (
                  <div className="p-2 text-center text-[11px] text-slate-400">
                    No programs listed yet.
                  </div>
                ) : (
                  progRows.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-12 items-center gap-2">
                      <input
                        type="text"
                        value={row.code}
                        onChange={(e) => updateProgramRow(idx, 'code', e.target.value)}
                        aria-label="Program code"
                        className="apc-input col-span-4 font-mono uppercase"
                      />
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) => updateProgramRow(idx, 'name', e.target.value)}
                        aria-label="Program title"
                        className="apc-input col-span-7"
                      />
                      <button
                        type="button"
                        onClick={() => removeProgramRow(idx)}
                        className="col-span-1 cursor-pointer text-center text-sm font-bold text-slate-400 hover:text-rose-600"
                        aria-label="Remove program"
                      >
                        &times;
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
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
                Delete school
              </button>
            )}
            <div className="flex items-center gap-2">
              <button type="button" onClick={closeModal} className="apc-btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="apc-btn-primary">
                {mode === 'add' ? 'Add School' : 'Save changes'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
