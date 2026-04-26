import React, { useMemo, useState } from 'react';
import { AlertTriangle, Ban, Check, CircleDot, EyeOff } from 'lucide-react';
import { getTagTextColor } from '../KanbanWidget/kanbanUtils';
import type { WorkflowEntity, WorkflowStateCategory } from '../../types/workflow';
import type { WorkflowPreviewEdgeLayout, WorkflowPreviewNodeLayout } from './workflowPreviewLayout';
import { buildWorkflowPreviewLayout } from './workflowPreviewLayout';

interface WorkflowPreviewDiagramProps {
  workflow: WorkflowEntity;
}

const CATEGORY_COPY: Record<WorkflowStateCategory, string> = {
  pending: 'Pending',
  active: 'Active',
  done: 'Done',
  cancelled: 'Cancelled',
};

const CATEGORY_ACCENT: Record<WorkflowStateCategory, { border: string; background: string; label: string }> = {
  pending: {
    border: 'rgba(148,163,184,0.28)',
    background: 'rgba(148,163,184,0.08)',
    label: 'rgba(148,163,184,0.14)',
  },
  active: {
    border: 'rgba(59,130,246,0.3)',
    background: 'rgba(59,130,246,0.08)',
    label: 'rgba(59,130,246,0.16)',
  },
  done: {
    border: 'rgba(34,197,94,0.34)',
    background: 'rgba(34,197,94,0.1)',
    label: 'rgba(34,197,94,0.18)',
  },
  cancelled: {
    border: 'rgba(239,68,68,0.28)',
    background: 'rgba(239,68,68,0.08)',
    label: 'rgba(239,68,68,0.16)',
  },
};

const EDGE_ACTIVE = 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.96)';
const BRIDGE_STROKE = 'var(--surface-2)';

const getCategoryIcon = (category: WorkflowStateCategory) => {
  if (category === 'done') {
    return <Check size={11} />;
  }

  if (category === 'cancelled') {
    return <Ban size={11} />;
  }

  return <CircleDot size={11} />;
};

const getEdgeColor = (edge: WorkflowPreviewEdgeLayout): string => {
  if (edge.touchesUnreachable) {
    return 'rgba(148,163,184,0.18)';
  }

  if (edge.terminal && edge.toState.category === 'done') {
    return 'rgba(34,197,94,0.54)';
  }

  if (edge.terminal && edge.toState.category === 'cancelled') {
    return 'rgba(239,68,68,0.48)';
  }

  if (edge.kind === 'adjacent') {
    return 'rgba(148,163,184,0.42)';
  }

  if (edge.kind === 'same-column') {
    return 'rgba(148,163,184,0.24)';
  }

  return 'rgba(148,163,184,0.22)';
};

const getEdgeOpacity = (edge: WorkflowPreviewEdgeLayout): number => {
  if (edge.touchesUnreachable) {
    return 0.55;
  }

  if (edge.kind === 'adjacent') {
    return 0.96;
  }

  return 0.86;
};

const getEdgeWidth = (edge: WorkflowPreviewEdgeLayout): number => {
  if (edge.kind === 'adjacent') {
    return 2.35;
  }

  if (edge.kind === 'same-column' || edge.kind === 'self') {
    return 2.1;
  }

  return 1.9;
};

const getEdgeDashArray = (edge: WorkflowPreviewEdgeLayout): string | undefined => {
  if (edge.kind === 'backward') {
    return '8 6';
  }

  if (edge.touchesUnreachable) {
    return '4 6';
  }

  return undefined;
};

const getEdgePaintPriority = (edge: WorkflowPreviewEdgeLayout): number => {
  if (edge.kind === 'adjacent') {
    return 3;
  }

  if (edge.kind === 'same-column' || edge.kind === 'self') {
    return 2;
  }

  if (edge.kind === 'skip') {
    return 1;
  }

  return 0;
};

const sanitizeMarkerPart = (value: string): string =>
  value.replace(/[^a-zA-Z0-9]+/g, '-');

const getMarkerId = (prefix: string, stroke: string): string =>
  `${prefix}-${sanitizeMarkerPart(stroke)}`;

const getNodeAuxiliaryBadge = (node: WorkflowPreviewNodeLayout): string | null => {
  if (node.isUnreachable) {
    return 'Unreachable';
  }

  if (node.isStart) {
    return 'Initial';
  }

  if (node.isDeadEnd && !node.isTerminal) {
    return node.isBottleneck ? 'Bottleneck' : 'Dead end';
  }

  return null;
};

const getNodeCaption = (node: WorkflowPreviewNodeLayout): string => {
  if (node.state.category === 'done') {
    return 'Terminal completion';
  }

  if (node.state.category === 'cancelled') {
    return 'Terminal cancellation';
  }

  if (node.isDeadEnd) {
    return node.isBottleneck ? 'No exits configured' : 'Accidental terminal';
  }

  return `${node.outgoingCount} exit${node.outgoingCount === 1 ? '' : 's'}`;
};

const renderEdges = (
  edges: WorkflowPreviewEdgeLayout[],
  markerPrefix: string,
  active: boolean,
) => {
  const orderedEdges = edges
    .slice()
    .sort((left, right) =>
      getEdgePaintPriority(left) - getEdgePaintPriority(right)
      || left.span - right.span
      || left.id.localeCompare(right.id));
  const strokes = Array.from(new Set(orderedEdges.map((edge) => active ? EDGE_ACTIVE : getEdgeColor(edge))));

  return (
    <>
      <defs>
        {strokes.map((stroke) => (
          <marker
            key={`${markerPrefix}:${stroke}`}
            id={getMarkerId(markerPrefix, stroke)}
            markerWidth="10"
            markerHeight="10"
            refX="8"
            refY="5"
            orient="auto"
            markerUnits="userSpaceOnUse"
            style={{ color: stroke }}
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
          </marker>
        ))}
      </defs>
      {orderedEdges.map((edge) => {
      const stroke = active ? EDGE_ACTIVE : getEdgeColor(edge);
      const strokeWidth = active ? getEdgeWidth(edge) + 1.15 : getEdgeWidth(edge);
      const glowWidth = strokeWidth + 5;
      const bridgeWidth = strokeWidth + 6;
      const dashArray = getEdgeDashArray(edge);

      return (
        <g key={`${markerPrefix}:${edge.id}`}>
          <path
            d={edge.path}
            fill="none"
            strokeWidth={bridgeWidth}
            strokeOpacity={active ? 0.72 : 0.94}
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ stroke: BRIDGE_STROKE }}
          />
          <path
            d={edge.path}
            fill="none"
            strokeWidth={glowWidth}
            strokeOpacity={active ? 0.36 : 0}
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ stroke: active ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.34)' : 'transparent' }}
          />
          <path
            d={edge.path}
            fill="none"
            strokeWidth={strokeWidth}
            strokeOpacity={active ? 1 : getEdgeOpacity(edge)}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={dashArray}
            markerEnd={`url(#${getMarkerId(markerPrefix, stroke)})`}
            style={{ stroke }}
          />
        </g>
      );
      })}
    </>
  );
};

export const WorkflowPreviewDiagram: React.FC<WorkflowPreviewDiagramProps> = ({ workflow }) => {
  const layout = useMemo(() => buildWorkflowPreviewLayout(workflow), [workflow]);
  const [focusedStateId, setFocusedStateId] = useState<string | null>(null);
  const hasStates = workflow.states.length > 0;
  const nodeHeight = layout.nodes[0]?.height ?? 92;

  const connectedStateIds = useMemo(() => {
    if (!focusedStateId) {
      return null;
    }

    const ids = new Set<string>([focusedStateId]);
    layout.edges.forEach((edge) => {
      if (edge.fromNodeId === focusedStateId || edge.toNodeId === focusedStateId) {
        ids.add(edge.fromNodeId);
        ids.add(edge.toNodeId);
      }
    });
    return ids;
  }, [focusedStateId, layout.edges]);

  const activeEdges = useMemo(
    () => focusedStateId
      ? layout.edges.filter((edge) => edge.fromNodeId === focusedStateId || edge.toNodeId === focusedStateId)
      : [],
    [focusedStateId, layout.edges],
  );
  const baseEdges = useMemo(
    () => focusedStateId
      ? layout.edges.filter((edge) => edge.fromNodeId !== focusedStateId && edge.toNodeId !== focusedStateId)
      : layout.edges,
    [focusedStateId, layout.edges],
  );

  return (
    hasStates ? (
      <div
        className="h-[620px] overflow-auto rounded-[1.25rem] border xl:h-[700px]"
        style={{ borderColor: 'var(--surface-border)', background: 'rgba(255,255,255,0.03)' }}
      >
              <div
                className="relative"
                style={{ width: layout.width, height: layout.height, minWidth: '100%' }}
              >
                {layout.rowTops.map((rowTop, rowIndex) => (
                  <div
                    key={`row:${rowIndex}`}
                    className="pointer-events-none absolute left-0 right-0 rounded-[1.2rem] border border-dashed"
                    style={{
                      top: rowTop - 8,
                      height: nodeHeight + 16,
                      borderColor: 'rgba(148,163,184,0.09)',
                      background: rowIndex % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'transparent',
                    }}
                  />
                ))}

                {layout.displayColumns.flatMap((column) =>
                  layout.rowTops.map((rowTop, rowIndex) => (
                    <div
                      key={`cell:${column.index}:${rowIndex}`}
                      className="pointer-events-none absolute rounded-[1.15rem]"
                      style={{
                        left: column.x,
                        top: rowTop,
                        width: column.width,
                        height: nodeHeight,
                        background: column.isUnreachable ? 'rgba(245,158,11,0.04)' : 'rgba(255,255,255,0.02)',
                        outline: '1px solid rgba(148,163,184,0.05)',
                        outlineOffset: '-1px',
                      }}
                    />
                  )),
                )}

                {layout.unreachableSeparatorX !== null ? (
                  <div
                    className="pointer-events-none absolute bottom-0 top-0 border-l border-dashed"
                    style={{ left: layout.unreachableSeparatorX, borderColor: 'rgba(245,158,11,0.22)' }}
                  />
                ) : null}

                <svg
                  width={layout.width}
                  height={layout.height}
                  viewBox={`0 0 ${layout.width} ${layout.height}`}
                  className="pointer-events-none absolute inset-0 z-0"
                  aria-hidden="true"
                >
                  {renderEdges(baseEdges, 'workflow-preview-arrow-base', false)}
                </svg>

                {focusedStateId ? (
                  <svg
                    width={layout.width}
                    height={layout.height}
                    viewBox={`0 0 ${layout.width} ${layout.height}`}
                    className="pointer-events-none absolute inset-0 z-[1]"
                    aria-hidden="true"
                  >
                    {renderEdges(activeEdges, 'workflow-preview-arrow-active', true)}
                  </svg>
                ) : null}

                {layout.nodes.map((node) => {
                  const accent = CATEGORY_ACCENT[node.state.category];
                  const isFocused = focusedStateId === node.id;
                  const isConnected = connectedStateIds?.has(node.id) ?? false;
                  const dimmed = focusedStateId ? !isConnected : false;
                  const badgeTextColor = node.state.category === 'pending'
                    ? 'var(--text-secondary)'
                    : node.state.category === 'active'
                      ? '#dbeafe'
                      : node.state.category === 'done'
                        ? '#dcfce7'
                        : '#fee2e2';
                  const terminalBackground = node.state.category === 'done' || node.state.category === 'cancelled';
                  const auxiliaryBadge = getNodeAuxiliaryBadge(node);

                  return (
                    <div
                      key={node.id}
                      tabIndex={0}
                      className="absolute z-[2] flex rounded-[1.1rem] border px-3 py-3 shadow-[0_18px_36px_-26px_rgba(0,0,0,0.42)] outline-none transition duration-150 focus-visible:ring-2 focus-visible:ring-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.35)]"
                      style={{
                        left: node.x,
                        top: node.y,
                        width: node.width,
                        height: node.height,
                        borderColor: isFocused
                          ? node.state.color
                          : node.isUnreachable
                            ? 'rgba(245,158,11,0.28)'
                            : terminalBackground
                              ? accent.border
                              : `${node.state.color}6E`,
                        borderStyle: node.isUnreachable ? 'dashed' : 'solid',
                        background: isFocused
                          ? node.state.color
                          : node.isUnreachable
                            ? 'rgba(255,248,235,0.06)'
                            : terminalBackground
                              ? accent.background
                              : 'rgba(255,255,255,0.1)',
                        color: isFocused ? getTagTextColor(node.state.color) : 'var(--text-primary)',
                        boxShadow: isFocused ? `0 18px 40px -24px ${node.state.color}8A` : undefined,
                        opacity: dimmed ? 0.28 : node.isUnreachable ? 0.72 : 1,
                        transform: isFocused ? 'translateY(-2px)' : 'none',
                        backdropFilter: 'blur(16px)',
                        WebkitBackdropFilter: 'blur(16px)',
                      }}
                      onClick={() => {
                        setFocusedStateId((current) => (current === node.id ? null : node.id));
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setFocusedStateId((current) => (current === node.id ? null : node.id));
                        }

                        if (event.key === 'Escape') {
                          event.preventDefault();
                          setFocusedStateId(null);
                        }
                      }}
                      aria-label={`${node.state.name}, ${CATEGORY_COPY[node.state.category]}, ${node.incomingCount} incoming, ${node.outgoingCount} outgoing${auxiliaryBadge ? `, ${auxiliaryBadge}` : ''}`}
                      aria-pressed={isFocused}
                    >
                      {node.isUnreachable ? (
                        <div className="flex min-w-0 flex-1 flex-col gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/30"
                              style={{ backgroundColor: node.state.color }}
                            />
                            <p className="min-w-0 truncate text-[13px] font-black leading-none">
                              {node.state.name}
                            </p>
                            <EyeOff size={12} className="ml-auto shrink-0 opacity-50" style={{ color: '#fbbf24' }} />
                          </div>
                          <p className="text-[10px] font-semibold leading-snug opacity-60" style={{ color: '#fbbf24' }}>
                            No incoming path
                          </p>
                        </div>
                      ) : (
                        <div className="flex min-w-0 flex-1 flex-col justify-between">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span
                                  className="h-2.5 w-2.5 rounded-full border border-white/30"
                                  style={{ backgroundColor: isFocused ? getTagTextColor(node.state.color) : node.state.color }}
                                />
                                <p className="truncate text-[13px] font-black leading-none">
                                  {node.state.name}
                                </p>
                              </div>
                              <p className="mt-2 text-[11px] font-semibold opacity-75">
                                {getNodeCaption(node)}
                              </p>
                            </div>

                            {auxiliaryBadge ? (
                              <span
                                className="shrink-0 rounded-full border px-2 py-1 text-[9px] font-black uppercase tracking-[0.12em]"
                                style={{
                                  borderColor: isFocused ? 'rgba(255,255,255,0.3)' : auxiliaryBadge === 'Dead end' || auxiliaryBadge === 'Bottleneck'
                                    ? 'rgba(245,158,11,0.24)'
                                    : 'rgba(148,163,184,0.24)',
                                  background: isFocused ? 'rgba(255,255,255,0.16)' : auxiliaryBadge === 'Dead end' || auxiliaryBadge === 'Bottleneck'
                                    ? 'rgba(245,158,11,0.1)'
                                    : 'rgba(148,163,184,0.1)',
                                  color: isFocused ? getTagTextColor(node.state.color) : 'var(--text-primary)',
                                }}
                              >
                                {auxiliaryBadge}
                              </span>
                            ) : null}
                          </div>

                          <div className="mt-3 flex items-center justify-between gap-2">
                            <span
                                className="inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-black uppercase tracking-[0.12em]"
                                style={{
                                borderColor: isFocused ? 'rgba(255,255,255,0.34)' : accent.border,
                                background: isFocused ? 'rgba(255,255,255,0.18)' : accent.label,
                                color: isFocused ? getTagTextColor(node.state.color) : badgeTextColor,
                              }}
                            >
                              {getCategoryIcon(node.state.category)}
                              {CATEGORY_COPY[node.state.category]}
                            </span>

                            {node.isDeadEnd && !node.isTerminal ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.12em]" style={{ color: isFocused ? getTagTextColor(node.state.color) : '#fbbf24' }}>
                                <AlertTriangle size={11} />
                                No exits
                              </span>
                            ) : null}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
      </div>
    ) : null
  );
};
