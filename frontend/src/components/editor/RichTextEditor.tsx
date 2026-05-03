import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EditorContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type Editor,
  type NodeViewProps,
} from '@tiptap/react';
import { Node, mergeAttributes } from '@tiptap/core';
import { AnimatePresence } from 'framer-motion';
import {
  AlertTriangle,
  CalendarDays,
  Layers,
  Link2,
  Search,
  Type,
} from 'lucide-react';
import { LiquidContainer } from '../ui/LiquidContainer';
import { cn } from '../../lib/utils';
import { WIDGET_CATALOG } from '../../lib/widgetCatalog';
import { WorkspaceEntityResultList } from '../../features/workspaceSearch/WorkspaceEntityResultList';
import { useWorkspaceEntitySearch } from '../../features/workspaceSearch/useWorkspaceEntitySearch';
import { useWorkspaceReferenceNavigator } from '../../features/workspaceSearch/useWorkspaceReferenceNavigator';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../../features/workspace/workspaceKeyboardNavigation';
import { useCalendarStore } from '../../store/useCalendarStore';
import { useInitiativeStore } from '../../store/useInitiativeStore';
import { useTaskStore } from '../../store/useTaskStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { InternalReferenceChipPayload } from '../../types/internalReference';
import { EditorTableControls } from './EditorTableControls';
import {
  BASE_EDITOR_SLASH_COMMANDS,
  buildSharedProseStyles,
  createBaseEditorExtensions,
  filterSlashCommands,
  getDOMRangeRect,
  getFloatingMenuPosition,
  getSlashTriggerMatch,
  shouldIndentCodeBlockWithTab,
} from './editorShared';

interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  onBeforeNavigateToReference?: () => void;
}

type SlashCommand = {
  id: string;
  label: string;
  desc: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  action: () => void;
};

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

const InternalReferenceChipExtension = Node.create({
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

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  placeholder = "Write '/' to see commands...",
  className,
  onBeforeNavigateToReference,
}) => {
  const [slashState, setSlashState] = useState({ isOpen: false, query: '', range: { from: 0, to: 0 } });
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isReferencePickerOpen, setIsReferencePickerOpen] = useState(false);
  const [referenceInsertPos, setReferenceInsertPos] = useState<number | null>(null);
  const [referenceQuery, setReferenceQuery] = useState('');
  const [referenceSelectedIndex, setReferenceSelectedIndex] = useState(0);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });
  const menuRangeRef = useRef({ from: 0, to: 0 });
  const menuRef = useRef<HTMLDivElement | null>(null);

  const updateMenuPosition = useCallback((editorInstance: Editor, from: number, to: number) => {
    const domRect = getDOMRangeRect(editorInstance, from, to);
    if (!domRect) {
      return;
    }
    const nextPosition = getFloatingMenuPosition({
      root: rootRef.current,
      domRect,
    });
    if (nextPosition) {
      setMenuPos(nextPosition);
    }
  }, []);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const referenceItemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const referenceInputRef = useRef<HTMLInputElement | null>(null);
  const slashQueryRef = useRef('');
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const referenceResults = useWorkspaceEntitySearch(activeWorkspaceId, referenceQuery, 12);
  const effectiveReferenceSelectedIndex = referenceResults.length === 0
    ? 0
    : Math.min(referenceSelectedIndex, referenceResults.length - 1);

  const closeReferencePicker = () => {
    setIsReferencePickerOpen(false);
    setReferenceInsertPos(null);
    setReferenceQuery('');
    setReferenceSelectedIndex(0);
  };

  const insertReferenceAtSelection = (reference: InternalReferenceChipPayload) => {
    if (referenceInsertPos === null) {
      closeReferencePicker();
      return;
    }

    editor?.chain().focus().insertContentAt(referenceInsertPos, [
      {
        type: 'internalReferenceChip',
        attrs: reference,
      },
      {
        type: 'text',
        text: ' ',
      },
    ]).setTextSelection(referenceInsertPos + 2).run();

    closeReferencePicker();
  };

  const editor = useEditor({
    extensions: [
      ...createBaseEditorExtensions({
        placeholder,
        extraExtensions: [
          InternalReferenceChipExtension.configure({
            onBeforeNavigateToReference,
          }),
        ],
      }),
    ],
    content: value,
    editorProps: {
      attributes: {
        class: 'prose prose-sm prose-invert custom-scrollbar h-full w-full max-w-none overflow-y-auto p-2 text-[14px] leading-relaxed text-[var(--text-primary)] focus:outline-none',
      },
      handleKeyDown: (view, event) => {
        if (isReferencePickerOpen) {
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            setReferenceSelectedIndex((prev) => (prev === 0 ? Math.max(referenceResults.length - 1, 0) : prev - 1));
            return true;
          }
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setReferenceSelectedIndex((prev) => (referenceResults.length > 0 ? (prev + 1) % referenceResults.length : 0));
            return true;
          }
          if (event.key === 'Enter') {
            const selectedReference = referenceResults[effectiveReferenceSelectedIndex] ?? referenceResults[0];
            if (!selectedReference) {
              return true;
            }

            event.preventDefault();
            insertReferenceAtSelection(selectedReference.reference);
            return true;
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            closeReferencePicker();
            return true;
          }
        }

        if (shouldIndentCodeBlockWithTab(view, event)) {
          event.preventDefault();
          view.dispatch(view.state.tr.insertText('  '));
          return true;
        }

        if (slashState.isOpen) {
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            setSelectedIndex((prev) => Math.max(0, prev - 1));
            return true;
          }
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setSelectedIndex((prev) => Math.min(filteredCommands.length - 1, prev + 1));
            return true;
          }
          if (event.key === 'Enter') {
            event.preventDefault();
            if (filteredCommands.length > 0) {
              const selectedCommand = filteredCommands[selectedIndex];
              if (selectedCommand) {
                runSlashCommand(selectedCommand.id);
              }
            }
            return true;
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            setSlashState({ isOpen: false, query: '', range: { from: 0, to: 0 } });
            return true;
          }
        }

        return false;
      },
    },
    onTransaction: ({ editor: currentEditor }) => {
      const match = getSlashTriggerMatch(currentEditor.state);
      if (!match) {
        slashQueryRef.current = '';
        setSlashState((prev) => (prev.isOpen ? { ...prev, isOpen: false } : prev));
        return;
      }

      if (slashQueryRef.current !== match.query) {
        slashQueryRef.current = match.query;
        setSelectedIndex(0);
      }

      menuRangeRef.current = match.range;
      setSlashState({ isOpen: true, query: match.query, range: match.range });
    },
    onUpdate: ({ editor: currentEditor }) => {
      onChange(currentEditor.getHTML());
    },
  });

  const slashCommands = useMemo<Array<Omit<SlashCommand, 'action'>>>(() => [
    ...BASE_EDITOR_SLASH_COMMANDS.map((command) => ({
      id: command.id,
      label: command.label,
      desc: command.desc,
      icon: command.icon,
    })),
    {
      id: 'internal-link',
      label: 'Link internal item',
      desc: 'Reference a widget, task, epic or event',
      icon: Link2,
    },
  ], []);

  const filteredCommands = filterSlashCommands(slashCommands, slashState.query);

  const runSlashCommand = (commandId: string) => {
    if (!editor) {
      return;
    }

    const baseCommand = BASE_EDITOR_SLASH_COMMANDS.find((command) => command.id === commandId);
    if (baseCommand) {
      baseCommand.action(editor, slashState.range);
      setSlashState({ isOpen: false, query: '', range: { from: 0, to: 0 } });
      return;
    }

    if (commandId === 'internal-link') {
      editor.chain().focus().deleteRange(slashState.range).run();
      setReferenceInsertPos(slashState.range.from);
      setReferenceQuery('');
      setReferenceSelectedIndex(0);
      menuRangeRef.current = { from: slashState.range.from, to: slashState.range.from };
      setSlashState({ isOpen: false, query: '', range: { from: 0, to: 0 } });
      slashQueryRef.current = '';
      setIsReferencePickerOpen(true);
    }
  };

  useEffect(() => {
    if (slashState.isOpen && itemRefs.current[selectedIndex]) {
      itemRefs.current[selectedIndex]?.scrollIntoView({
        block: 'nearest',
        behavior: 'auto',
      });
    }
  }, [selectedIndex, slashState.isOpen]);

  useEffect(() => {
    if (!isReferencePickerOpen) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      referenceInputRef.current?.focus();
      referenceInputRef.current?.setSelectionRange(referenceQuery.length, referenceQuery.length);
    }, 10);

    return () => window.clearTimeout(timeoutId);
  }, [isReferencePickerOpen, referenceQuery.length]);

  useEffect(() => {
    if (isReferencePickerOpen && referenceItemRefs.current[effectiveReferenceSelectedIndex]) {
      referenceItemRefs.current[effectiveReferenceSelectedIndex]?.scrollIntoView({
        block: 'nearest',
        behavior: 'auto',
      });
    }
  }, [effectiveReferenceSelectedIndex, isReferencePickerOpen]);

  useEffect(() => {
    if (!isReferencePickerOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as globalThis.Node | null;
      if (rootRef.current?.contains(target)) {
        return;
      }

      closeReferencePicker();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isReferencePickerOpen]);

  useEffect(() => {
    if (!editor || editor.isFocused) return;
    if (value !== editor.getHTML()) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

  useEffect(() => {
    const isMenuOpen = slashState.isOpen || isReferencePickerOpen;
    if (!editor || !isMenuOpen) return;
    const updatePosition = () => updateMenuPosition(editor, menuRangeRef.current.from, menuRangeRef.current.to);
    updatePosition();

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [editor, filteredCommands.length, isReferencePickerOpen, referenceResults.length, slashState.isOpen, updateMenuPosition]);

  if (!editor) {
    return null;
  }

  const overlayMenu = slashState.isOpen || isReferencePickerOpen ? (
    <LiquidContainer
      as="div"
      initial={{ opacity: 0, y: 10, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 10, scale: 0.95 }}
      transition={{ duration: 0.15 }}
      ref={menuRef}
      className="absolute z-[9999] flex w-[min(360px,calc(100%-24px))] flex-col overflow-hidden rounded-2xl shadow-2xl"
      style={{
        top: menuPos.top,
        left: menuPos.left,
        background: 'rgba(var(--theme-r,255),var(--theme-g,255),var(--theme-b,255),0.94)',
        borderColor: 'rgba(var(--theme-r,255),var(--theme-g,255),var(--theme-b,255),0.34)',
        backdropFilter: 'blur(30px) saturate(1.15)',
        WebkitBackdropFilter: 'blur(30px) saturate(1.15)',
        boxShadow: '0 28px 90px rgba(0,0,0,0.34), inset 0 1px 0 rgba(255,255,255,0.14)',
      }}
      {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
    >
      <div
        className="flex items-center gap-2 border-b px-3 py-2.5"
        style={{
          borderColor: 'rgba(255,255,255,0.12)',
          background: 'rgba(255,255,255,0.10)',
        }}
      >
        <Search size={14} className="text-[var(--text-secondary,#6b7280)] opacity-70" />
        {isReferencePickerOpen ? (
          <input
            ref={referenceInputRef}
            value={referenceQuery}
            onChange={(event) => {
              setReferenceQuery(event.target.value);
              setReferenceSelectedIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setReferenceSelectedIndex((prev) => (
                  referenceResults.length > 0 ? (prev + 1) % referenceResults.length : 0
                ));
                return;
              }

              if (event.key === 'ArrowUp') {
                event.preventDefault();
                setReferenceSelectedIndex((prev) => (
                  prev === 0 ? Math.max(referenceResults.length - 1, 0) : prev - 1
                ));
                return;
              }

              if (event.key === 'Enter') {
                const selectedReference = referenceResults[effectiveReferenceSelectedIndex] ?? referenceResults[0];
                if (!selectedReference) {
                  event.preventDefault();
                  return;
                }

                event.preventDefault();
                insertReferenceAtSelection(selectedReference.reference);
                return;
              }

              if (event.key === 'Escape') {
                event.preventDefault();
                closeReferencePicker();
              }
            }}
            placeholder="Search widgets, tasks, epics or events..."
            className="w-full bg-transparent text-[13px] font-medium text-[var(--text-primary,#111827)] outline-none placeholder:text-[var(--text-secondary,#6b7280)]"
          />
        ) : (
          <span className="text-[12px] font-medium text-[var(--text-primary,#111827)]">
            {slashState.query ? `Searching: ${slashState.query}` : 'Commands'}
          </span>
        )}
      </div>

      <div
        ref={scrollContainerRef}
        className="custom-scrollbar flex max-h-[220px] flex-col overflow-y-auto p-2 scroll-smooth"
        style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.04), rgba(0,0,0,0.04))' }}
      >
        {isReferencePickerOpen ? (
          <WorkspaceEntityResultList
            results={referenceResults}
            highlightedIndex={effectiveReferenceSelectedIndex}
            itemRefs={referenceItemRefs}
            onHover={setReferenceSelectedIndex}
            onSelect={(result) => insertReferenceAtSelection(result.reference)}
            emptyLabel={referenceQuery.trim() ? 'No matching items found.' : 'Start typing to search the current workspace.'}
          />
        ) : filteredCommands.length > 0 ? (
          filteredCommands.map((cmd, index) => {
            const Icon = cmd.icon;
            const isSelected = index === selectedIndex;
            return (
              <button
                key={cmd.id}
                ref={(element) => {
                  itemRefs.current[index] = element;
                }}
                type="button"
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => {
                  runSlashCommand(cmd.id);
                  if (cmd.id !== 'internal-link') {
                    editor.commands.focus();
                  }
                }}
                onPointerMove={(event) => {
                  if (event.movementX !== 0 || event.movementY !== 0) {
                    setSelectedIndex(index);
                  }
                }}
                style={isSelected
                  ? {
                    backgroundColor: 'var(--surface-1)',
                    color: 'var(--text-primary)',
                    border: '1px solid rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.55)',
                    boxShadow: 'inset 3px 0 0 rgb(var(--accent-r),var(--accent-g),var(--accent-b))',
                  }
                  : {}}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2 text-left transition-all',
                  isSelected ? 'scale-[1.01] shadow-md' : 'text-[var(--text-primary)] opacity-80',
                )}
              >
                <div className={cn(
                  'flex items-center justify-center rounded-lg p-1.5',
                  isSelected ? 'text-current' : 'text-[var(--text-primary)]',
                )}>
                  <Icon size={16} className={isSelected ? '' : 'opacity-90'} />
                </div>
                <div className="flex flex-col">
                  <span
                    className="text-[13px] font-bold"
                    style={{ color: isSelected ? 'var(--text-primary,#111827)' : 'var(--text-primary,#111827)' }}
                  >
                    {cmd.label}
                  </span>
                  <span
                    className="text-[10px] leading-tight opacity-80"
                    style={{ color: isSelected ? 'var(--text-secondary,#6b7280)' : 'var(--text-secondary,#6b7280)' }}
                  >
                    {cmd.desc}
                  </span>
                </div>
              </button>
            );
          })
        ) : (
          <div className="px-3 py-4 text-center text-[12px] text-[var(--text-secondary,#6b7280)]">
            No results for "{slashState.query}"
          </div>
        )}
      </div>
    </LiquidContainer>
  ) : null;

  return (
    <div ref={rootRef} className={cn('relative flex h-full min-h-0 w-full min-w-0 flex-col', className)}>
      <EditorContent editor={editor} className="min-h-0 min-w-0 flex-1 overflow-hidden" />
      <EditorTableControls editor={editor} rootRef={rootRef} />

      <AnimatePresence>{overlayMenu}</AnimatePresence>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: var(--surface-border); border-radius: 10px; }
        ${buildSharedProseStyles({
          rootSelector: '.ProseMirror',
          rootRules: `
            outline: none !important;
            min-width: 0;
            word-break: break-word;
            overflow-wrap: anywhere;
            white-space: pre-wrap;
            padding-bottom: 2rem;
          `,
          emptyPlaceholderRules: `
            content: attr(data-placeholder);
            float: left;
            color: var(--text-secondary);
            pointer-events: none;
            height: 0;
            font-style: italic;
            opacity: 0.7;
          `,
          headingRules: {
            h1: 'font-size: 1.6rem; font-weight: 800; margin-top: 0.8em; margin-bottom: 0.4em; line-height: 1.2; letter-spacing: -0.02em;',
            h2: 'font-size: 1.3rem; font-weight: 700; margin-top: 0.8em; margin-bottom: 0.4em;',
            h3: 'font-size: 1.1rem; font-weight: 600; margin-top: 0.8em; margin-bottom: 0.4em; color: var(--text-secondary);',
          },
          spacingRules: 'margin: 1rem 0;',
          listRules: 'padding-left: 1.5rem; list-style-position: outside;',
          blockquote: {
            border: '4px solid rgb(var(--accent-r), var(--accent-g), var(--accent-b))',
            background: 'color-mix(in srgb, var(--accent-soft-bg) 60%, transparent)',
            textColorVar: '--text-primary',
            padding: '0.75rem 1.2rem',
            borderRadius: '0 12px 12px 0',
            fontStyle: 'italic',
          },
          theme: {
            textColorVar: '--text-primary',
            placeholderColorVar: '--text-secondary',
            inlineCodeBackground: 'var(--surface-2)',
            blockCodeBackground: 'var(--surface-1)',
            codeBorder: 'var(--surface-border)',
            tableBackground: 'var(--surface-1)',
            tableHeaderBackground: 'var(--surface-2)',
            tableBorder: 'var(--surface-border)',
            selectedCellBackground: 'color-mix(in srgb, rgb(var(--accent-r), var(--accent-g), var(--accent-b)) 18%, transparent)',
            hrBorder: '2px solid color-mix(in srgb, rgb(var(--accent-r), var(--accent-g), var(--accent-b)) 24%, transparent)',
          },
          extra: `
            .ProseMirror hr {
              margin: 2rem 0;
              cursor: default;
              transition: all 0.2s ease;
            }
          `,
        })}
        .code-block {
            position: relative;
            margin: 1.5rem 0;
        }
        .code-block select {
            position: absolute;
            top: 0.5rem;
            right: 0.5rem;
            z-index: 10;
            background: var(--surface-2);
            backdrop-blur: md;
            border: 1px solid var(--surface-border);
            color: var(--text-primary);
            font-size: 10px;
            text-transform: uppercase;
            padding: 2px 6px;
            border-radius: 4px;
            outline: none;
            cursor: pointer;
            appearance: none;
        }
        .code-block select:hover {
            background: var(--surface-3);
        }
        .ProseMirror hr {
            border: none;
            border-top: 2px solid color-mix(in srgb, rgb(var(--accent-r), var(--accent-g), var(--accent-b)) 24%, transparent);
            margin: 2rem 0;
            cursor: default;
            transition: all 0.2s ease;
        }
        .ProseMirror hr.ProseMirror-selectednode {
            border-top-color: rgb(var(--accent-r), var(--accent-g), var(--accent-b));
            outline: none;
            box-shadow: 0 0 8px color-mix(in srgb, rgb(var(--accent-r), var(--accent-g), var(--accent-b)) 26%, transparent);
        }
      `}</style>
    </div>
  );
};
