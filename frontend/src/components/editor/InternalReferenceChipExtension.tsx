import React from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import {
  AlertTriangle,
  CalendarDays,
  Layers,
  Link2,
  Type,
} from 'lucide-react';
import { useCalendarStore } from '../../store/useCalendarStore';
import { useInitiativeStore } from '../../store/useInitiativeStore';
import { useTaskStore } from '../../store/useTaskStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { WIDGET_CATALOG } from '../../lib/widgetCatalog';
import { cn } from '../../lib/utils';
import { useWorkspaceReferenceNavigator } from '../../features/workspaceSearch/useWorkspaceReferenceNavigator';
import type { InternalReferenceChipPayload } from '../../types/internalReference';

const getWidgetIcon = (widgetTypeSnapshot?: string | null) => (
  WIDGET_CATALOG.find((widget) => widget.type === widgetTypeSnapshot)?.icon ?? Type
);

const renderInternalReferenceIcon = (
  reference: InternalReferenceChipPayload,
  widgetType?: string | null,
) => {
  if (reference.targetKind === 'widget') {
    const icon = getWidgetIcon(widgetType ?? reference.widgetTypeSnapshot);
    return React.createElement(icon, { size: 12 });
  }

  if (reference.targetKind === 'task') {
    return <Link2 size={12} />;
  }

  if (reference.targetKind === 'epic') {
    return <Layers size={12} />;
  }

  return <CalendarDays size={12} />;
};

const InternalReferenceChipComponent = ({ node, extension }: NodeViewProps) => {
  const reference = node.attrs as InternalReferenceChipPayload;
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const tasksByWorkspace = useTaskStore((state) => state.tasksByWorkspace);
  const initiativesByWorkspace = useInitiativeStore((state) => state.initiativesByWorkspace);
  const eventLookupByWorkspace = useCalendarStore((state) => state.eventLookupByWorkspace);
  const deletedEventIdsByWorkspace = useCalendarStore((state) => state.deletedEventIdsByWorkspace);
  const { navigateToReference, isReferenceUnavailable } = useWorkspaceReferenceNavigator();

  const workspace = workspaces.find((item) => item.id === reference.workspaceId) ?? null;
  const widget = reference.targetKind === 'widget'
    ? workspace?.widgets.find((item) => item.id === reference.targetId) ?? null
    : null;
  const task = reference.targetKind === 'task'
    ? (tasksByWorkspace[reference.workspaceId] ?? []).find((item) => item.id === reference.targetId) ?? null
    : null;
  const epic = reference.targetKind === 'epic'
    ? (initiativesByWorkspace[reference.workspaceId] ?? []).find((item) => item.id === reference.targetId) ?? null
    : null;
  const event = reference.targetKind === 'event'
    ? eventLookupByWorkspace[reference.workspaceId]?.[reference.targetId] ?? null
    : null;
  const isDeletedEvent = reference.targetKind === 'event'
    ? Boolean(deletedEventIdsByWorkspace[reference.workspaceId]?.[reference.targetId])
    : false;
  const isUnavailable = isReferenceUnavailable(reference);

  const currentLabel = widget?.name ?? task?.title ?? epic?.title ?? event?.title ?? reference.labelSnapshot;
  const currentType = reference.targetKind === 'widget'
    ? (widget ? WIDGET_CATALOG.find((item) => item.type === widget.type)?.title ?? reference.typeSnapshot : reference.typeSnapshot)
    : reference.typeSnapshot;
  const isNonInteractive = isUnavailable || (reference.targetKind === 'event' && !event && !isDeletedEvent);

  return (
    <NodeViewWrapper
      as="span"
      className="inline-flex align-middle"
      contentEditable={false}
      data-internal-reference-chip-root="true"
    >
      <button
        type="button"
        onClick={(eventClick) => {
          eventClick.preventDefault();
          eventClick.stopPropagation();
          if (isNonInteractive) {
            return;
          }

          void navigateToReference(reference, {
            revealTaskInList: false,
            onBeforeNavigate: extension.options.onBeforeNavigateToReference as (() => void) | undefined,
          });
        }}
        className={cn(
          'mx-0.5 inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 align-middle text-left shadow-sm transition',
          isUnavailable
            ? 'cursor-not-allowed border-[rgba(244,63,94,0.42)] bg-[rgba(244,63,94,0.12)] text-[var(--text-secondary)]'
            : isNonInteractive
              ? 'cursor-default border-[var(--surface-border)] bg-[var(--surface-2)] text-[var(--text-secondary)]'
              : 'border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.12)] text-[var(--text-primary)] hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)]',
        )}
      >
        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[rgba(255,255,255,0.08)]">
          {isUnavailable ? <AlertTriangle size={12} /> : renderInternalReferenceIcon(reference, widget?.type)}
        </span>
        <span className="flex min-w-0 items-baseline gap-1">
          <span className="truncate text-[12px] font-semibold leading-tight">{currentLabel}</span>
          <span className="truncate text-[9px] font-bold uppercase tracking-[0.08em] opacity-65 leading-none">
            {isUnavailable ? `${currentType} missing` : currentType}
          </span>
        </span>
      </button>
    </NodeViewWrapper>
  );
};

export const InternalReferenceChipExtension = Node.create({
  name: 'internalReferenceChip',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return {
      onBeforeNavigateToReference: undefined as (() => void) | undefined,
    };
  },

  addAttributes() {
    return {
      targetKind: {
        default: 'widget',
        parseHTML: (element) => element.getAttribute('data-target-kind'),
        renderHTML: (attributes) => ({ 'data-target-kind': attributes.targetKind }),
      },
      targetId: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-target-id'),
        renderHTML: (attributes) => ({ 'data-target-id': attributes.targetId }),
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
      typeSnapshot: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-type-snapshot'),
        renderHTML: (attributes) => ({ 'data-type-snapshot': attributes.typeSnapshot }),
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
        tag: 'span[data-internal-reference-chip="true"]',
      },
      {
        tag: 'internal-reference-chip',
      },
    ];
  },

  renderHTML({ HTMLAttributes, node }) {
    const fallbackLabel = typeof node.attrs.labelSnapshot === 'string' && node.attrs.labelSnapshot.trim().length > 0
      ? node.attrs.labelSnapshot
      : 'Internal reference';

    return ['span', mergeAttributes(HTMLAttributes, {
      'data-internal-reference-chip': 'true',
      contenteditable: 'false',
    }), fallbackLabel];
  },

  addNodeView() {
    return ReactNodeViewRenderer(InternalReferenceChipComponent);
  },
});
