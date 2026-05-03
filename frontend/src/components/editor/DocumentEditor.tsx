import React, { useCallback, useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { AnimatePresence } from 'framer-motion';
import { LiquidContainer } from '../ui/LiquidContainer';
import { cn } from '../../lib/utils';
import type { DocumentContent } from '../../lib/document';
import { areDocumentContentsEqual, normalizeDocumentContent } from '../../lib/document';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../../features/workspace/workspaceKeyboardNavigation';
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

interface DocumentEditorProps {
  value: DocumentContent;
  onChange: (value: DocumentContent) => void;
  placeholder?: string;
  className?: string;
}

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

  const closeSlashMenu = () => {
    setSlashState({ isOpen: false, query: '', range: { from: 0, to: 0 } });
    slashQueryRef.current = '';
  };

  const editor = useEditor({
    extensions: [
      ...createBaseEditorExtensions({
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

        if (shouldIndentCodeBlockWithTab(view, event)) {
          event.preventDefault();
          view.dispatch(view.state.tr.insertText('  '));
          return true;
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
      onChange(normalizeDocumentContent(currentEditor.getJSON() as DocumentContent));
    },
  });

  const filteredCommands = filterSlashCommands(BASE_EDITOR_SLASH_COMMANDS, slashState.query);

  useEffect(() => {
    if (!editor || editor.isFocused) {
      return;
    }

    if (!areDocumentContentsEqual(editor.getJSON() as DocumentContent, value)) {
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
        ${buildSharedProseStyles({
          rootSelector: '.document-editor-prosemirror',
          rootRules: `
            outline: none !important;
            width: 100%;
            min-width: 0;
            word-break: normal;
            overflow-wrap: break-word;
            white-space: pre-wrap;
            padding: 0 0 8rem;
          `,
          firstChildRules: 'margin-top: 0;',
          emptyPlaceholderRules: `
            content: attr(data-placeholder);
            float: left;
            color: var(--document-text-secondary);
            pointer-events: none;
            height: 0;
            opacity: 0.72;
          `,
          headingRules: {
            h1: 'margin: 2rem 0 0.85rem; font-size: 2.3rem; line-height: 1.1; letter-spacing: -0.04em; font-weight: 850;',
            h2: 'margin: 1.7rem 0 0.75rem; font-size: 1.65rem; line-height: 1.2; letter-spacing: -0.03em; font-weight: 780;',
            h3: 'margin: 1.45rem 0 0.6rem; font-size: 1.18rem; line-height: 1.3; letter-spacing: -0.02em; font-weight: 760; color: var(--document-text-secondary);',
          },
          spacingRules: 'margin: 0.95rem 0;',
          listRules: 'padding-left: 1.5rem; list-style-position: outside;',
          blockquote: {
            border: '3px solid rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.55)',
            textColorVar: '--document-text-secondary',
            padding: '0.15rem 0 0.15rem 1rem',
            fontStyle: 'italic',
          },
          theme: {
            textColorVar: '--document-text-primary',
            placeholderColorVar: '--document-text-secondary',
            inlineCodeBackground: 'var(--document-code-inline-bg)',
            blockCodeBackground: 'var(--document-code-block-bg)',
            codeBorder: 'var(--document-code-border)',
            tableBackground: 'var(--surface-1)',
            tableHeaderBackground: 'var(--surface-2)',
            tableBorder: 'var(--surface-border)',
            selectedCellBackground: 'color-mix(in srgb, rgb(var(--accent-r), var(--accent-g), var(--accent-b)) 15%, transparent)',
            hrBorder: '1px solid rgba(255,255,255,0.1)',
          },
        })}
      `}</style>
    </div>
  );
};
