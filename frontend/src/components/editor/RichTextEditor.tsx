import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EditorContent,
  useEditor,
  type Editor,
} from '@tiptap/react';
import { AnimatePresence } from 'framer-motion';
import {
  Link2,
  Search,
} from 'lucide-react';
import { LiquidContainer } from '../ui/LiquidContainer';
import { cn } from '../../lib/utils';
import { WorkspaceEntityResultList } from '../../features/workspaceSearch/WorkspaceEntityResultList';
import { useWorkspaceEntitySearch } from '../../features/workspaceSearch/useWorkspaceEntitySearch';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../../features/workspace/workspaceKeyboardNavigation';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { InternalReferenceChipPayload } from '../../types/internalReference';
import { EditorTableControls } from './EditorTableControls';
import { InternalReferenceChipExtension } from './InternalReferenceChipExtension';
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
  editable?: boolean;
}

type SlashCommand = {
  id: string;
  label: string;
  desc: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  action: () => void;
};

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  placeholder = "Write '/' to see commands...",
  className,
  onBeforeNavigateToReference,
  editable = true,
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
    editable,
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
      label: 'Link item',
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
    editor?.setEditable(editable);
  }, [editable, editor]);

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
