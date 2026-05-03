import React, { useEffect, useRef, useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { ArrowUpRight, LayoutTemplate } from 'lucide-react';
import { cn } from '../../lib/utils';
import { WIDGET_CATALOG } from '../../lib/widgetCatalog';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceReferenceNavigator } from '../../features/workspaceSearch/useWorkspaceReferenceNavigator';
import { renderWorkspaceWidgetContent } from '../../features/workspace/renderWorkspaceWidgetContent';
import { WorkspaceOverlayLayerProvider } from '../../features/workspace/WorkspaceOverlayScaleContext';
import type { WidgetInstance } from '../../types/widget';

type WidgetEmbedAttrs = {
  widgetId: string;
  workspaceId: string;
  labelSnapshot: string;
  widgetTypeSnapshot?: string | null;
  embedWidth?: number | null;
  embedHeight?: number | null;
};

type ResizeHandle = 'right' | 'bottom' | 'corner';

const clampNumber = (value: number, min: number, max?: number) => {
  const upperBound = max === undefined ? Number.POSITIVE_INFINITY : max;
  return Math.min(Math.max(value, min), upperBound);
};

const getWidgetResizeConfig = (widget: WidgetInstance | null) => {
  const widgetDefinition = widget
    ? WIDGET_CATALOG.find((candidate) => candidate.type === widget.type)
    : null;
  const canResize = widgetDefinition?.resizableAxes === 'both';
  const minWidth = widgetDefinition?.minWidth ?? widgetDefinition?.defaultWidth ?? 400;
  const minHeight = widgetDefinition?.minHeight ?? widgetDefinition?.defaultHeight ?? 320;

  return {
    canResize,
    minWidth,
    minHeight,
  };
};

const getResolvedEmbedSize = (
  widget: WidgetInstance | null,
  attrs: WidgetEmbedAttrs,
) => {
  const resizeConfig = getWidgetResizeConfig(widget);
  const fallbackWidth = widget?.layout?.w ?? resizeConfig.minWidth;
  const fallbackHeight = widget?.layout?.h ?? Math.max(220, resizeConfig.minHeight);

  return {
    width: Math.max(resizeConfig.minWidth, attrs.embedWidth ?? fallbackWidth),
    height: Math.max(resizeConfig.minHeight, attrs.embedHeight ?? fallbackHeight),
  };
};

const WidgetEmbedNodeView = ({ node, deleteNode, updateAttributes }: NodeViewProps) => {
  const attrs = node.attrs as WidgetEmbedAttrs;
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const { navigateToReference } = useWorkspaceReferenceNavigator();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [resizeState, setResizeState] = useState<{
    handle: ResizeHandle;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startWidth: number;
    startHeight: number;
  } | null>(null);
  const [pendingPersistedSize, setPendingPersistedSize] = useState<{ width: number; height: number } | null>(null);
  const [draftEmbedSize, setDraftEmbedSize] = useState<{ width: number; height: number } | null>(null);

  const workspace = workspaces.find((item) => item.id === attrs.workspaceId) ?? null;
  const widget = workspace?.widgets.find((item) => item.id === attrs.widgetId) ?? null;
  const resizeConfig = getWidgetResizeConfig(widget);
  const resolvedSize = getResolvedEmbedSize(widget, attrs);
  const persistedMatchesPending = pendingPersistedSize
    && Math.round(resolvedSize.width) === pendingPersistedSize.width
    && Math.round(resolvedSize.height) === pendingPersistedSize.height;
  const shouldUseDraftSize = resizeState !== null || (pendingPersistedSize && !persistedMatchesPending);
  const embedSize = shouldUseDraftSize ? (draftEmbedSize ?? resolvedSize) : resolvedSize;
  const widgetTitle = widget?.name ?? attrs.labelSnapshot;

  useEffect(() => {
    if (!persistedMatchesPending) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setPendingPersistedSize(null);
      setDraftEmbedSize(null);
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [persistedMatchesPending]);

  useEffect(() => {
    if (!resizeState) {
      return;
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerId !== resizeState.pointerId) {
        return;
      }

      const deltaX = event.clientX - resizeState.startClientX;
      const deltaY = event.clientY - resizeState.startClientY;
      const containerWidth = containerRef.current?.parentElement?.clientWidth ?? Number.POSITIVE_INFINITY;
      const maxWidth = containerWidth > 0 ? containerWidth : Number.POSITIVE_INFINITY;

      if (resizeState.handle === 'right') {
        setDraftEmbedSize((current) => ({
          ...(current ?? embedSize),
          width: clampNumber(resizeState.startWidth + deltaX, resizeConfig.minWidth, maxWidth),
        }));
        return;
      }

      if (resizeState.handle === 'bottom') {
        setDraftEmbedSize((current) => ({
          ...(current ?? embedSize),
          height: clampNumber(resizeState.startHeight + deltaY, resizeConfig.minHeight),
        }));
        return;
      }

      setDraftEmbedSize({
        width: clampNumber(resizeState.startWidth + deltaX, resizeConfig.minWidth, maxWidth),
        height: clampNumber(resizeState.startHeight + deltaY, resizeConfig.minHeight),
      });
    };

    const finishResize = (pointerId: number) => {
      if (pointerId !== resizeState.pointerId) {
        return;
      }

      setResizeState(null);
      setPendingPersistedSize({
        width: Math.round(embedSize.width),
        height: Math.round(embedSize.height),
      });
      updateAttributes({
        embedWidth: Math.round(embedSize.width),
        embedHeight: Math.round(embedSize.height),
      });
    };

    const handlePointerUp = (event: PointerEvent) => {
      finishResize(event.pointerId);
    };

    const handlePointerCancel = (event: PointerEvent) => {
      finishResize(event.pointerId);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [embedSize, resizeConfig.minHeight, resizeConfig.minWidth, resizeState, updateAttributes]);

  const startResize = (handle: ResizeHandle) => (event: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeConfig.canResize) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    setResizeState({
      handle,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startWidth: embedSize.width,
      startHeight: embedSize.height,
    });
  };

  return (
    <NodeViewWrapper
      as="div"
      className="not-prose my-5"
      contentEditable={false}
      data-widget-embed-root="true"
    >
      <div
        ref={containerRef}
        className="mx-auto max-w-full"
        style={{
          width: embedSize.width,
        }}
      >
      <div
        className="relative overflow-hidden rounded-[1.5rem] border shadow-[0_14px_38px_rgba(0,0,0,0.08)]"
        style={{
          borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)',
          background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)',
          backdropFilter: 'blur(24px) saturate(1.05)',
          WebkitBackdropFilter: 'blur(24px) saturate(1.05)',
        }}
      >
        <div
          className="relative flex items-center justify-between gap-3 border-b py-3 pl-0 pr-4"
          style={{
            borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)',
            background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)',
          }}
        >
          <div
            className="absolute bottom-3 left-[-1px] top-3 w-[1px]"
            style={{ background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.55)' }}
          />
          <div className="flex w-14 shrink-0 gap-1.5 pl-4">
            <button
              type="button"
              onClick={() => deleteNode()}
              className="h-3 w-3 rounded-full bg-red-500/80 shadow-sm transition-colors hover:bg-red-500"
              aria-label="Remove embedded widget"
              title="Remove embedded widget"
            />
          </div>
          <div className="flex min-w-0 flex-1 justify-center px-2">
            <div className="max-w-[16rem] truncate px-2 text-center text-[10px] font-black uppercase tracking-[0.15em] text-[var(--text-secondary)] opacity-80">
              {widgetTitle}
            </div>
          </div>
          <div className="flex w-14 shrink-0 justify-end">
            <button
              type="button"
              onClick={() => {
                void navigateToReference({
                  targetKind: 'widget',
                  targetId: attrs.widgetId,
                  workspaceId: attrs.workspaceId,
                  labelSnapshot: widgetTitle,
                  typeSnapshot: 'Widget',
                  widgetTypeSnapshot: widget?.type ?? attrs.widgetTypeSnapshot ?? null,
                });
              }}
              className="rounded-lg p-1.5 text-[var(--text-secondary)] opacity-85 transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.12)] hover:text-[var(--text-primary)] hover:opacity-100"
              aria-label="Open original widget"
              title="Open original widget"
            >
              <ArrowUpRight size={14} />
            </button>
          </div>
        </div>

        <div className="relative">
          {widget ? (
            <>
              <div className="overflow-hidden p-3" style={{ height: embedSize.height }}>
                <div
                  className="h-full overflow-hidden rounded-[1.25rem]"
                  onPointerDownCapture={(event) => event.stopPropagation()}
                  onWheelCapture={(event) => event.stopPropagation()}
                >
                  <WorkspaceOverlayLayerProvider zIndex={1}>
                    {renderWorkspaceWidgetContent({
                      widget,
                      widgetSize: {
                        width: embedSize.width,
                        height: embedSize.height,
                      },
                      onWidgetConfigUpdate: () => {},
                      notesEditable: false,
                    })}
                  </WorkspaceOverlayLayerProvider>
                </div>
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[rgba(255,255,255,0.14)] to-transparent dark:from-[rgba(0,0,0,0.18)]" />
              </div>
            </>
          ) : (
            <div className="flex min-h-[220px] items-center justify-center p-6">
              <div
                className={cn(
                  'flex max-w-md flex-col items-center gap-3 rounded-[1.4rem] border border-dashed px-6 py-8 text-center',
                  'text-[var(--text-secondary)]',
                )}
                style={{
                  borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)',
                  background: 'rgba(255,255,255,0.04)',
                }}
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full border"
                  style={{
                    borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)',
                    background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)',
                  }}
                >
                  <LayoutTemplate size={18} />
                </span>
                <div className="space-y-1">
                  <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                    This widget is no longer available
                  </p>
                  <p className="text-[12px] leading-relaxed">
                    The embed still points to <span className="font-semibold">{attrs.labelSnapshot}</span>, but that widget no longer exists in this workspace.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
        {resizeConfig.canResize ? (
          <>
            <div
              className="absolute right-0 top-20 h-[calc(100%-5.5rem)] w-3 cursor-ew-resize"
              onPointerDown={startResize('right')}
            />
            <div
              className="absolute bottom-0 left-8 right-8 h-3 cursor-ns-resize"
              onPointerDown={startResize('bottom')}
            />
            <div
              className="absolute bottom-2 right-2 h-4 w-4 cursor-nwse-resize rounded-sm"
              onPointerDown={startResize('corner')}
              style={{
                background: 'linear-gradient(135deg, transparent 35%, rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32) 35%, rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32) 55%, transparent 55%)',
              }}
            />
          </>
        ) : null}
      </div>
      </div>
    </NodeViewWrapper>
  );
};

export const WidgetEmbedExtension = Node.create({
  name: 'widgetEmbed',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      widgetId: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-widget-id'),
        renderHTML: (attributes) => ({ 'data-widget-id': attributes.widgetId }),
      },
      workspaceId: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-workspace-id'),
        renderHTML: (attributes) => ({ 'data-workspace-id': attributes.workspaceId }),
      },
      labelSnapshot: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-label-snapshot'),
        renderHTML: (attributes) => ({ 'data-label-snapshot': attributes.labelSnapshot }),
      },
      widgetTypeSnapshot: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-widget-type-snapshot'),
        renderHTML: (attributes) => ({ 'data-widget-type-snapshot': attributes.widgetTypeSnapshot ?? '' }),
      },
      embedWidth: {
        default: null,
        parseHTML: (element) => {
          const rawValue = element.getAttribute('data-embed-width');
          return rawValue ? Number(rawValue) : null;
        },
        renderHTML: (attributes) => ({ 'data-embed-width': attributes.embedWidth ?? '' }),
      },
      embedHeight: {
        default: null,
        parseHTML: (element) => {
          const rawValue = element.getAttribute('data-embed-height');
          return rawValue ? Number(rawValue) : null;
        },
        renderHTML: (attributes) => ({ 'data-embed-height': attributes.embedHeight ?? '' }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-widget-embed="true"]',
      },
      {
        tag: 'widget-embed',
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, {
      'data-widget-embed': 'true',
      contenteditable: 'false',
    })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(WidgetEmbedNodeView);
  },
});
