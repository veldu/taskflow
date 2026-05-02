import { useCallback, useEffect, useState, type RefObject } from 'react';
import type { Editor } from '@tiptap/react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../../features/workspace/workspaceKeyboardNavigation';

interface EditorTableControlsProps {
  editor: Editor;
  rootRef: RefObject<HTMLDivElement | null>;
}

type ColInfo = { left: number; width: number };
type RowInfo = { top: number; height: number };

type TableLayout = {
  top: number;
  left: number;
  width: number;
  height: number;
  cols: ColInfo[];
  rows: RowInfo[];
};

const STRIP = 18;

function moveCursorToCell(
  editor: Editor,
  rootRef: RefObject<HTMLDivElement | null>,
  rootX: number,
  rootY: number,
) {
  const root = rootRef.current;
  if (!root) return;
  const rootRect = root.getBoundingClientRect();
  const sx = rootRect.width > 0 ? rootRect.width / root.offsetWidth : 1;
  const sy = rootRect.height > 0 ? rootRect.height / root.offsetHeight : 1;
  const pos = editor.view.posAtCoords({
    left: rootRect.left + rootX * sx,
    top: rootRect.top + rootY * sy,
  });
  if (pos) editor.chain().focus().setTextSelection(pos.pos).run();
}

export const EditorTableControls = ({ editor, rootRef }: EditorTableControlsProps) => {
  const [layout, setLayout] = useState<TableLayout | null>(null);
  const [hoveredCol, setHoveredCol] = useState<number | null>(null);
  const [hoveredRow, setHoveredRow] = useState<number | null>(null);

  const measure = useCallback(() => {
    const root = rootRef.current;
    if (!root || !editor.isActive('table')) {
      setLayout(null);
      return;
    }

    const anchor = editor.view.domAtPos(editor.state.selection.from).node;
    const anchorEl = anchor instanceof HTMLElement ? anchor : anchor.parentElement;
    const table = anchorEl?.closest('table');

    if (!table) {
      setLayout(null);
      return;
    }

    const rootRect = root.getBoundingClientRect();
    const tableRect = table.getBoundingClientRect();
    const sx = rootRect.width > 0 ? rootRect.width / root.offsetWidth : 1;
    const sy = rootRect.height > 0 ? rootRect.height / root.offsetHeight : 1;

    const firstRow = table.querySelector('tr');
    const cells = firstRow ? Array.from(firstRow.querySelectorAll('td, th')) : [];
    const cols: ColInfo[] = cells.map(cell => {
      const r = cell.getBoundingClientRect();
      return { left: (r.left - rootRect.left) / sx, width: r.width / sx };
    });

    const rows: RowInfo[] = Array.from(table.querySelectorAll('tr')).map(row => {
      const r = row.getBoundingClientRect();
      return { top: (r.top - rootRect.top) / sy, height: r.height / sy };
    });

    setLayout({
      top: (tableRect.top - rootRect.top) / sy,
      left: (tableRect.left - rootRect.left) / sx,
      width: tableRect.width / sx,
      height: tableRect.height / sy,
      cols,
      rows,
    });
  }, [editor, rootRef]);

  useEffect(() => {
    editor.on('selectionUpdate', measure);
    editor.on('transaction', measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    const id = requestAnimationFrame(measure);
    return () => {
      cancelAnimationFrame(id);
      editor.off('selectionUpdate', measure);
      editor.off('transaction', measure);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [editor, measure]);

  if (!layout || layout.cols.length === 0 || layout.rows.length === 0) return null;

  const { cols, rows } = layout;
  const nCols = cols.length;
  const nRows = rows.length;

  const addColAfter = (colIdx: number) => {
    const col = cols[colIdx];
    if (!col) return;
    moveCursorToCell(editor, rootRef, col.left + col.width / 2, rows[0].top + rows[0].height / 2);
    editor.chain().focus().addColumnAfter().run();
  };

  const addColBefore = () => {
    const col = cols[0];
    if (!col) return;
    moveCursorToCell(editor, rootRef, col.left + col.width / 2, rows[0].top + rows[0].height / 2);
    editor.chain().focus().addColumnBefore().run();
  };

  const deleteCol = (colIdx: number) => {
    if (nCols <= 1) return;
    const col = cols[colIdx];
    if (!col) return;
    moveCursorToCell(editor, rootRef, col.left + col.width / 2, rows[0].top + rows[0].height / 2);
    editor.chain().focus().deleteColumn().run();
  };

  const addRowAfter = (rowIdx: number) => {
    const row = rows[rowIdx];
    if (!row) return;
    moveCursorToCell(editor, rootRef, cols[0].left + cols[0].width / 2, row.top + row.height / 2);
    editor.chain().focus().addRowAfter().run();
  };

  const addRowBefore = () => {
    const row = rows[0];
    if (!row) return;
    moveCursorToCell(editor, rootRef, cols[0].left + cols[0].width / 2, row.top + row.height / 2);
    editor.chain().focus().addRowBefore().run();
  };

  const deleteRow = (rowIdx: number) => {
    if (nRows <= 1) return;
    const row = rows[rowIdx];
    if (!row) return;
    moveCursorToCell(editor, rootRef, cols[0].left + cols[0].width / 2, row.top + row.height / 2);
    editor.chain().focus().deleteRow().run();
  };

  const btnBase = {
    background: 'var(--surface-2)',
    border: '1px solid var(--surface-border)',
    color: 'var(--text-secondary)',
    borderRadius: '50%',
    width: 16,
    height: 16,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    transition: 'opacity 0.1s',
    flexShrink: 0,
  } as const;

  const addBtnBase = {
    ...btnBase,
    borderStyle: 'dashed' as const,
    position: 'absolute' as const,
  };

  return (
    <div
      className="pointer-events-none absolute inset-0 z-[9500]"
      {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
    >
      {/* ── Delete table corner ── */}
      <button
        type="button"
        className="pointer-events-auto absolute flex items-center justify-center rounded-full transition-opacity hover:opacity-90"
        style={{
          top: layout.top - STRIP,
          left: layout.left - STRIP,
          width: STRIP,
          height: STRIP,
          color: '#e11d48',
          opacity: 0.5,
        }}
        onMouseDown={e => e.preventDefault()}
        onClick={() => editor.chain().focus().deleteTable().run()}
        title="Delete table"
      >
        <Trash2 size={11} />
      </button>

      {/* ── Column strip (above table) ── */}
      <div
        className="pointer-events-none absolute"
        style={{
          top: layout.top - STRIP,
          left: layout.left,
          width: layout.width,
          height: STRIP,
        }}
      >
        {cols.map((col, i) => {
          const isHov = hoveredCol === i;
          return (
            <div
              key={i}
              className="pointer-events-auto absolute flex items-center justify-center"
              style={{ left: col.left - layout.left, width: col.width, top: 0, height: STRIP }}
              onMouseEnter={() => setHoveredCol(i)}
              onMouseLeave={() => setHoveredCol(null)}
            >
              {/* Delete column */}
              <button
                type="button"
                style={{
                  ...btnBase,
                  opacity: isHov && nCols > 1 ? 0.85 : 0,
                  pointerEvents: isHov && nCols > 1 ? 'auto' : 'none',
                  color: '#e11d48',
                  borderColor: 'rgba(239,68,68,0.3)',
                  background: 'rgba(239,68,68,0.08)',
                }}
                onMouseDown={e => e.preventDefault()}
                onClick={() => deleteCol(i)}
                title="Delete column"
              >
                <Minus size={10} />
              </button>

              {/* Between-column + */}
              {i < nCols - 1 && (
                <button
                  type="button"
                  style={{
                    ...addBtnBase,
                    right: -8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    zIndex: 1,
                    opacity: isHov || hoveredCol === i + 1 ? 0.8 : 0,
                    pointerEvents: isHov || hoveredCol === i + 1 ? 'auto' : 'none',
                  }}
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => addColAfter(i)}
                  title="Add column here"
                >
                  <Plus size={9} />
                </button>
              )}
            </div>
          );
        })}

        {/* + before first col */}
        <button
          type="button"
          style={{
            ...addBtnBase,
          left: -8,
            top: '50%',
            transform: 'translateY(-50%)',
            opacity: hoveredCol === 0 ? 0.8 : 0,
            pointerEvents: hoveredCol === 0 ? 'auto' : 'none',
          }}
          onMouseDown={e => e.preventDefault()}
          onClick={addColBefore}
          title="Add column left"
        >
          <Plus size={9} />
        </button>

        {/* + after last col */}
        <button
          type="button"
          style={{
            ...addBtnBase,
            right: -8,
            top: '50%',
            transform: 'translateY(-50%)',
            opacity: hoveredCol === nCols - 1 ? 0.85 : 0.5,
            pointerEvents: 'auto',
          }}
          onMouseDown={e => e.preventDefault()}
          onClick={() => addColAfter(nCols - 1)}
          title="Add column right"
        >
          <Plus size={9} />
        </button>
      </div>

      {/* ── Row strip (left of table) ── */}
      <div
        className="pointer-events-none absolute"
        style={{
          top: layout.top,
          left: layout.left - STRIP,
          width: STRIP,
          height: layout.height,
        }}
      >
        {rows.map((row, i) => {
          const isHov = hoveredRow === i;
          return (
            <div
              key={i}
              className="pointer-events-auto absolute flex items-center justify-center"
              style={{ top: row.top - layout.top, height: row.height, left: 0, width: STRIP }}
              onMouseEnter={() => setHoveredRow(i)}
              onMouseLeave={() => setHoveredRow(null)}
            >
              {/* Delete row */}
              <button
                type="button"
                style={{
                  ...btnBase,
                  opacity: isHov && nRows > 1 ? 0.85 : 0,
                  pointerEvents: isHov && nRows > 1 ? 'auto' : 'none',
                  color: '#e11d48',
                  borderColor: 'rgba(239,68,68,0.3)',
                  background: 'rgba(239,68,68,0.08)',
                }}
                onMouseDown={e => e.preventDefault()}
                onClick={() => deleteRow(i)}
                title="Delete row"
              >
                <Minus size={10} />
              </button>

              {/* Between-row + */}
              {i < nRows - 1 && (
                <button
                  type="button"
                  style={{
                    ...addBtnBase,
                    bottom: -8,
                    left: '50%',
                    transform: 'translateX(-50%)',
                    zIndex: 1,
                    opacity: isHov || hoveredRow === i + 1 ? 0.8 : 0,
                    pointerEvents: isHov || hoveredRow === i + 1 ? 'auto' : 'none',
                  }}
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => addRowAfter(i)}
                  title="Add row here"
                >
                  <Plus size={9} />
                </button>
              )}
            </div>
          );
        })}

        {/* + before first row */}
        <button
          type="button"
          style={{
            ...addBtnBase,
            top: -8,
            left: '50%',
            transform: 'translateX(-50%)',
            opacity: hoveredRow === 0 ? 0.8 : 0,
            pointerEvents: hoveredRow === 0 ? 'auto' : 'none',
          }}
          onMouseDown={e => e.preventDefault()}
          onClick={addRowBefore}
          title="Add row above"
        >
          <Plus size={9} />
        </button>

        {/* + after last row */}
        <button
          type="button"
          style={{
            ...addBtnBase,
            bottom: -8,
            left: '50%',
            transform: 'translateX(-50%)',
            opacity: hoveredRow === nRows - 1 ? 0.85 : 0.5,
            pointerEvents: 'auto',
          }}
          onMouseDown={e => e.preventDefault()}
          onClick={() => addRowAfter(nRows - 1)}
          title="Add row below"
        >
          <Plus size={9} />
        </button>
      </div>
    </div>
  );
};
