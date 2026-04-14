import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useWorkspaceOverlayScale, useWorkspaceOverlayZIndex } from '../../features/workspace/useWorkspaceOverlay';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../../features/workspace/workspaceKeyboardNavigation';

// ── helpers ───────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, '0');

const toDateStr = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const toDateTimeStr = (dateStr: string, h: number, m: number) =>
  `${dateStr}T${pad(h)}:${pad(m)}`;

const parseValue = (value: string, mode: 'date' | 'datetime') => {
  if (!value) return { dateStr: '', hour: 9, minute: 0 };
  if (mode === 'date') return { dateStr: value, hour: 9, minute: 0 };
  const [datePart, timePart = '09:00'] = value.split('T');
  const [hStr, mStr = '00'] = timePart.split(':');
  return {
    dateStr: datePart,
    hour: parseInt(hStr, 10),
    minute: parseInt(mStr, 10),
  };
};

const formatDisplay = (
  value: string,
  mode: 'date' | 'datetime',
  placeholder: string,
): string => {
  if (!value) return placeholder;
  const { dateStr, hour, minute } = parseValue(value, mode);
  if (!dateStr) return placeholder;
  const [y, mo, d] = dateStr.split('-').map(Number);
  const date = new Date(y, mo - 1, d);
  const datePart = date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  if (mode === 'date') return datePart;
  return `${datePart}, ${pad(hour)}:${pad(minute)}`;
};

// Calendar grid (Monday-first, 6 rows × 7 cols = 42 cells)
interface DayCell {
  date: Date;
  inMonth: boolean;
}

const getCalendarGrid = (year: number, month: number): DayCell[] => {
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  // Mon=0 … Sun=6
  const startOffset = (firstDay.getDay() + 6) % 7;
  const cells: DayCell[] = [];

  for (let i = startOffset; i > 0; i--) {
    cells.push({ date: new Date(year, month, 1 - i), inMonth: false });
  }
  for (let d = 1; d <= lastDay.getDate(); d++) {
    cells.push({ date: new Date(year, month, d), inMonth: true });
  }
  while (cells.length < 42) {
    cells.push({
      date: new Date(year, month + 1, cells.length - startOffset - lastDay.getDate() + 1),
      inMonth: false,
    });
  }
  return cells;
};

const WEEKDAY_LABELS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

// ── component ─────────────────────────────────────────────────────────────────

export interface DatePickerPopoverProps {
  value: string;
  onChange: (value: string) => void;
  mode?: 'date' | 'datetime';
  placeholder?: string;
  /** Overrides the auto-formatted text shown in the trigger button */
  label?: string;
  triggerClassName?: string;
  triggerStyle?: React.CSSProperties;
  disabled?: boolean;
  /** Minimum selectable date: "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm" */
  minValue?: string;
}

export const DatePickerPopover: React.FC<DatePickerPopoverProps> = ({
  value,
  onChange,
  mode = 'date',
  placeholder = mode === 'datetime' ? 'Select date & time' : 'Select date',
  label,
  triggerClassName,
  triggerStyle,
  disabled = false,
  minValue,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const hourListRef = useRef<HTMLDivElement>(null);
  const minuteListRef = useRef<HTMLDivElement>(null);
  const [panelPos, setPanelPos] = useState<{ top: number; left: number } | null>(null);

  const inheritedScale = useWorkspaceOverlayScale();
  const inheritedZIndex = useWorkspaceOverlayZIndex();
  const scale = inheritedScale > 0 ? inheritedScale : 1;

  // ── draft state ──────────────────────────────────────────────────────────────
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [draftDateStr, setDraftDateStr] = useState('');
  const [draftHour, setDraftHour] = useState(9);
  const [draftMinute, setDraftMinute] = useState(0);

  const openPicker = () => {
    if (disabled) return;
    const p = parseValue(value, mode);
    const t = new Date();
    setDraftDateStr(p.dateStr);
    setDraftHour(p.hour);
    setDraftMinute(p.minute);
    if (p.dateStr) {
      const [y, mo] = p.dateStr.split('-').map(Number);
      setViewYear(y);
      setViewMonth(mo - 1);
    } else {
      setViewYear(t.getFullYear());
      setViewMonth(t.getMonth());
    }
    setIsOpen(true);
  };

  const close = () => {
    setIsOpen(false);
    setPanelPos(null);
  };

  const handleDayClick = (dateStr: string) => {
    if (mode === 'date') {
      onChange(dateStr);
      close();
    } else {
      setDraftDateStr(dateStr);
    }
  };

  const handleApply = () => {
    if (!draftDateStr) return;
    onChange(toDateTimeStr(draftDateStr, draftHour, draftMinute));
    close();
  };

  // ── positioning ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) return;

    const PANEL_WIDTH = 272;
    const APPROX_PANEL_HEIGHT = mode === 'datetime' ? 520 : 356;

    const updatePos = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;

      const visualWidth = PANEL_WIDTH * scale;
      const left = Math.max(
        16,
        Math.min(
          rect.left + rect.width / 2 - visualWidth / 2,
          window.innerWidth - visualWidth - 16,
        ),
      );

      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow >= APPROX_PANEL_HEIGHT * scale + 16
          ? rect.bottom + 8
          : Math.max(8, rect.top - APPROX_PANEL_HEIGHT * scale - 8);

      setPanelPos({ top, left });
    };

    updatePos();

    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [isOpen, scale, mode]);

  // ── auto-scroll time columns when opened ─────────────────────────────────────
  useEffect(() => {
    if (!isOpen || mode !== 'datetime') return;
    const timer = window.setTimeout(() => {
      const ITEM_H = 32;
      const hi = HOURS.indexOf(draftHour);
      const mi = MINUTES.indexOf(draftMinute);
      if (hourListRef.current && hi >= 0) {
        hourListRef.current.scrollTop = Math.max(0, hi * ITEM_H - ITEM_H);
      }
      if (minuteListRef.current && mi >= 0) {
        minuteListRef.current.scrollTop = Math.max(0, mi * ITEM_H - ITEM_H);
      }
    }, 50);
    return () => window.clearTimeout(timer);
  }, [isOpen, mode, draftHour, draftMinute]);

  // ── derived ──────────────────────────────────────────────────────────────────
  const grid = getCalendarGrid(viewYear, viewMonth);
  const todayStr = toDateStr(today);
  const minDateStr = minValue ? minValue.split('T')[0] : '';
  const displayText = label ?? formatDisplay(value, mode, placeholder);
  const hasValue = !!value;

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };
  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  // ── render ───────────────────────────────────────────────────────────────────
  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={openPicker}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className={cn(
          'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold transition hover:brightness-105',
          disabled && 'cursor-not-allowed opacity-55 hover:brightness-100',
          triggerClassName,
        )}
        style={{
          borderColor: 'var(--border-color)',
          background: 'var(--bg-surface)',
          color: hasValue || label ? 'var(--text-primary)' : 'var(--text-secondary)',
          ...triggerStyle,
        }}
      >
        <CalendarDays size={14} className="shrink-0" />
        <span className="leading-none">{displayText}</span>
      </button>

      {isOpen && typeof document !== 'undefined' && panelPos
        ? createPortal(
            <>
              {/* Dismiss backdrop */}
              <button
                type="button"
                aria-label="Close date picker"
                className="fixed inset-0 cursor-default bg-transparent"
                style={{ zIndex: inheritedZIndex }}
                {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
                onClick={close}
              />

              {/* Calendar panel */}
              <div
                ref={panelRef}
                role="dialog"
                aria-label="Date picker"
                {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
                className="fixed overflow-hidden rounded-[1.7rem]"
                style={{
                  zIndex: inheritedZIndex + 1,
                  top: panelPos.top,
                  left: panelPos.left,
                  width: 272,
                  transform: scale !== 1 ? `scale(${scale})` : undefined,
                  transformOrigin: 'top left',
                  background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.92)',
                  border: '1px solid rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)',
                  backdropFilter: 'blur(40px) saturate(1.4)',
                  WebkitBackdropFilter: 'blur(40px) saturate(1.4)',
                  boxShadow: '0 24px 80px rgba(0,0,0,0.32), inset 0 1px 0 rgba(255,255,255,0.18)',
                }}
              >
                {/* Month navigation */}
                <div
                  className="flex items-center justify-between px-3 py-2.5"
                  style={{ borderBottom: '1px solid rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.1)' }}
                >
                  <button
                    type="button"
                    onClick={prevMonth}
                    aria-label="Previous month"
                    className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-primary)] transition hover:bg-[rgba(255,255,255,0.12)] active:bg-[rgba(255,255,255,0.18)]"
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <span className="text-[13px] font-bold text-[var(--text-primary)]">
                    {MONTH_NAMES[viewMonth]} {viewYear}
                  </span>
                  <button
                    type="button"
                    onClick={nextMonth}
                    aria-label="Next month"
                    className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-primary)] transition hover:bg-[rgba(255,255,255,0.12)] active:bg-[rgba(255,255,255,0.18)]"
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>

                {/* Weekday header */}
                <div className="grid grid-cols-7 px-2 pt-3 pb-1">
                  {WEEKDAY_LABELS.map((d) => (
                    <div
                      key={d}
                      className="flex h-6 items-center justify-center text-[10px] font-black uppercase tracking-[0.08em] text-[var(--text-secondary)]"
                    >
                      {d}
                    </div>
                  ))}
                </div>

                {/* Day grid */}
                <div className="grid grid-cols-7 px-2 pb-3">
                  {grid.map((cell, idx) => {
                    const ds = toDateStr(cell.date);
                    const isSelected = ds === draftDateStr;
                    const isToday = ds === todayStr;
                    const isDisabled = minDateStr ? ds < minDateStr : false;
                    const isOutMonth = !cell.inMonth;

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => !isDisabled && handleDayClick(ds)}
                        aria-label={cell.date.toLocaleDateString(undefined, {
                          weekday: 'long',
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                        })}
                        aria-pressed={isSelected}
                        aria-current={isToday ? 'date' : undefined}
                        className={cn(
                          'mx-auto flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-medium transition',
                          isSelected
                            ? 'font-bold text-white'
                            : isOutMonth
                              ? 'text-[var(--text-secondary)] hover:bg-[rgba(255,255,255,0.1)]'
                              : 'text-[var(--text-primary)] hover:bg-[rgba(255,255,255,0.12)]',
                          isToday && !isSelected
                            ? 'ring-1 ring-[rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.7)]'
                            : '',
                          isDisabled ? 'cursor-not-allowed opacity-30' : '',
                        )}
                        style={
                          isSelected
                            ? { background: 'rgb(var(--accent-r),var(--accent-g),var(--accent-b))' }
                            : undefined
                        }
                      >
                        {cell.date.getDate()}
                      </button>
                    );
                  })}
                </div>

                {/* Time picker (datetime mode only) */}
                {mode === 'datetime' ? (
                  <>
                    <div style={{ borderTop: '1px solid rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.12)' }} />

                    <div className="flex" style={{ height: 160 }}>
                      {/* Hours column */}
                      <div className="flex flex-1 flex-col">
                        <div
                          className="shrink-0 py-1.5 text-center text-[10px] font-black uppercase tracking-[0.1em] text-[var(--text-secondary)]"
                          style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}
                        >
                          Hour
                        </div>
                        <div
                          ref={hourListRef}
                          className="flex-1 overflow-y-auto"
                          style={{ scrollbarWidth: 'none' }}
                        >
                          {HOURS.map((h) => (
                            <button
                              key={h}
                              type="button"
                              onClick={() => setDraftHour(h)}
                              className={cn(
                                'flex h-8 w-full items-center justify-center text-[13px] font-medium transition',
                                h === draftHour
                                  ? 'font-bold text-white'
                                  : 'text-[var(--text-primary)] hover:bg-[rgba(255,255,255,0.1)]',
                              )}
                              style={
                                h === draftHour
                                  ? { background: 'rgb(var(--accent-r),var(--accent-g),var(--accent-b))' }
                                  : undefined
                              }
                            >
                              {pad(h)}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div
                        className="w-px shrink-0"
                        style={{ background: 'rgba(255,255,255,0.1)' }}
                      />

                      {/* Minutes column */}
                      <div className="flex flex-1 flex-col">
                        <div
                          className="shrink-0 py-1.5 text-center text-[10px] font-black uppercase tracking-[0.1em] text-[var(--text-secondary)]"
                          style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}
                        >
                          Min
                        </div>
                        <div
                          ref={minuteListRef}
                          className="flex-1 overflow-y-auto"
                          style={{ scrollbarWidth: 'none' }}
                        >
                          {MINUTES.map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setDraftMinute(m)}
                              className={cn(
                                'flex h-8 w-full items-center justify-center text-[13px] font-medium transition',
                                m === draftMinute
                                  ? 'font-bold text-white'
                                  : 'text-[var(--text-primary)] hover:bg-[rgba(255,255,255,0.1)]',
                              )}
                              style={
                                m === draftMinute
                                  ? { background: 'rgb(var(--accent-r),var(--accent-g),var(--accent-b))' }
                                  : undefined
                              }
                            >
                              {pad(m)}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Apply button */}
                    <div
                      className="px-3 pb-3 pt-2"
                      style={{ borderTop: '1px solid rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.12)' }}
                    >
                      <button
                        type="button"
                        onClick={handleApply}
                        disabled={!draftDateStr}
                        className="w-full rounded-xl py-2 text-[13px] font-bold text-white transition hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed"
                        style={{ background: 'rgb(var(--accent-r),var(--accent-g),var(--accent-b))' }}
                      >
                        Apply
                      </button>
                    </div>
                  </>
                ) : null}
              </div>
            </>,
            document.body,
          )
        : null}
    </div>
  );
};
