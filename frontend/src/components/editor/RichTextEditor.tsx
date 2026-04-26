import React, { useEffect, useRef, useState } from 'react';
import {
  EditorContent,
  NodeViewContent,
  type NodeViewProps,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type Editor,
  type Range,
} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { AnimatePresence } from 'framer-motion';
import { ChevronDown, Code, Heading1, Heading2, Heading3, Minus, Quote, Search, Type } from 'lucide-react';
import { all, createLowlight } from 'lowlight';
import { LiquidContainer } from '../ui/LiquidContainer';
import { cn } from '../../lib/utils';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../../features/workspace/workspaceKeyboardNavigation';

interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

const SLASH_COMMANDS = [
  { id: 'p', label: 'Text', desc: 'Write plain text', icon: Type, action: (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range).setNode('paragraph').run() },
  { id: 'h1', label: 'Title1', desc: 'Large header', icon: Heading1, action: (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range).setHeading({ level: 1 }).run() },
  { id: 'h2', label: 'Title2', desc: 'Medium header', icon: Heading2, action: (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range).setHeading({ level: 2 }).run() },
  { id: 'h3', label: 'Title3', desc: 'Small header', icon: Heading3, action: (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range).setHeading({ level: 3 }).run() },
  { id: 'code', label: 'Code', desc: 'Code block', icon: Code, action: (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range).setCodeBlock().run() },
  { id: 'quote', label: 'Quote', desc: 'Quote block', icon: Quote, action: (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range).setBlockquote().run() },
  { id: 'divider', label: 'Divider', desc: 'Horizontal line', icon: Minus, action: (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range).setHorizontalRule().run() },
];

const lowlight = createLowlight(all);

const normalizeText = (text: string) => (
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
);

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
}) => {
  const [slashState, setSlashState] = useState({ isOpen: false, query: '', range: { from: 0, to: 0 } });
  const [selectedIndex, setSelectedIndex] = useState(0);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const slashQueryRef = useRef('');

  const filteredCommands = SLASH_COMMANDS.filter((command) => {
    const normalizedQuery = normalizeText(slashState.query);
    if (!normalizedQuery) {
      return true;
    }

    const labelWords = normalizeText(command.label).split(/\s+/);
    const descWords = normalizeText(command.desc).split(/\s+/);

    return labelWords.some((word) => word.startsWith(normalizedQuery))
      || descWords.some((word) => word.startsWith(normalizedQuery));
  });

  useEffect(() => {
    if (slashState.isOpen && itemRefs.current[selectedIndex]) {
      itemRefs.current[selectedIndex]?.scrollIntoView({
        block: 'nearest',
        behavior: 'auto',
      });
    }
  }, [selectedIndex, slashState.isOpen]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        codeBlock: false,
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
              filteredCommands[selectedIndex].action(editor!, slashState.range);
              setSlashState({ isOpen: false, query: '', range: { from: 0, to: 0 } });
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
      const match = lineText.match(/(?:^|\s)\/([a-zA-Z0-9áéíóúÁÉÍÓÚñÑ]*)$/);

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
      onChange(currentEditor.getHTML());
    },
  });

  useEffect(() => {
    if (editor && value !== editor.getHTML()) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

  if (!editor) {
    return null;
  }

  return (
    <div className={cn('relative flex h-full min-h-0 w-full min-w-0 flex-col', className)}>
      <EditorContent editor={editor} className="min-h-0 min-w-0 flex-1 overflow-hidden" />

      <AnimatePresence>
        {slashState.isOpen ? (
          <LiquidContainer
            as="div"
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className="absolute bottom-4 left-4 right-4 z-50 flex flex-col overflow-hidden rounded-2xl shadow-2xl"
            style={{
              background: 'var(--surface-3)',
              borderColor: 'var(--surface-border)',
            }}
          >
            <div
              className="flex items-center gap-2 border-b px-3 py-2.5"
              style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
            >
              <Search size={14} className="text-[var(--text-secondary)] opacity-70" />
              <span className="text-[12px] font-medium text-[var(--text-primary)]">
                {slashState.query ? `Searching: ${slashState.query}` : 'Commands'}
              </span>
            </div>

            <div
              ref={scrollContainerRef}
              className="custom-scrollbar flex max-h-[180px] flex-col overflow-y-auto p-1.5 scroll-smooth"
            >
              {filteredCommands.length > 0 ? (
                filteredCommands.map((command, index) => {
                  const Icon = command.icon;
                  const isSelected = index === selectedIndex;

                  return (
                    <button
                      key={command.id}
                      ref={(element) => { itemRefs.current[index] = element; }}
                      onClick={() => {
                        command.action(editor, slashState.range);
                        setSlashState({ isOpen: false, query: '', range: { from: 0, to: 0 } });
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
                        <Icon size={16} strokeWidth={isSelected ? 2.5 : 2} />
                      </div>
                      <div className="flex flex-col">
                        <span
                          className="text-[13px] font-bold"
                          style={{ color: isSelected ? 'var(--text-primary)' : 'var(--text-primary)' }}
                        >
                          {command.label}
                        </span>
                        <span
                          className="text-[10px] leading-tight opacity-80"
                          style={{ color: isSelected ? 'var(--text-secondary)' : 'var(--text-secondary)' }}
                        >
                          {command.desc}
                        </span>
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="px-3 py-4 text-center text-[12px] text-[var(--text-secondary)]">
                  No results for "{slashState.query}"
                </div>
              )}
            </div>
          </LiquidContainer>
        ) : null}
      </AnimatePresence>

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
