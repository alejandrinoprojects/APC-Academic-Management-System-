import { useMemo, useState, type FormEvent } from 'react';
import { useBootstrapQuery } from '@/api';
import { useModalStore, useToastStore } from '@/store';

interface CategoryItem {
  id: string;
  name: string;
  short: string;
  color: string;
  badgeBg?: string;
}

const COLOR_OPTIONS: Array<{ value: string; label: string; badgeBg: string }> = [
  { value: 'indigo', label: 'Indigo (Professional Core)', badgeBg: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  { value: 'amber', label: 'Amber (Basic Engineering)', badgeBg: 'bg-amber-100 text-amber-800 border-amber-200' },
  { value: 'sky', label: 'Sky (General Education)', badgeBg: 'bg-sky-100 text-sky-800 border-sky-200' },
  { value: 'purple', label: 'Purple (Allied)', badgeBg: 'bg-purple-100 text-purple-800 border-purple-200' },
  { value: 'rose', label: 'Rose (Technical Electives)', badgeBg: 'bg-rose-100 text-rose-800 border-rose-200' },
  { value: 'emerald', label: 'Emerald (Institutional)', badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
];

export function CategoryManagerModal() {
  const { data: bootstrap } = useBootstrapQuery();
  const closeModal = useModalStore((s) => s.closeModal);
  const pushToast = useToastStore((s) => s.pushToast);

  const initialCats = useMemo<CategoryItem[]>(() => {
    const raw = (bootstrap as unknown as { categories?: CategoryItem[] })?.categories;
    if (raw && raw.length > 0) return raw;
    return [
      { id: 'cat-core', name: 'Professional Core', short: 'Core', color: 'indigo', badgeBg: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
      { id: 'cat-eng', name: 'Basic Engineering', short: 'Basic Eng', color: 'amber', badgeBg: 'bg-amber-100 text-amber-800 border-amber-200' },
      { id: 'cat-gened', name: 'General Education', short: 'Gen Ed', color: 'sky', badgeBg: 'bg-sky-100 text-sky-800 border-sky-200' },
      { id: 'cat-allied', name: 'Allied', short: 'Allied', color: 'purple', badgeBg: 'bg-purple-100 text-purple-800 border-purple-200' },
      { id: 'cat-elec', name: 'Technical Electives', short: 'Elective', color: 'rose', badgeBg: 'bg-rose-100 text-rose-800 border-rose-200' },
      { id: 'cat-inst', name: 'Institutional', short: 'Inst', color: 'emerald', badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
    ];
  }, [bootstrap]);

  const [categories, setCategories] = useState<CategoryItem[]>(initialCats);
  const [newName, setNewName] = useState('');
  const [newShort, setNewShort] = useState('');
  const [newColor, setNewColor] = useState('indigo');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  const allCourses = useMemo(() => bootstrap?.courses2026 ?? [], [bootstrap?.courses2026]);

  const countForCategory = (catName: string) =>
    allCourses.filter(
      (c) => String(c.category || '').toLowerCase() === catName.toLowerCase(),
    ).length;

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newShort.trim()) {
      pushToast('Enter both category name and short badge label.', 'warning');
      return;
    }
    const colObj = COLOR_OPTIONS.find((c) => c.value === newColor) ?? COLOR_OPTIONS[0];
    setCategories((prev) => [
      ...prev,
      {
        id: `cat-${Date.now()}`,
        name: newName.trim(),
        short: newShort.trim(),
        color: colObj.value,
        badgeBg: colObj.badgeBg,
      },
    ]);
    pushToast(`Created category "${newName.trim()}".`, 'success');
    setNewName('');
    setNewShort('');
  };

  const handleRenameCommit = (id: string) => {
    if (!renameText.trim()) {
      setRenamingId(null);
      return;
    }
    setCategories((prev) =>
      prev.map((c) => (c.id === id ? { ...c, name: renameText.trim() } : c)),
    );
    pushToast('Category renamed.', 'success');
    setRenamingId(null);
  };

  const handleDelete = (id: string, name: string) => {
    setCategories((prev) => prev.filter((c) => c.id !== id));
    pushToast(`Removed category "${name}".`, 'warning');
  };

  return (
    <div
      id="categoryManagerModal"
      onClick={closeModal}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/80 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Curriculum Categories & Groupings"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl border border-slate-300 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-[#181D26] dark:text-white"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-700">
          <h3 className="text-sm font-extrabold">Curriculum Categories &amp; Groupings</h3>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer p-1 text-xl font-bold leading-none text-slate-400 hover:text-slate-700 dark:hover:text-white"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        <div className="space-y-5 p-6 text-xs">
          {/* Active Categories Table */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Active Curriculum Categories
              </span>
              <span className="border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-bold text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                {categories.length} Categories
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
              <table className="w-full text-left">
                <thead className="border-b border-slate-200 bg-slate-50 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2">Category Name</th>
                    <th className="px-3 py-2">Badge</th>
                    <th className="px-3 py-2">Color Theme</th>
                    <th className="px-3 py-2 text-center">Courses</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {categories.map((cat) => (
                    <tr key={cat.id}>
                      <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-white">
                        {renamingId === cat.id ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={renameText}
                              onChange={(e) => setRenameText(e.target.value)}
                              className="w-40 border border-slate-300 px-2 py-0.5 text-xs dark:border-slate-600 dark:bg-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => handleRenameCommit(cat.id)}
                              className="cursor-pointer bg-[#002855] px-2 py-0.5 text-[10px] font-bold text-white"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          cat.name
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`border px-2 py-0.5 text-[10.5px] font-bold ${
                            cat.badgeBg || 'border-slate-200 bg-slate-100 text-slate-700'
                          }`}
                        >
                          {cat.short}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 capitalize text-slate-600 dark:text-slate-400">
                        {cat.color}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-bold">
                        {countForCategory(cat.name)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(cat.id);
                              setRenameText(cat.name);
                            }}
                            className="cursor-pointer border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(cat.id, cat.name)}
                            className="cursor-pointer border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Create New Category Form */}
          <form
            onSubmit={handleCreate}
            className="space-y-3 border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-700 dark:bg-slate-900/50"
          >
            <div className="font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Create New Category / Grouping
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block font-semibold text-slate-600 dark:text-slate-400">
                  Full Category Name
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600 dark:text-slate-400">
                  Short Badge Label
                </label>
                <input
                  type="text"
                  value={newShort}
                  onChange={(e) => setNewShort(e.target.value)}
                  className="w-full border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600 dark:text-slate-400">
                  Color Palette
                </label>
                <select
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value)}
                  className="w-full border border-slate-300 bg-white px-2.5 py-1.5 font-medium dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  {COLOR_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="cursor-pointer bg-[#002855] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#003875]"
              >
                + Create Category
              </button>
            </div>
          </form>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3 dark:border-slate-700 dark:bg-slate-900">
          <span className="text-[11px] text-slate-500">
            Synchronizes across Spreadsheet, Flowchart &amp; Catalog.
          </span>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer border border-slate-300 bg-white px-4 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
