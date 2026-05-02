import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EditorContent,
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type Editor,
  type NodeViewProps,
  type Range,
} from '@tiptap/react';
import { Node, mergeAttributes } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { AnimatePresence } from 'framer-motion';
import {
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Layers,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Search,
  Type,
} from 'lucide-react';
import { all, createLowlight } from 'lowlight';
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

const SLASH_BASE_COMMANDS = [
  {
    id: 'p',
    label: 'Text',
    desc: 'Write plain text',
    icon: Type,
    action: (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range).setNode('paragraph').run(),
  },
  {
    id: 'h1',
    label: 'Title1',
    desc: 'Large header',
    icon: Heading1,
    action: (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range).setHeading({ level: 1 }).run(),
  },
  {
    id: 'h2',
    label: 'Title2',
    desc: 'Medium header',
    icon: Heading2,
    action: (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range).setHeading({ level: 2 }).run(),
  },
  {
    id: 'h3',
    label: 'Title3',
    desc: 'Small header',
    icon: Heading3,
    action: (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range).setHeading({ level: 3 }).run(),
  },
  {
    id: 'bullet-list',
    label: 'Bullet list',
    desc: 'Unordered list',
    icon: List,
    action: (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range).toggleBulletList().run(),
  },
  {
    id: 'ordered-list',
    label: 'Ordered list',
    desc: 'Numbered list',
    icon: ListOrdered,
    action: (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range).toggleOrderedList().run(),
  },
  {
    id: 'code',
    label: 'Code',
    desc: 'Code block',
    icon: Code,
    action: (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range).setCodeBlock().run(),
  },
  {
    id: 'quote',
    label: 'Quote',
    desc: 'Quote block',
    icon: Quote,
    action: (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range).setBlockquote().run(),
  },
  {
    id: 'divider',
    label: 'Divider',
    desc: 'Horizontal line',
    icon: Minus,
    action: (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
  },
] as const;

const lowlight = createLowlight(all);

const normalizeText = (text: string) => (
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
);
const SLASH_MENU_VERTICAL_OFFSET = 980;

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

const CodeBlockComponent = ({ node, updateAttributes, extension }: NodeViewProps) => {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [search, setSearch] = useState('');
  const language = typeof node.attrs.language === 'string' ? node.attrs.language : null;
  const languages = extension.options.lowlight.listLanguages();

  const filteredLanguages = languages.filter((lang: string) =>
    lang.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <NodeViewWrapper className="code-block-container group relative my-6">
      <div className="absolute right-3 top-3 z-50" contentEditable={false}>
        <button
          onClick={() => setIsDropdownOpen(!isDropdownOpen)}
          className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-[11px] font-bold uppercase shadow-lg transition-all hover:brightness-105"
          style={{
            borderColor: 'var(--surface-border)',
            background: 'var(--surface-2)',
            color: 'var(--text-primary)',
          }}
        >
          {language || 'Auto'}
          <ChevronDown size={12} className={`transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
        </button>

        <AnimatePresence>
          {isDropdownOpen ? (
            <div
              className="absolute right-0 mt-2 flex w-48 origin-top-right flex-col overflow-hidden rounded-xl border shadow-2xl"
              {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
              style={{
                borderColor: 'var(--surface-border)',
                background: 'var(--surface-3)',
              }}
            >
              <div className="border-b p-2" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}>
                <input
                  autoFocus
                  type="text"
                  placeholder="Search language..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="w-full rounded-md border px-2 py-1.5 text-[12px] outline-none"
                  style={{
                    borderColor: 'var(--surface-border)',
                    background: 'var(--surface-2)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="custom-scrollbar max-h-[200px] overflow-y-auto p-1">
                <button
                  onClick={() => {
                    updateAttributes({ language: null });
                    setIsDropdownOpen(false);
                  }}
                  className="w-full rounded-lg px-3 py-2 text-left text-[11px] font-bold uppercase transition"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Auto
                </button>
                {filteredLanguages.map((lang: string) => (
                  <button
                    key={lang}
                    onClick={() => {
                      updateAttributes({ language: lang });
                      setIsDropdownOpen(false);
                      setSearch('');
                    }}
                    className="w-full rounded-lg px-3 py-2 text-left text-[11px] transition-colors"
                    style={language === lang
                      ? { background: 'var(--accent-soft-bg)', color: 'rgb(var(--accent-r),var(--accent-g),var(--accent-b))' }
                      : { color: 'var(--text-secondary)' }}
                  >
                    {lang}
                  </button>
                ))}
                {filteredLanguages.length === 0 ? (
                  <div className="p-3 text-center text-[10px] italic text-[var(--text-secondary)]">No results</div>
                ) : null}
              </div>
            </div>
          ) : null}
        </AnimatePresence>
      </div>

      <pre
        className="min-h-[100px] overflow-x-auto rounded-xl border p-4 pt-14 font-mono text-sm shadow-inner"
        style={{
          borderColor: 'var(--surface-border)',
          background: 'var(--surface-1)',
        }}
      >
        <NodeViewContent as="div" className="font-mono whitespace-pre" />
      </pre>

      {isDropdownOpen ? (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setIsDropdownOpen(false)}
          {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
        />
      ) : null}
    </NodeViewWrapper>
  );
};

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

  const getDOMRangeRect = useCallback((editorInstance: Editor, from: number, to: number): DOMRect | null => {
    const { view } = editorInstance;
    const doc = view.dom.ownerDocument;
    const range = doc.createRange();

    try {
      const start = view.domAtPos(from);
      const end = view.domAtPos(Math.max(to, from + 1));
      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
    } catch {
      return null;
    }

    const rects = Array.from(range.getClientRects()).filter((rect) => rect.width > 0 || rect.height > 0);
    return rects.at(-1) ?? range.getBoundingClientRect();
  }, []);

  const updateMenuPosition = useCallback((editorInstance: Editor, from: number, to: number) => {
    const root = rootRef.current;
    if (!root) {
      return;
    }

    const domRect = getDOMRangeRect(editorInstance, from, to);
    if (!domRect) {
      return;
    }

    const rootRect = root.getBoundingClientRect();
    const scaleX = rootRect.width > 0 ? rootRect.width / root.offsetWidth : 1;
    const scaleY = rootRect.height > 0 ? rootRect.height / root.offsetHeight : 1;
    const menuWidth = Math.min(360, Math.max(root.offsetWidth - 24, 280));
    const left = (domRect.left - rootRect.left) / scaleX;
    const top = (domRect.bottom - rootRect.top) / scaleY + 8;

    setMenuPos({
      top: Math.max(12, top - SLASH_MENU_VERTICAL_OFFSET),
      left: Math.max(12, Math.min(left, root.offsetWidth - menuWidth - 12)),
    });
  }, [getDOMRangeRect]);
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
      StarterKit.configure({
        codeBlock: false,
      }),
      InternalReferenceChipExtension.configure({
        onBeforeNavigateToReference,
      }),
      CodeBlockLowlight.extend({
        addNodeView() {
          return ReactNodeViewRenderer(CodeBlockComponent);
        },
      }).configure({
        lowlight,
        defaultLanguage: 'javascript',
      }),
      Placeholder.configure({ placeholder }),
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

        if (event.key === 'Tab') {
          const { state } = view;
          const { selection } = state;
          const { $from } = selection;
          const isCodeBlock = $from.node(-1).type.name === 'codeBlock' || $from.parent.type.name === 'codeBlock';

          if (isCodeBlock) {
            event.preventDefault();
            view.dispatch(state.tr.insertText('  '));
            return true;
          }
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
      const { state } = currentEditor;
      const { selection } = state;
      const { $head } = selection;

      if (!selection.empty) {
        setSlashState((prev) => (prev.isOpen ? { ...prev, isOpen: false } : prev));
        return;
      }

      const lineText = $head.parent.textBetween(0, $head.parentOffset, undefined, '\ufffc');
      const match = lineText.match(/(?:^|\s)\/([a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_-]*)$/);

      if (match) {
        const query = match[1];
        const from = $head.pos - query.length - 1;
        const to = $head.pos;
        if (slashQueryRef.current !== query) {
          slashQueryRef.current = query;
          setSelectedIndex(0);
        }
        menuRangeRef.current = { from, to };
        setSlashState({ isOpen: true, query, range: { from, to } });
        return;
      }

      slashQueryRef.current = '';
      setSlashState((prev) => (prev.isOpen ? { ...prev, isOpen: false } : prev));
    },
    onUpdate: ({ editor: currentEditor }) => {
      onChange(currentEditor.getHTML());
    },
  });

  const slashCommands = useMemo<Array<Omit<SlashCommand, 'action'>>>(() => [
    ...SLASH_BASE_COMMANDS.map((command) => ({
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

  const filteredCommands = slashCommands.filter((command) => {
    const normalizedQuery = normalizeText(slashState.query);
    if (!normalizedQuery) {
      return true;
    }

    const labelWords = normalizeText(command.label).split(/\s+/);
    const descWords = normalizeText(command.desc).split(/\s+/);

    return labelWords.some((word) => word.startsWith(normalizedQuery))
      || descWords.some((word) => word.startsWith(normalizedQuery));
  });

  const runSlashCommand = (commandId: string) => {
    if (!editor) {
      return;
    }

    const baseCommand = SLASH_BASE_COMMANDS.find((command) => command.id === commandId);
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

      <AnimatePresence>{overlayMenu}</AnimatePresence>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: var(--surface-border); border-radius: 10px; }
        .ProseMirror {
            outline: none !important;
            min-width: 0;
            word-break: break-word;
            overflow-wrap: anywhere;
            white-space: pre-wrap;
            padding-bottom: 2rem;
        }
        .ProseMirror p.is-editor-empty:first-child::before { content: attr(data-placeholder); float: left; color: var(--text-secondary); pointer-events: none; height: 0; font-style: italic; opacity: 0.7; }
        .ProseMirror h1 { font-size: 1.6rem; font-weight: 800; margin-top: 0.8em; margin-bottom: 0.4em; line-height: 1.2; letter-spacing: -0.02em; }
        .ProseMirror h2 { font-size: 1.3rem; font-weight: 700; margin-top: 0.8em; margin-bottom: 0.4em; }
        .ProseMirror h3 { font-size: 1.1rem; font-weight: 600; margin-top: 0.8em; margin-bottom: 0.4em; color: var(--text-secondary); }
        .ProseMirror blockquote {
            border-left: 4px solid rgb(var(--accent-r), var(--accent-g), var(--accent-b));
            background: color-mix(in srgb, var(--accent-soft-bg) 60%, transparent);
            padding: 0.75rem 1.2rem;
            margin: 1.5rem 0;
            border-radius: 0 12px 12px 0;
            font-style: italic;
            color: var(--text-primary);
            opacity: 0.9;
        }
        .ProseMirror code { background: var(--surface-2); padding: 0.2em 0.4em; border-radius: 6px; font-family: monospace; font-size: 0.9em; border: 1px solid var(--surface-border); }
        .ProseMirror pre {
            background: var(--surface-1);
            color: var(--text-primary);
            padding: 1rem;
            border-radius: 8px;
            margin: 1em 0;
            font-family: 'JetBrains Mono', 'Fira Code', monospace;
            tab-size: 2;
            white-space: pre;
            overflow-x: auto;
            line-height: 1.5;
        }
        .hljs-comment, .hljs-quote { color: #565f89; font-style: italic; }
        .hljs-keyword, .hljs-selector-tag { color: #bb9af7; }
        .hljs-string, .hljs-doctag { color: #9ece6a; }
        .hljs-title, .hljs-section, .hljs-name { color: #7aa2f7; }
        .hljs-variable, .hljs-template-variable { color: #e0af68; }
        .hljs-number, .hljs-literal { color: #ff9e64; }
        .hljs-function, .hljs-attr { color: #7eeaf2; }
        .hljs-punctuation { color: #89ddff; }
        .ProseMirror pre code { background: none; border: none; color: inherit; padding: 0; font-size: 0.85em; }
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
