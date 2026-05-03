import React, { useCallback, useEffect, useRef, useState } from 'react';
import { EditorContent, ReactNodeViewRenderer, useEditor, type Editor, type Range } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { Table } from '@tiptap/extension-table';
import { TableCell } from '@tiptap/extension-table-cell';
import { TableHeader } from '@tiptap/extension-table-header';
import { TableRow } from '@tiptap/extension-table-row';
import { AnimatePresence } from 'framer-motion';
import { all, createLowlight } from 'lowlight';
import {
  Code,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Minus,
  Quote,
  Table2,
  Type,
} from 'lucide-react';
import { LiquidContainer } from '../ui/LiquidContainer';
import { cn } from '../../lib/utils';
import type { DocumentContent } from '../../lib/document';
import { normalizeDocumentContent } from '../../lib/document';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../../features/workspace/workspaceKeyboardNavigation';
import { CodeBlockNodeView } from './CodeBlockNodeView';
import { EditorTableControls } from './EditorTableControls';

interface DocumentEditorProps {
  value: DocumentContent;
  onChange: (value: DocumentContent) => void;
  placeholder?: string;
  className?: string;
}

type SlashCommandDefinition = {
  id: string;
  label: string;
  desc: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  action: (editor: Editor, range: Range) => void;
};

const lowlight = createLowlight(all);

const SLASH_COMMANDS: SlashCommandDefinition[] = [
  {
    id: 'paragraph',
    label: 'Text',
    desc: 'Plain paragraph',
    icon: Type,
    action: (editor, range) => editor.chain().focus().deleteRange(range).setParagraph().run(),
  },
  {
    id: 'heading-1',
    label: 'Heading 1',
    desc: 'Large section heading',
    icon: Heading1,
    action: (editor, range) => editor.chain().focus().deleteRange(range).setHeading({ level: 1 }).run(),
  },
  {
    id: 'heading-2',
    label: 'Heading 2',
    desc: 'Medium section heading',
    icon: Heading2,
    action: (editor, range) => editor.chain().focus().deleteRange(range).setHeading({ level: 2 }).run(),
  },
  {
    id: 'heading-3',
    label: 'Heading 3',
    desc: 'Small section heading',
    icon: Heading3,
    action: (editor, range) => editor.chain().focus().deleteRange(range).setHeading({ level: 3 }).run(),
  },
  {
    id: 'bullet-list',
    label: 'Bullet list',
    desc: 'Unordered list',
    icon: List,
    action: (editor, range) => editor.chain().focus().deleteRange(range).toggleBulletList().run(),
  },
  {
    id: 'ordered-list',
    label: 'Ordered list',
    desc: 'Numbered list',
    icon: ListOrdered,
    action: (editor, range) => editor.chain().focus().deleteRange(range).toggleOrderedList().run(),
  },
  {
    id: 'quote',
    label: 'Quote',
    desc: 'Quoted block',
    icon: Quote,
    action: (editor, range) => editor.chain().focus().deleteRange(range).setBlockquote().run(),
  },
  {
    id: 'code',
    label: 'Code block',
    desc: 'Formatted code block',
    icon: Code,
    action: (editor, range) => editor.chain().focus().deleteRange(range).setCodeBlock().run(),
  },
  {
    id: 'table',
    label: 'Table',
    desc: 'Insert a 3x3 table',
    icon: Table2,
    action: (editor, range) => editor.chain().focus().deleteRange(range).insertTable({ rows: 3, cols: 3, withHeaderRow: false }).run(),
  },
  {
    id: 'divider',
    label: 'Divider',
    desc: 'Horizontal rule',
    icon: Minus,
    action: (editor, range) => editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
  },
];

const normalizeText = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const SLASH_MENU_VERTICAL_OFFSET = 980;

export const DocumentEditor: React.FC<DocumentEditorProps> = ({
  value,
  onChange,
  placeholder = "Write '/' for document blocks...",
  className,
}) => {
  const [slashState, setSlashState] = useState({ isOpen: false, query: '', range: { from: 0, to: 0 } });
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const slashQueryRef = useRef('');
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuRangeRef = useRef({ from: 0, to: 0 });
  const rootRef = useRef<HTMLDivElement | null>(null);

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

  const closeSlashMenu = () => {
    setSlashState({ isOpen: false, query: '', range: { from: 0, to: 0 } });
    slashQueryRef.current = '';
  };

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        codeBlock: false,
      }),
      CodeBlockLowlight.extend({
        addNodeView() {
          return ReactNodeViewRenderer(CodeBlockNodeView);
        },
      }).configure({
        lowlight,
        defaultLanguage: 'javascript',
      }),
      Table.configure({
        resizable: false,
        allowTableNodeSelection: true,
      }),
      TableRow,
      TableHeader,
      TableCell,
      Placeholder.configure({
        placeholder,
      }),
    ],
    content: normalizeDocumentContent(value),
    editorProps: {
      attributes: {
        class: 'document-editor-prosemirror custom-scrollbar h-full w-full max-w-none text-[16px] leading-[1.8] text-[var(--document-text-primary)] focus:outline-none',
      },
      handleKeyDown: (view, event) => {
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
            const command = filteredCommands[selectedIndex];
            if (command) {
              command.action(editor, slashState.range);
            }
            closeSlashMenu();
            return true;
          }

          if (event.key === 'Escape') {
            event.preventDefault();
            closeSlashMenu();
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

        return false;
      },
    },
    onTransaction: ({ editor: currentEditor }) => {
      const { selection } = currentEditor.state;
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
      onChange(normalizeDocumentContent(currentEditor.getJSON() as DocumentContent));
    },
  });

  const normalizedQuery = normalizeText(slashState.query);
  const filteredCommands = !normalizedQuery
    ? SLASH_COMMANDS
    : SLASH_COMMANDS.filter((command) => {
      const haystack = `${command.label} ${command.desc}`;
      return normalizeText(haystack).includes(normalizedQuery);
    });

  useEffect(() => {
    if (!editor || editor.isFocused) {
      return;
    }

    const currentContent = JSON.stringify(normalizeDocumentContent(editor.getJSON() as DocumentContent));
    const newContent = JSON.stringify(normalizeDocumentContent(value));

    if (currentContent !== newContent) {
      editor.commands.setContent(normalizeDocumentContent(value), { emitUpdate: false });
    }
  }, [editor, value]);

  useEffect(() => {
    if (!slashState.isOpen) return;
    itemRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }, [selectedIndex, slashState.isOpen]);

  useEffect(() => {
    if (!editor || !slashState.isOpen) return;
    const updatePosition = () => updateMenuPosition(editor, menuRangeRef.current.from, menuRangeRef.current.to);
    updatePosition();

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [editor, filteredCommands.length, slashState.isOpen, slashState.range.to, updateMenuPosition]);

  if (!editor) {
    return null;
  }

  const slashMenu = slashState.isOpen ? (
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
        style={{ borderColor: 'rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.10)' }}
      >
        <span className="text-[12px] font-medium text-[var(--text-primary,#111827)]">
          {slashState.query ? `Searching: ${slashState.query}` : 'Commands'}
        </span>
      </div>
      <div
        className="custom-scrollbar flex max-h-[220px] flex-col overflow-y-auto p-2 scroll-smooth"
        style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.04), rgba(0,0,0,0.04))' }}
      >
        {filteredCommands.map((command, index) => {
          const Icon = command.icon;
          const isSelected = index === selectedIndex;

          return (
            <button
              key={command.id}
              ref={(element) => {
                itemRefs.current[index] = element;
              }}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                command.action(editor, slashState.range);
                closeSlashMenu();
                editor.commands.focus();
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
                <span className="text-[13px] font-bold" style={{ color: 'var(--text-primary,#111827)' }}>
                  {command.label}
                </span>
                <span className="text-[10px] leading-tight opacity-80" style={{ color: 'var(--text-secondary,#6b7280)' }}>
                  {command.desc}
                </span>
              </div>
            </button>
          );
        })}

        {filteredCommands.length === 0 ? (
          <div className="px-3 py-4 text-center text-[12px] text-[var(--text-secondary,#6b7280)]">
            No results for "{slashState.query}"
          </div>
        ) : null}
      </div>
    </LiquidContainer>
  ) : null;

  return (
    <div ref={rootRef} className={cn('relative flex h-full min-h-0 w-full min-w-0 flex-col', className)}>
      <EditorContent editor={editor} className="min-h-0 min-w-0 w-full flex-1 overflow-hidden" />
      <EditorTableControls editor={editor} rootRef={rootRef} />

      <AnimatePresence>{slashMenu}</AnimatePresence>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 5px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: var(--surface-border); border-radius: 999px; }
        .document-editor-prosemirror {
          outline: none !important;
          width: 100%;
          min-width: 0;
          word-break: normal;
          overflow-wrap: break-word;
          white-space: pre-wrap;
          padding: 0 0 8rem;
        }
        .document-editor-prosemirror > *:first-child {
          margin-top: 0;
        }
        .document-editor-prosemirror p.is-editor-empty:first-child::before {
          content: attr(data-placeholder);
          float: left;
          color: var(--document-text-secondary);
          pointer-events: none;
          height: 0;
          opacity: 0.72;
        }
        .document-editor-prosemirror h1 {
          margin: 2rem 0 0.85rem;
          font-size: 2.3rem;
          line-height: 1.1;
          letter-spacing: -0.04em;
          font-weight: 850;
        }
        .document-editor-prosemirror h2 {
          margin: 1.7rem 0 0.75rem;
          font-size: 1.65rem;
          line-height: 1.2;
          letter-spacing: -0.03em;
          font-weight: 780;
        }
        .document-editor-prosemirror h3 {
          margin: 1.45rem 0 0.6rem;
          font-size: 1.18rem;
          line-height: 1.3;
          letter-spacing: -0.02em;
          font-weight: 760;
          color: var(--document-text-secondary);
        }
        .document-editor-prosemirror p,
        .document-editor-prosemirror ul,
        .document-editor-prosemirror ol,
        .document-editor-prosemirror blockquote,
        .document-editor-prosemirror pre,
        .document-editor-prosemirror hr {
          margin: 0.95rem 0;
        }
        .document-editor-prosemirror ul,
        .document-editor-prosemirror ol {
          padding-left: 1.5rem;
          list-style-position: outside;
        }
        .document-editor-prosemirror ul {
          list-style: disc;
        }
        .document-editor-prosemirror ol {
          list-style: decimal;
        }
        .document-editor-prosemirror li p {
          margin: 0;
        }
        .document-editor-prosemirror li + li {
          margin-top: 0.35rem;
        }
        .document-editor-prosemirror blockquote {
          border-left: 3px solid rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.55);
          padding: 0.15rem 0 0.15rem 1rem;
          color: var(--document-text-secondary);
          font-style: italic;
        }
        .document-editor-prosemirror code {
          border-radius: 8px;
          border: 1px solid var(--document-code-border);
          background: var(--document-code-inline-bg);
          padding: 0.14em 0.42em;
          font-size: 0.88em;
          color: var(--document-text-primary);
          font-family: 'JetBrains Mono', 'Fira Code', monospace;
        }
        .document-editor-prosemirror pre {
          overflow-x: auto;
          border-radius: 8px;
          border: 1px solid var(--document-code-border);
          background: var(--document-code-block-bg);
          color: var(--document-text-primary);
          padding: 1rem;
          line-height: 1.5;
          white-space: pre;
          font-family: 'JetBrains Mono', 'Fira Code', monospace;
          tab-size: 2;
        }
        .document-editor-prosemirror pre code {
          background: none;
          border: none;
          color: inherit;
          padding: 0;
          font-size: 0.85em;
        }
        .document-editor-prosemirror hr {
          border: none;
          border-top: 1px solid rgba(255,255,255,0.1);
        }
        .document-editor-prosemirror .tableWrapper {
          margin: 1.1rem 0;
          overflow-x: visible;
        }
        .document-editor-prosemirror table {
          width: 100%;
          border-collapse: separate;
          border-spacing: 0;
          table-layout: fixed;
          border-radius: 8px;
          overflow: hidden;
          background: var(--surface-1);
        }
        .document-editor-prosemirror td,
        .document-editor-prosemirror th {
          min-width: 52px;
          border-right: 1px solid var(--surface-border);
          border-bottom: 1px solid var(--surface-border);
          border-left: none;
          border-top: none;
          padding: 0.45rem 0.55rem;
          vertical-align: top;
          position: relative;
        }
        .document-editor-prosemirror td:first-child,
        .document-editor-prosemirror th:first-child {
          border-left: 1px solid var(--surface-border);
        }
        .document-editor-prosemirror tr:first-child td,
        .document-editor-prosemirror tr:first-child th {
          border-top: 1px solid var(--surface-border);
        }
        .document-editor-prosemirror tr:first-child th:first-child,
        .document-editor-prosemirror tr:first-child td:first-child {
          border-top-left-radius: 8px;
        }
        .document-editor-prosemirror tr:first-child th:last-child,
        .document-editor-prosemirror tr:first-child td:last-child {
          border-top-right-radius: 8px;
        }
        .document-editor-prosemirror tr:last-child td:first-child,
        .document-editor-prosemirror tr:last-child th:first-child {
          border-bottom-left-radius: 8px;
        }
        .document-editor-prosemirror tr:last-child td:last-child,
        .document-editor-prosemirror tr:last-child th:last-child {
          border-bottom-right-radius: 8px;
        }
        .document-editor-prosemirror th {
          background: var(--surface-2);
          font-weight: 600;
          text-align: left;
        }
        .document-editor-prosemirror .selectedCell {
          position: relative;
        }
        .document-editor-prosemirror .selectedCell::after {
          content: '';
          position: absolute;
          inset: 0;
          background: color-mix(in srgb, rgb(var(--accent-r), var(--accent-g), var(--accent-b)) 15%, transparent);
          pointer-events: none;
          z-index: 1;
        }
      `}</style>
    </div>
  );
};
