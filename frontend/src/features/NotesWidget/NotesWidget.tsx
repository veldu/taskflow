// Ruta: /frontend/src/features/widgets/NotesWidget.tsx

import React, { useState, useEffect, useRef } from 'react';
import { useEditor, EditorContent, type Editor, type Range } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import { AnimatePresence } from 'framer-motion';
import { Heading1, Heading2, Heading3, Code, Quote, Minus, Type, Search, ChevronDown } from 'lucide-react';
import { LiquidContainer } from '../../components/ui/LiquidContainer';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { all, createLowlight } from 'lowlight';

interface NotesWidgetProps {
  widgetId: string;
  content: string;
  onContentChange: (newContent: string) => void;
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

const normalizeText = (text: string) => {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
};

const lowlight = createLowlight(all);

import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';

const CodeBlockComponent = ({ node: { attrs: { language } }, updateAttributes, extension }: any) => {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [search, setSearch] = useState('');
  const languages = extension.options.lowlight.listLanguages();

  const filteredLanguages = languages.filter((lang: string) =>
    lang.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <NodeViewWrapper className="code-block-container group relative my-6">
      {/* SELECTOR PERSONALIZADO */}
      <div className="absolute right-3 top-3 z-50" contentEditable={false}>
        <button
          onClick={() => setIsDropdownOpen(!isDropdownOpen)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#24283b] border border-white/10 hover:bg-[#2f334d] transition-all shadow-lg text-[11px] font-bold uppercase text-[#a9b1d6]"
        >
          {language || 'Auto'}
          <ChevronDown size={12} className={`transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
        </button>

        <AnimatePresence>
          {isDropdownOpen && (
            <div className="absolute right-0 mt-2 w-48 rounded-xl bg-[#1f2335] border border-white/10 shadow-2xl overflow-hidden flex flex-col origin-top-right">
              {/* BUSCADOR */}
              <div className="p-2 border-b border-white/5 bg-black/20">
                <input
                  autoFocus
                  type="text"
                  placeholder="Buscar lenguaje..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full bg-[#1a1b26] text-[12px] px-2 py-1.5 rounded-md outline-none text-white placeholder:text-white/20 border border-white/5"
                />
              </div>

              {/* LISTA DE LENGUAJES (CON SCROLL LIMITADO) */}
              <div className="max-h-[200px] overflow-y-auto custom-scrollbar p-1">
                <button
                  onClick={() => { updateAttributes({ language: null }); setIsDropdownOpen(false); }}
                  className="w-full text-left px-3 py-2 text-[11px] hover:bg-white/5 rounded-lg text-[#a9b1d6] uppercase font-bold"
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
                    className={`w-full text-left px-3 py-2 text-[11px] hover:bg-white/10 rounded-lg transition-colors ${language === lang ? 'text-white bg-white/5' : 'text-[#a9b1d6]'
                      }`}
                  >
                    {lang}
                  </button>
                ))}
                {filteredLanguages.length === 0 && (
                  <div className="p-3 text-[10px] text-white/30 text-center italic">No results</div>
                )}
              </div>
            </div>
          )}
        </AnimatePresence>
      </div>

      <pre className="pt-14 p-4 rounded-xl bg-[#1a1b26] font-mono text-sm overflow-x-auto shadow-inner border border-white/5 min-h-[100px]">
        <NodeViewContent as="div" className="font-mono whitespace-pre" />
      </pre>

      {/* Cerramos el dropdown si se hace click fuera (opcional pero recomendado) */}
      {isDropdownOpen && (
        <div className="fixed inset-0 z-40" onClick={() => setIsDropdownOpen(false)} />
      )}
    </NodeViewWrapper>
  );
};

export const NotesWidget: React.FC<NotesWidgetProps> = ({ widgetId, content, onContentChange }) => {
  void widgetId;
  const [slashState, setSlashState] = useState({ isOpen: false, query: '', range: { from: 0, to: 0 } });
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Referencias para el scroll automático
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const filteredCommands = SLASH_COMMANDS.filter(cmd => {
    const normalizedQuery = normalizeText(slashState.query);
    if (!normalizedQuery) return true;

    // Tanto para el label como para la descripción, exigimos que alguna
    // de las palabras EMPIECE por la búsqueda.
    const labelWords = normalizeText(cmd.label).split(/\s+/);
    const descWords = normalizeText(cmd.desc).split(/\s+/);

    const matchLabel = labelWords.some(word => word.startsWith(normalizedQuery));
    const matchDesc = descWords.some(word => word.startsWith(normalizedQuery));

    return matchLabel || matchDesc;
  });

  // Reiniciar el índice cuando cambia la búsqueda
  useEffect(() => { setSelectedIndex(0); }, [slashState.query]);

  // SCROLL AUTOMÁTICO: Nos aseguramos de que el elemento seleccionado siempre esté visible
  useEffect(() => {
    if (slashState.isOpen && itemRefs.current[selectedIndex]) {
      itemRefs.current[selectedIndex]?.scrollIntoView({
        block: 'nearest', // 'nearest' solo hace scroll si está fuera de la vista
        behavior: 'auto'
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
      Placeholder.configure({ placeholder: "Write '/' to see commands..." }),
    ],
    content: content,
    editorProps: {
      attributes: {
        class: 'prose prose-sm prose-invert focus:outline-none w-full max-w-none text-[14px] leading-relaxed text-[var(--text-primary)] custom-scrollbar p-2 h-full overflow-y-auto',
      },
      handleKeyDown: (view, event) => {
        // Lógica para insertar espacios al pulsar Tab dentro de un bloque de código
        if (event.key === 'Tab') {
          const { state } = view;
          const { selection } = state;
          const { $from } = selection;

          // Verificamos si estamos dentro de un bloque de código
          // Buscamos en el nodo actual o en el padre inmediato
          const isCodeBlock = $from.node(-1).type.name === 'codeBlock' || $from.parent.type.name === 'codeBlock';

          if (isCodeBlock) {
            event.preventDefault();
            // Insertamos los 2 espacios
            view.dispatch(state.tr.insertText('  '));
            return true;
          }
        }
        // 2. LÓGICA DEL MENÚ SLASH (Solo si está abierto)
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
    onTransaction: ({ editor }) => {
      const { state } = editor;
      const { selection } = state;
      const { $head } = selection;

      if (!selection.empty) {
        setSlashState(prev => prev.isOpen ? { ...prev, isOpen: false } : prev);
        return;
      }

      const lineText = $head.parent.textBetween(0, $head.parentOffset, undefined, '\ufffc');
      const match = lineText.match(/(?:^|\s)\/([a-zA-Z0-9áéíóúÁÉÍÓÚñÑ]*)$/);

      if (match) {
        const query = match[1];
        const from = $head.pos - query.length - 1;
        const to = $head.pos;
        setSlashState({ isOpen: true, query, range: { from, to } });
      } else {
        setSlashState(prev => prev.isOpen ? { ...prev, isOpen: false } : prev);
      }
    },
    onUpdate: ({ editor }) => {
      onContentChange(editor.getHTML());
    },
  });

  useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      editor.commands.setContent(content, { emitUpdate: false });
    }
  }, [content, editor]);

  if (!editor) return null;

  return (
    <div className="h-full w-full flex flex-col relative">
      <EditorContent editor={editor} className="flex-1 overflow-hidden" />

      <AnimatePresence>
        {slashState.isOpen && (
          <LiquidContainer
            as="div"
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className="absolute bottom-4 left-4 right-4 z-50 rounded-2xl overflow-hidden flex flex-col shadow-2xl !bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.9)]"
          >
            <div className="flex items-center gap-2 px-3 py-2.5 border-b border-[var(--text-primary)] border-opacity-10 bg-black/5">
              <Search size={14} className="text-[var(--text-secondary)] opacity-70" />
              <span className="text-[12px] font-medium text-[var(--text-primary)]">
                {slashState.query ? `Searching: ${slashState.query}` : 'Commands'}
              </span>
            </div>

            <div
              ref={scrollContainerRef}
              className="flex flex-col max-h-[180px] overflow-y-auto custom-scrollbar p-1.5 scroll-smooth"
            >
              {filteredCommands.length > 0 ? (
                filteredCommands.map((cmd, index) => {
                  const Icon = cmd.icon;
                  const isSelected = index === selectedIndex;
                  return (
                    <button
                      key={cmd.id}
                      ref={(el) => { itemRefs.current[index] = el; }}
                      onClick={() => {
                        cmd.action(editor, slashState.range);
                        setSlashState({ isOpen: false, query: '', range: { from: 0, to: 0 } });
                        editor.commands.focus();
                      }}
                      // 1. SOLUCIÓN DOBLE HOVER: Usamos onPointerMove y verificamos movimiento real
                      onPointerMove={(e) => {
                        if (e.movementX !== 0 || e.movementY !== 0) {
                          setSelectedIndex(index);
                        }
                      }}
                      style={isSelected ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary, #ffffff)' } : {}}
                      className={`
                        flex items-center gap-3 px-3 py-2 rounded-xl transition-all text-left
                        ${isSelected ? 'shadow-md transform scale-[1.01]' : 'text-[var(--text-primary)] opacity-80'}
                      `}
                    >
                      <div className={`p-1.5 rounded-lg flex items-center justify-center ${isSelected ? 'bg-black/20 text-current' : 'bg-black/5 text-[var(--text-primary)]'}`}>
                        <Icon size={16} strokeWidth={isSelected ? 2.5 : 2} />
                      </div>
                      <div className="flex flex-col">
                        <span className={`text-[13px] font-bold`} style={{ color: isSelected ? 'var(--bg-primary, #ffffff)' : 'var(--text-primary)' }}>
                          {cmd.label}
                        </span>
                        <span className="text-[10px] opacity-80 leading-tight" style={{ color: isSelected ? 'var(--bg-primary, #ffffff)' : 'var(--text-secondary)' }}>
                          {cmd.desc}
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
        )}
      </AnimatePresence>

      <style>{`
        /* Tus estilos actuales */
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(var(--theme-r),var(--theme-g),var(--theme-b), 0.3); border-radius: 10px; }
        .ProseMirror { outline: none !important; padding-bottom: 2rem; }
        .ProseMirror p.is-editor-empty:first-child::before { content: attr(data-placeholder); float: left; color: rgba(var(--text-secondary-rgb), 0.5); pointer-events: none; height: 0; font-style: italic; }
        .ProseMirror h1 { font-size: 1.6rem; font-weight: 800; margin-top: 0.8em; margin-bottom: 0.4em; line-height: 1.2; letter-spacing: -0.02em; }
        .ProseMirror h2 { font-size: 1.3rem; font-weight: 700; margin-top: 0.8em; margin-bottom: 0.4em; }
        .ProseMirror h3 { font-size: 1.1rem; font-weight: 600; margin-top: 0.8em; margin-bottom: 0.4em; color: var(--text-secondary); }
        .ProseMirror blockquote {
            border-left: 4px solid var(--text-primary);
            background: color-mix(in srgb, var(--text-primary) 4%, transparent);
            padding: 0.75rem 1.2rem;
            margin: 1.5rem 0;
            border-radius: 0 12px 12px 0;
            font-style: italic;
            color: var(--text-primary);
            opacity: 0.9;
        }
        .ProseMirror code { background: rgba(0,0,0,0.15); padding: 0.2em 0.4em; border-radius: 6px; font-family: monospace; font-size: 0.9em; border: 1px solid rgba(255,255,255,0.1); }
        .ProseMirror pre {
            background: #1a1b26;
            color: #a9b1d6;
            padding: 1rem;
            border-radius: 8px;
            margin: 1em 0;
            font-family: 'JetBrains Mono', 'Fira Code', monospace;
            tab-size: 2;           /* Tamaño del tabulador */
            white-space: pre;      /* Respeta espacios y tabs exactamente (fundamental) */
            overflow-x: auto;      /* Si la línea es muy larga, aparece scroll horizontal interno */
            
            line-height: 1.5;
        }

        /* Tokens de Highlight.js (Los colores que pusimos antes) */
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
            background: rgba(255, 255, 255, 0.05);
            backdrop-blur: md;
            border: 1px solid rgba(255, 255, 255, 0.1);
            color: #a9b1d6;
            font-size: 10px;
            text-transform: uppercase;
            padding: 2px 6px;
            border-radius: 4px;
            outline: none;
            cursor: pointer;
            appearance: none;
        }

        .code-block select:hover {
            background: rgba(255, 255, 255, 0.1);
        }
        .ProseMirror hr {
            border: none;
            border-top: 2px solid color-mix(in srgb, var(--text-primary) 20%, transparent);
            margin: 2rem 0;
            cursor: default;
            transition: all 0.2s ease;
        }

        /* Cuando está seleccionado en el editor */
        .ProseMirror hr.ProseMirror-selectednode {
            border-top-color: var(--text-primary);
            outline: none;
            box-shadow: 0 0 8px color-mix(in srgb, var(--text-primary) 20%, transparent);
        }
      `}</style>
    </div>
  );
};
