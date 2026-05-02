import React, { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor, type Range } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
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
  Type,
} from 'lucide-react';
import { LiquidContainer } from '../ui/LiquidContainer';
import { cn } from '../../lib/utils';
import type { DocumentContent } from '../../lib/document';
import { normalizeDocumentContent } from '../../lib/document';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../../features/workspace/workspaceKeyboardNavigation';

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
    id: 'divider',
    label: 'Divider',
    desc: 'Horizontal rule',
    icon: Minus,
    action: (editor, range) => editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
  },
];

const normalizeText = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const DocumentEditor: React.FC<DocumentEditorProps> = ({
  value,
  onChange,
  placeholder = "Write '/' for document blocks...",
  className,
}) => {
  const [slashState, setSlashState] = useState({ isOpen: false, query: '', range: { from: 0, to: 0 } });
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [slashMenuPosition, setSlashMenuPosition] = useState({ top: 0, left: 0 });
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const slashQueryRef = useRef('');
  const rootRef = useRef<HTMLDivElement | null>(null);

  const closeSlashMenu = () => {
    setSlashState({ isOpen: false, query: '', range: { from: 0, to: 0 } });
    slashQueryRef.current = '';
  };

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        codeBlock: false,
      }),
      CodeBlockLowlight.configure({
        lowlight,
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    content: normalizeDocumentContent(value),
    editorProps: {
      attributes: {
        class: 'document-editor-prosemirror custom-scrollbar h-full w-full max-w-none text-[16px] leading-[1.8] text-[var(--text-primary)] focus:outline-none',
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
    if (editor && JSON.stringify(editor.getJSON()) !== JSON.stringify(normalizeDocumentContent(value))) {
      editor.commands.setContent(normalizeDocumentContent(value), { emitUpdate: false });
    }
  }, [editor, value]);

  useEffect(() => {
    if (!slashState.isOpen) {
      return;
    }

    itemRefs.current[selectedIndex]?.scrollIntoView({
      block: 'nearest',
      behavior: 'auto',
    });
  }, [selectedIndex, slashState.isOpen]);

  useEffect(() => {
    if (!editor || !slashState.isOpen || !rootRef.current) {
      return;
    }

    const updatePosition = () => {
      if (!editor || !rootRef.current) {
        return;
      }

      const rootRect = rootRef.current.getBoundingClientRect();
      const coords = editor.view.coordsAtPos(slashState.range.to);
      const estimatedMenuWidth = Math.min(360, Math.max(rootRect.width - 24, 280));
      const estimatedMenuHeight = Math.min(320, 56 + filteredCommands.length * 64);
      const horizontalPadding = 12;
      const verticalOffset = 12;

      let left = coords.left - rootRect.left;
      let top = coords.bottom - rootRect.top + verticalOffset;

      left = Math.max(horizontalPadding, Math.min(left, rootRect.width - estimatedMenuWidth - horizontalPadding));

      const maxTop = rootRect.height - estimatedMenuHeight - horizontalPadding;
      if (top > maxTop) {
        top = Math.max(horizontalPadding, coords.top - rootRect.top - estimatedMenuHeight - 10);
      }

      setSlashMenuPosition({
        top,
        left,
      });
    };

    updatePosition();

    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [editor, filteredCommands.length, slashState.isOpen, slashState.range.to]);

  if (!editor) {
    return null;
  }

  return (
    <div ref={rootRef} className={cn('relative flex h-full min-h-0 w-full min-w-0 flex-col', className)}>
      <EditorContent editor={editor} className="min-h-0 min-w-0 flex-1 overflow-hidden" />

      <AnimatePresence>
        {slashState.isOpen ? (
          <LiquidContainer
            as="div"
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.12 }}
            className="absolute z-40 flex w-[min(360px,calc(100%-24px))] flex-col overflow-hidden rounded-[22px] border shadow-[0_18px_50px_rgba(15,23,42,0.16)]"
            style={{
              top: slashMenuPosition.top,
              left: slashMenuPosition.left,
              background: 'rgba(255,255,255,0.94)',
              borderColor: 'rgba(15,23,42,0.08)',
              backdropFilter: 'blur(14px) saturate(1.08)',
              WebkitBackdropFilter: 'blur(14px) saturate(1.08)',
            }}
            {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
          >
            <div className="border-b border-[rgba(15,23,42,0.08)] px-4 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--text-secondary)]">
              {slashState.query ? `Block: ${slashState.query}` : 'Insert block'}
            </div>
            <div className="custom-scrollbar flex max-h-[260px] flex-col gap-1 overflow-y-auto p-2">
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
                    className={cn(
                      'flex items-center gap-3 rounded-2xl px-3 py-3 text-left transition-colors',
                      isSelected
                        ? 'bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[rgba(15,23,42,0.04)] hover:text-[var(--text-primary)]',
                    )}
                  >
                    <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[rgba(15,23,42,0.05)]">
                      <Icon size={16} />
                    </div>
                    <div className="flex min-w-0 flex-col">
                      <span className="text-[13px] font-semibold">{command.label}</span>
                      <span className="text-[11px] text-[var(--text-secondary)]">{command.desc}</span>
                    </div>
                  </button>
                );
              })}

              {filteredCommands.length === 0 ? (
                <div className="px-3 py-4 text-center text-[12px] text-[var(--text-secondary)]">
                  No blocks found for "{slashState.query}"
                </div>
              ) : null}
            </div>
          </LiquidContainer>
        ) : null}
      </AnimatePresence>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 5px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: var(--surface-border); border-radius: 999px; }
        .document-editor-prosemirror {
          outline: none !important;
          min-width: 0;
          word-break: break-word;
          overflow-wrap: anywhere;
          white-space: pre-wrap;
          padding: 0 0 8rem;
        }
        .document-editor-prosemirror > *:first-child {
          margin-top: 0;
        }
        .document-editor-prosemirror p.is-editor-empty:first-child::before {
          content: attr(data-placeholder);
          float: left;
          color: var(--text-secondary);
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
          color: var(--text-secondary);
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
        }
        .document-editor-prosemirror li + li {
          margin-top: 0.35rem;
        }
        .document-editor-prosemirror blockquote {
          border-left: 3px solid rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.55);
          padding: 0.15rem 0 0.15rem 1rem;
          color: var(--text-secondary);
          font-style: italic;
        }
        .document-editor-prosemirror code {
          border-radius: 8px;
          border: 1px solid rgba(255,255,255,0.08);
          background: rgba(255,255,255,0.05);
          padding: 0.14em 0.42em;
          font-size: 0.88em;
          font-family: 'JetBrains Mono', 'Fira Code', monospace;
        }
        .document-editor-prosemirror pre {
          overflow-x: auto;
          border-radius: 18px;
          border: 1px solid rgba(255,255,255,0.08);
          background: rgba(10,14,22,0.9);
          padding: 1rem 1.1rem;
          line-height: 1.6;
        }
        .document-editor-prosemirror pre code {
          background: transparent;
          border: none;
          padding: 0;
          font-size: 0.84em;
        }
        .document-editor-prosemirror hr {
          border: none;
          border-top: 1px solid rgba(255,255,255,0.1);
        }
      `}</style>
    </div>
  );
};
