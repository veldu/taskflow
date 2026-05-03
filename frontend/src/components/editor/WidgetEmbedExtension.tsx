import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { ArrowUpRight, LayoutTemplate } from 'lucide-react';
import { cn } from '../../lib/utils';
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
};

const getEmbedHeight = (widget: WidgetInstance | null): number => {
  const rawHeight = widget?.layout?.h ?? 320;
  return Math.max(220, Math.min(rawHeight, 440));
};

const WidgetEmbedNodeView = ({ node, deleteNode }: NodeViewProps) => {
  const attrs = node.attrs as WidgetEmbedAttrs;
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const { navigateToReference } = useWorkspaceReferenceNavigator();

  const workspace = workspaces.find((item) => item.id === attrs.workspaceId) ?? null;
  const widget = workspace?.widgets.find((item) => item.id === attrs.widgetId) ?? null;
  const embedHeight = getEmbedHeight(widget);
  const widgetTitle = widget?.name ?? attrs.labelSnapshot;

  return (
    <NodeViewWrapper
      as="div"
      className="not-prose my-5"
      contentEditable={false}
      data-widget-embed-root="true"
    >
      <div
        className="overflow-hidden rounded-[1.5rem] border shadow-[0_14px_38px_rgba(0,0,0,0.08)]"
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
              <div className="overflow-hidden p-3" style={{ height: embedHeight }}>
                <div
                  className="h-full overflow-hidden rounded-[1.25rem]"
                  onPointerDownCapture={(event) => event.stopPropagation()}
                  onWheelCapture={(event) => event.stopPropagation()}
                >
                  <WorkspaceOverlayLayerProvider zIndex={1}>
                    {renderWorkspaceWidgetContent({
                      widget,
                      widgetSize: {
                        width: widget.layout?.w ?? 640,
                        height: embedHeight,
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
