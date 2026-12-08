import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { cn } from '@/lib';
import { useModalStore } from '@/store';
import type { CourseRecord } from '@/types/curriculum';
import { computeFlowchartLayout, getRelatedChain } from './flowchartLayout';

export function FlowchartCanvas({
  courses,
  focusCode,
  readOnly = false,
}: {
  courses: CourseRecord[];
  focusCode?: string | null;
  readOnly?: boolean;
}) {
  const openModal = useModalStore((s) => s.openModal);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [zoom, setZoom] = useState(0.85);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const [selectedCode, setSelectedCode] = useState<string | null>(
    focusCode ? focusCode.toUpperCase() : null,
  );

  useEffect(() => {
    if (focusCode) setSelectedCode(focusCode.toUpperCase());
  }, [focusCode]);

  const layout = useMemo(() => computeFlowchartLayout(courses), [courses]);
  const chain = useMemo(
    () => getRelatedChain(selectedCode, layout.edges),
    [layout.edges, selectedCode],
  );

  const handleMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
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

  return (
    <div className="space-y-2">
      {/* Zoom & Legend Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900/60">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
          <span className="font-mono font-bold text-[#002855] dark:text-[#E5A823]">
            {layout.nodes.length} Nodes &bull; {layout.edges.length} Prerequisite Links
          </span>
          {selectedCode && (
            <span className="border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-900">
              Focused: {selectedCode} ({chain.ancestors.size} prereqs, {chain.descendants.size} dependents)
              <button
                type="button"
                onClick={() => setSelectedCode(null)}
                className="ml-2 cursor-pointer underline"
              >
                Clear
              </button>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, +(z - 0.1).toFixed(2)))}
            className="cursor-pointer border border-slate-300 bg-white px-2.5 py-1 font-mono font-bold dark:border-slate-700 dark:bg-slate-800"
          >
            &minus;
          </button>
          <span className="min-w-12 text-center font-mono text-[11px] font-bold">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2)))}
            className="cursor-pointer border border-slate-300 bg-white px-2.5 py-1 font-mono font-bold dark:border-slate-700 dark:bg-slate-800"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(0.85);
              setPan({ x: 0, y: 0 });
            }}
            className="cursor-pointer border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold dark:border-slate-700 dark:bg-slate-800"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Interactive Pan/Zoom Canvas Viewport */}
      <div
        ref={wrapperRef}
        id="vectorDiagramWrapper"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopDrag}
        onMouseLeave={stopDrag}
        className={cn(
          'relative h-[640px] w-full overflow-auto border border-slate-300 bg-slate-100/80 select-none dark:border-slate-700 dark:bg-[#0B1018]',
          dragging ? 'cursor-grabbing' : 'cursor-grab',
        )}
      >
        <div
          style={{
            width: layout.canvasWidth,
            height: layout.canvasHeight,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="relative"
        >
          {/* SVG Cubic Bezier Edges Layer */}
          <svg
            aria-hidden="true"
            width={layout.canvasWidth}
            height={layout.canvasHeight}
            className="pointer-events-none absolute inset-0"
          >
            <defs>
              <marker
                id="arrow-default"
                markerWidth="8"
                markerHeight="6"
                refX="7"
                refY="3"
                orient="auto"
              >
                <polygon points="0 0, 8 3, 0 6" fill="#94A3B8" />
              </marker>
              <marker
                id="arrow-active"
                markerWidth="8"
                markerHeight="6"
                refX="7"
                refY="3"
                orient="auto"
              >
                <polygon points="0 0, 8 3, 0 6" fill="#E5A823" />
              </marker>
            </defs>
            {layout.edges.map((edge) => {
              const isHighlighted = chain.activeEdges.has(edge.id);
              const dimmed = Boolean(selectedCode) && !isHighlighted;
              return (
                <path
                  key={edge.id}
                  d={edge.path}
                  fill="none"
                  stroke={isHighlighted ? '#E5A823' : '#94A3B8'}
                  strokeWidth={isHighlighted ? 2.5 : 1.25}
                  strokeOpacity={dimmed ? 0.15 : isHighlighted ? 1 : 0.6}
                  markerEnd={isHighlighted ? 'url(#arrow-active)' : 'url(#arrow-default)'}
                />
              );
            })}
          </svg>

          {/* Trimester Swimlane Headers */}
          {layout.headers.map((h) => (
            <div
              key={h.colIndex}
              style={{ left: h.x, top: 12, width: h.width }}
              className="absolute flex items-center justify-between border-b-2 border-[#002855] bg-white px-2.5 py-2 shadow-2xs dark:border-[#E5A823] dark:bg-[#131923]"
            >
              <span className="text-[11px] font-black uppercase text-[#002855] dark:text-white">
                {h.label}
              </span>
              <span className="font-mono text-[10px] font-bold text-slate-500 dark:text-[#E5A823]">
                {h.units}u
              </span>
            </div>
          ))}

          {/* Course Nodes */}
          {layout.nodes.map((node) => {
            const isFocused = selectedCode === node.code;
            const isRelated =
              chain.ancestors.has(node.code) || chain.descendants.has(node.code);
            const dimmed = Boolean(selectedCode) && !isFocused && !isRelated;

            return (
              <div
                key={node.code}
                id={`node-${node.code}`}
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
                  'absolute flex cursor-pointer flex-col justify-between border border-l-4 bg-white p-2.5 shadow-xs transition dark:bg-[#181D26]',
                  isFocused
                    ? 'z-20 border-[#E5A823] ring-4 ring-[#E5A823]/60 shadow-xl'
                    : isRelated
                      ? 'z-10 border-amber-400 shadow-md'
                      : 'border-slate-300 hover:border-[#002855] dark:border-slate-700',
                  dimmed && 'opacity-30',
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[11px] font-black text-[#002855] dark:text-[#E5A823]">
                    {node.code}
                  </span>
                  <span className="bg-slate-100 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {node.course.units}u
                  </span>
                </div>
                <div className="line-clamp-2 text-[10.5px] font-semibold leading-tight text-slate-800 dark:text-slate-100">
                  {node.course.title}
                </div>
                <div className="flex items-center justify-between text-[9px] text-slate-400">
                  <span className="truncate font-mono">
                    {node.prereqs.length > 0 ? `Pre: ${node.prereqs.join(', ')}` : 'No Prereq'}
                  </span>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openModal('courseEdit', { course: node.course });
                      }}
                      className="ml-1 shrink-0 cursor-pointer font-bold text-[#002855] hover:underline dark:text-[#E5A823]"
                    >
                      Edit
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
