import type { AnyExtension } from '@tiptap/core';
import type { Editor, Range } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { Table } from '@tiptap/extension-table';
import { TableCell } from '@tiptap/extension-table-cell';
import { TableHeader } from '@tiptap/extension-table-header';
import { TableRow } from '@tiptap/extension-table-row';
import type { EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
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
import { ReactNodeViewRenderer } from '@tiptap/react';
import { CodeBlockNodeView } from './CodeBlockNodeView';

export type BaseSlashCommandDefinition = {
  id: string;
  label: string;
  desc: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  action: (editor: Editor, range: Range) => void;
};

type CreateBaseEditorExtensionsOptions = {
  placeholder: string;
  extraExtensions?: AnyExtension[];
};

type FloatingMenuPositionOptions = {
  root: HTMLDivElement | null;
  domRect: DOMRect;
  menuWidth?: number;
  verticalOffset?: number;
};

type SharedProseTheme = {
  textColorVar: string;
  placeholderColorVar: string;
  inlineCodeBackground: string;
  blockCodeBackground: string;
  codeBorder: string;
  tableBackground: string;
  tableHeaderBackground: string;
  tableBorder: string;
  selectedCellBackground: string;
  hrBorder: string;
};

type SharedProseBlockquoteTheme = {
  border: string;
  background?: string;
  textColorVar: string;
  padding: string;
  borderRadius?: string;
  fontStyle?: string;
};

type SharedProseStyleOptions = {
  rootSelector: string;
  rootRules: string;
  firstChildRules?: string;
  emptyPlaceholderRules?: string;
  headingRules: {
    h1: string;
    h2: string;
    h3: string;
  };
  spacingRules: string;
  listRules: string;
  blockquote: SharedProseBlockquoteTheme;
  theme: SharedProseTheme;
  extra?: string;
};

const lowlight = createLowlight(all);

export const BASE_EDITOR_SLASH_COMMANDS: BaseSlashCommandDefinition[] = [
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

export const SLASH_MENU_VERTICAL_OFFSET = 980;

export const normalizeEditorSearchText = (text: string) => (
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
);

export const filterSlashCommands = <T extends Pick<BaseSlashCommandDefinition, 'label' | 'desc'>>(
  commands: T[],
  query: string,
) => {
  const normalizedQuery = normalizeEditorSearchText(query);
  if (!normalizedQuery) {
    return commands;
  }

  return commands.filter((command) => (
    normalizeEditorSearchText(`${command.label} ${command.desc}`).includes(normalizedQuery)
  ));
};

export const createBaseEditorExtensions = ({
  placeholder,
  extraExtensions = [],
}: CreateBaseEditorExtensionsOptions): AnyExtension[] => [
  StarterKit.configure({
    codeBlock: false,
  }),
  ...extraExtensions,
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
];

export const getSlashTriggerMatch = (state: EditorState) => {
  const { selection } = state;
  const { $head } = selection;

  if (!selection.empty) {
    return null;
  }

  const lineText = $head.parent.textBetween(0, $head.parentOffset, undefined, '\ufffc');
  const match = lineText.match(/(?:^|\s)\/([a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_-]*)$/);

  if (!match) {
    return null;
  }

  const query = match[1];
  return {
    query,
    range: {
      from: $head.pos - query.length - 1,
      to: $head.pos,
    },
  };
};

export const shouldIndentCodeBlockWithTab = (view: EditorView, event: KeyboardEvent) => {
  if (event.key !== 'Tab') {
    return false;
  }

  const { state } = view;
  const { selection } = state;
  const { $from } = selection;
  return $from.node(-1).type.name === 'codeBlock' || $from.parent.type.name === 'codeBlock';
};

export const getDOMRangeRect = (editorInstance: Editor, from: number, to: number): DOMRect | null => {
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
};

export const getFloatingMenuPosition = ({
  root,
  domRect,
  menuWidth = 360,
  verticalOffset = SLASH_MENU_VERTICAL_OFFSET,
}: FloatingMenuPositionOptions) => {
  if (!root) {
    return null;
  }

  const rootRect = root.getBoundingClientRect();
  const scaleX = rootRect.width > 0 ? rootRect.width / root.offsetWidth : 1;
  const scaleY = rootRect.height > 0 ? rootRect.height / root.offsetHeight : 1;
  const resolvedMenuWidth = Math.min(menuWidth, Math.max(root.offsetWidth - 24, 280));
  const left = (domRect.left - rootRect.left) / scaleX;
  const top = (domRect.bottom - rootRect.top) / scaleY + 8;

  return {
    top: Math.max(12, top - verticalOffset),
    left: Math.max(12, Math.min(left, root.offsetWidth - resolvedMenuWidth - 12)),
  };
};

export const buildSharedProseStyles = ({
  rootSelector,
  rootRules,
  firstChildRules,
  emptyPlaceholderRules,
  headingRules,
  spacingRules,
  listRules,
  blockquote,
  theme,
  extra,
}: SharedProseStyleOptions) => `
  ${rootSelector} {
    ${rootRules}
  }
  ${firstChildRules ? `${rootSelector} > *:first-child { ${firstChildRules} }` : ''}
  ${emptyPlaceholderRules ? `${rootSelector} p.is-editor-empty:first-child::before { ${emptyPlaceholderRules} }` : ''}
  ${rootSelector} h1 { ${headingRules.h1} }
  ${rootSelector} h2 { ${headingRules.h2} }
  ${rootSelector} h3 { ${headingRules.h3} }
  ${rootSelector} p,
  ${rootSelector} ul,
  ${rootSelector} ol,
  ${rootSelector} blockquote,
  ${rootSelector} pre,
  ${rootSelector} hr {
    ${spacingRules}
  }
  ${rootSelector} ul,
  ${rootSelector} ol {
    ${listRules}
  }
  ${rootSelector} ul { list-style: disc; }
  ${rootSelector} ol { list-style: decimal; }
  ${rootSelector} li p { margin: 0; }
  ${rootSelector} li + li { margin-top: 0.35rem; }
  ${rootSelector} blockquote {
    border-left: ${blockquote.border};
    ${blockquote.background ? `background: ${blockquote.background};` : ''}
    padding: ${blockquote.padding};
    ${blockquote.borderRadius ? `border-radius: ${blockquote.borderRadius};` : ''}
    color: var(${blockquote.textColorVar});
    ${blockquote.fontStyle ? `font-style: ${blockquote.fontStyle};` : ''}
  }
  ${rootSelector} code {
    border-radius: 8px;
    border: 1px solid ${theme.codeBorder};
    background: ${theme.inlineCodeBackground};
    padding: 0.14em 0.42em;
    font-size: 0.88em;
    color: var(${theme.textColorVar});
    font-family: 'JetBrains Mono', 'Fira Code', monospace;
  }
  ${rootSelector} pre {
    overflow-x: auto;
    border-radius: 8px;
    border: 1px solid ${theme.codeBorder};
    background: ${theme.blockCodeBackground};
    color: var(${theme.textColorVar});
    padding: 1rem;
    line-height: 1.5;
    white-space: pre;
    font-family: 'JetBrains Mono', 'Fira Code', monospace;
    tab-size: 2;
  }
  ${rootSelector} pre code {
    background: none;
    border: none;
    color: inherit;
    padding: 0;
    font-size: 0.85em;
  }
  ${rootSelector} hr {
    border: none;
    border-top: ${theme.hrBorder};
  }
  ${rootSelector} .tableWrapper {
    margin: 1.1rem 0;
    overflow-x: visible;
  }
  ${rootSelector} table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    table-layout: fixed;
    border-radius: 8px;
    overflow: hidden;
    background: ${theme.tableBackground};
  }
  ${rootSelector} td,
  ${rootSelector} th {
    min-width: 52px;
    border-right: 1px solid ${theme.tableBorder};
    border-bottom: 1px solid ${theme.tableBorder};
    border-left: none;
    border-top: none;
    padding: 0.45rem 0.55rem;
    vertical-align: top;
    position: relative;
  }
  ${rootSelector} td:first-child,
  ${rootSelector} th:first-child {
    border-left: 1px solid ${theme.tableBorder};
  }
  ${rootSelector} tr:first-child td,
  ${rootSelector} tr:first-child th {
    border-top: 1px solid ${theme.tableBorder};
  }
  ${rootSelector} tr:first-child th:first-child,
  ${rootSelector} tr:first-child td:first-child {
    border-top-left-radius: 8px;
  }
  ${rootSelector} tr:first-child th:last-child,
  ${rootSelector} tr:first-child td:last-child {
    border-top-right-radius: 8px;
  }
  ${rootSelector} tr:last-child td:first-child,
  ${rootSelector} tr:last-child th:first-child {
    border-bottom-left-radius: 8px;
  }
  ${rootSelector} tr:last-child td:last-child,
  ${rootSelector} tr:last-child th:last-child {
    border-bottom-right-radius: 8px;
  }
  ${rootSelector} th {
    background: ${theme.tableHeaderBackground};
    font-weight: 700;
    text-align: left;
  }
  ${rootSelector} .selectedCell {
    position: relative;
  }
  ${rootSelector} .selectedCell::after {
    content: '';
    position: absolute;
    inset: 0;
    background: ${theme.selectedCellBackground};
    pointer-events: none;
    z-index: 1;
  }
  ${extra ?? ''}
`;
