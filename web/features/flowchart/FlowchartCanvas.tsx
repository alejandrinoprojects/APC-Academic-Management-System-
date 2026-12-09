import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { cn } from '@/lib';
import { useModalStore } from '@/store';
import type { CourseRecord } from '@/types/curriculum';
import { computeFlowchartLayout, getRelatedChain } from './flowchartLayout';

export function FlowchartCanvas({
  courses,
  focusCode,
  categoryFilter = null,
  readOnly = false,
  baseAY = 2026,
}: {
  courses: CourseRecord[];
  focusCode?: string | null;
  categoryFilter?: string | null;
  readOnly?: boolean;
  baseAY?: number;
}) {
  const openModal = useModalStore((s) => s.openModal);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [zoom, setZoom] = useState(0.95);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const [selectedCode, setSelectedCode] = useState<string | null>(
    focusCode ? focusCode.toUpperCase() : null,
  );

  useEffect(() => {
    if (focusCode) setSelectedCode(focusCode.toUpperCase());
  }, [focusCode]);

  const layout = useMemo(() => computeFlowchartLayout(courses, baseAY), [courses, baseAY]);
  const chain = useMemo(
    () => getRelatedChain(selectedCode, layout.edges),
    [layout.edges, selectedCode],
  );

  const selectedNode = useMemo(
    () => (selectedCode ? layout.nodeByCode.get(selectedCode) ?? null : null),
    [layout.nodeByCode, selectedCode],
  );

  const directDependents = useMemo(() => {
    if (!selectedCode) return [];
    return layout.edges
      .filter((e) => e.from === selectedCode)
      .map((e) => e.to);
  }, [layout.edges, selectedCode]);

  const handleMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, [data-course-card]')) return;
    setDragging(true);
    dragOrigin.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setPan({
      x: dragOrigin.current.panX + (e.clientX - dragOrigin.current.x),
      y: dragOrigin.current.panY + (e.clientY - dragOrigin.current.y),
    });
  };

  const stopDrag = () => setDragging(false);

  const soEntries = useMemo(() => {
    if (!selectedNode) return [];
    const raw = (selectedNode.course as unknown as { soMap?: Record<string, string> }).soMap;
    if (!raw) return [];
    return Object.entries(raw).map(([k, v]) => `SO-${k} [${v}]`);
  }, [selectedNode]);

  return (
    <div className="space-y-3">
      {/* Interactive Pan/Zoom Canvas Viewport */}
      <div
        ref={wrapperRef}
        id="vectorDiagramWrapper"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopDrag}
        onMouseLeave={stopDrag}
        className={cn(
          'relative h-[620px] w-full overflow-auto border border-slate-200 bg-white select-none dark:border-slate-700 dark:bg-[#0B1018]',
          dragging ? 'cursor-grabbing' : 'cursor-grab',
        )}
      >
        {/* Subtle floating zoom controls in bottom-right of canvas */}
        <div className="sticky bottom-3 right-3 z-30 float-right m-3 inline-flex items-center gap-1 border border-slate-300 bg-white/95 px-2 py-1 text-[11px] shadow-sm backdrop-blur-xs dark:border-slate-700 dark:bg-slate-900/95">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2)))}
            className="cursor-pointer px-1.5 font-mono font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            &minus;
          </button>
          <span className="min-w-10 text-center font-mono text-[10px] font-bold">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))}
            className="cursor-pointer px-1.5 font-mono font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(0.95);
              setPan({ x: 0, y: 0 });
            }}
            className="cursor-pointer border-l border-slate-200 pl-2 font-bold text-slate-600 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300"
          >
            Reset
          </button>
        </div>

        <div
          style={{
            width: layout.canvasWidth,
            height: layout.canvasHeight,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="relative"
        >
          {/* Dark Navy Year Header Bands (1:1 Legacy Match) */}
          {layout.yearBands.map((band) => (
            <div
              key={band.year}
              style={{ left: band.x, top: 16, width: band.width }}
              className="absolute flex h-10 items-center justify-between bg-[#002855] px-3.5 text-white shadow-xs"
            >
              <div className="flex items-center gap-2.5 truncate">
                <span className="bg-[#E5A823] px-2 py-0.5 font-mono text-[10px] font-black uppercase text-[#002855]">
                  YEAR {band.year}
                </span>
                <span className="truncate text-xs font-bold tracking-tight text-slate-100">
                  {band.title}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2 font-mono text-[11px]">
                <span className="text-slate-300">{band.ay}</span>
                <span className="border border-white/25 bg-white/10 px-1.5 py-0.5 font-bold text-white">
                  {band.units.toFixed(1)}U
                </span>
              </div>
            </div>
          ))}

          {/* Orthogonal SVG Edges Layer */}
          <svg
            aria-hidden="true"
            width={layout.canvasWidth}
            height={layout.canvasHeight}
            className="pointer-events-none absolute inset-0"
          >
            <defs>
              <marker id="arrow-pre" markerWidth="7" markerHeight="6" refX="6" refY="3" orient="auto">
                <polygon points="0 0, 7 3, 0 6" fill="#4F46E5" />
              </marker>
              <marker id="arrow-co" markerWidth="7" markerHeight="6" refX="6" refY="3" orient="auto">
                <polygon points="0 0, 7 3, 0 6" fill="#EA580C" />
              </marker>
              <marker id="arrow-soft" markerWidth="7" markerHeight="6" refX="6" refY="3" orient="auto">
                <polygon points="0 0, 7 3, 0 6" fill="#7C3AED" />
              </marker>
              <marker id="arrow-in" markerWidth="7" markerHeight="6" refX="6" refY="3" orient="auto">
                <polygon points="0 0, 7 3, 0 6" fill="#2563EB" />
              </marker>
              <marker id="arrow-out" markerWidth="7" markerHeight="6" refX="6" refY="3" orient="auto">
                <polygon points="0 0, 7 3, 0 6" fill="#059669" />
              </marker>
            </defs>
            {layout.edges.map((edge) => {
              const isUp = chain.upEdges.has(edge.id);
              const isDown = chain.downEdges.has(edge.id);
              const isHighlighted = isUp || isDown;
              const dimmed = Boolean(selectedCode) && !isHighlighted;

              let stroke = '#4F46E5';
              let marker = 'url(#arrow-pre)';
              let dash: string | undefined;

              if (edge.kind === 'coreq') {
                stroke = '#EA580C';
                marker = 'url(#arrow-co)';
                dash = '5 3';
              } else if (edge.kind === 'soft') {
                stroke = '#7C3AED';
                marker = 'url(#arrow-soft)';
                dash = '2 3';
              }
              if (isUp) {
                stroke = '#2563EB';
                marker = 'url(#arrow-in)';
              } else if (isDown) {
                stroke = '#059669';
                marker = 'url(#arrow-out)';
              }

              return (
                <path
                  key={edge.id}
                  d={edge.path}
                  fill="none"
                  stroke={stroke}
                  strokeDasharray={dash}
                  strokeWidth={isHighlighted ? 2.4 : 1.4}
                  strokeOpacity={dimmed ? 0.14 : isHighlighted ? 1 : 0.72}
                  markerEnd={marker}
                />
              );
            })}
          </svg>

          {/* Course Nodes (1:1 Legacy Design with Ports & Prereq Count) */}
          {layout.nodes.map((node) => {
            const isFocused = selectedCode === node.code;
            const isUp = chain.ancestors.has(node.code);
            const isDown = chain.descendants.has(node.code);
            const isRelated = isUp || isDown;
            const matchesCat =
              !categoryFilter ||
              node.categoryLabel.toLowerCase().includes(categoryFilter.toLowerCase());
            const dimmed =
              (!matchesCat) || (Boolean(selectedCode) && !isFocused && !isRelated);

            return (
              <div
                key={node.code}
                id={`node-${node.code}`}
                data-course-card="true"
                style={{
                  left: node.x,
                  top: node.y,
                  width: node.width,
                  height: node.height,
                  borderLeftColor: node.accent,
                }}
                onClick={() =>
                  setSelectedCode((prev) => (prev === node.code ? null : node.code))
                }
                onDoubleClick={() => {
                  if (!readOnly) openModal('courseEdit', { course: node.course });
                }}
                className={cn(
                  'absolute flex cursor-pointer flex-col justify-between border border-l-4 bg-white px-3 py-2 shadow-2xs transition dark:bg-[#181D26]',
                  isFocused
                    ? 'z-20 border-[#002855] ring-2 ring-[#E5A823] shadow-lg dark:border-[#E5A823]'
                    : isUp
                      ? 'z-10 border-blue-500 ring-1 ring-blue-300'
                      : isDown
                        ? 'z-10 border-emerald-500 ring-1 ring-emerald-300'
                        : 'border-slate-200 hover:border-slate-400 dark:border-slate-700',
                  dimmed && 'opacity-25',
                )}
              >
                {/* Left & Right Connection Port Squares */}
                <span className="pointer-events-none absolute -left-[5px] top-1/2 h-2 w-2 -translate-y-1/2 border border-slate-400 bg-white dark:bg-slate-800" />
                <span className="pointer-events-none absolute -right-[5px] top-1/2 h-2 w-2 -translate-y-1/2 border border-slate-400 bg-white dark:bg-slate-800" />

                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-xs font-black tracking-tight text-slate-900 dark:text-white">
                    {node.code}
                  </span>
                  <span className="border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {Number(node.course.units).toFixed(1)}u
                  </span>
                </div>

                <div className="line-clamp-2 text-[11px] font-medium leading-snug text-slate-700 dark:text-slate-200">
                  {node.course.title}
                </div>

                <div className="flex items-center justify-between text-[10px]">
                  <span className="truncate text-slate-500 dark:text-slate-400">
                    {node.categoryLabel}
                  </span>
                  <span
                    className={cn(
                      'shrink-0 font-mono font-bold',
                      node.prereqs.length > 0 ? 'text-indigo-700 dark:text-indigo-400' : 'text-slate-400',
                    )}
                  >
                    {node.prereqs.length > 0 ? node.prereqs.length : 'Entry'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Flowchart Detail Drawer (1:1 with legacy #flowchartDetailDrawer) */}
      {selectedNode && (
        <div
          id="flowchartDetailDrawer"
          className="space-y-3 border border-slate-300 bg-white p-5 shadow-md dark:border-slate-700 dark:bg-[#131923]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="flex items-start gap-3">
              <span
                className="px-2.5 py-1 font-mono text-xs font-black text-white"
                style={{ backgroundColor: selectedNode.accent }}
              >
                {selectedNode.code}
              </span>
              <div>
                <h3 className="text-base font-bold leading-tight text-slate-900 dark:text-white">
                  {selectedNode.course.title}
                </h3>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  Year {selectedNode.course.year} &bull; Term {selectedNode.course.term} &bull;{' '}
                  {Number(selectedNode.course.units).toFixed(1)} Units ({selectedNode.course.lec ?? 0} Lec /{' '}
                  {selectedNode.course.lab ?? 0} Lab) &bull; {selectedNode.categoryLabel}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => openModal('courseEdit', { course: selectedNode.course })}
                  className="cursor-pointer bg-[#002855] px-3 py-1.5 text-xs font-bold text-[#E5A823] hover:bg-[#003875]"
                >
                  Edit Course
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedCode(null)}
                className="cursor-pointer border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
              >
                Close
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-3">
            <div className="border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/50">
              <div className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                Upstream Prerequisites (Feeders)
              </div>
              <div className="font-mono text-slate-800 dark:text-slate-200">
                {selectedNode.prereqs.length > 0
                  ? selectedNode.prereqs.join(', ')
                  : 'None (Entry Subject)'}
              </div>
            </div>

            <div className="border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/50">
              <div className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Downstream Dependents (Unlocks)
              </div>
              <div className="font-mono text-slate-800 dark:text-slate-200">
                {directDependents.length > 0 ? directDependents.join(', ') : 'Terminal Course'}
              </div>
            </div>

            <div className="border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/50">
              <div className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                Mapped Student Outcomes
              </div>
              <div className="font-mono text-slate-800 dark:text-slate-200">
                {soEntries.length > 0 ? soEntries.join(', ') : 'No SOs mapped'}
              </div>
            </div>
          </div>

          {selectedNode.course.description && (
            <div className="border-t border-slate-100 pt-2.5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
              {selectedNode.course.description}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
