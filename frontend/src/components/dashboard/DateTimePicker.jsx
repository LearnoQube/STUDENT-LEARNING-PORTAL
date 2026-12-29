import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Calendar, Clock, ChevronLeft, ChevronRight, X, Check } from 'lucide-react';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const HOURS_12 = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => i);

const pad2 = (n) => String(n).padStart(2, '0');

const parseLocalValue = (str) => {
  if (!str || typeof str !== 'string') return null;
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const hour24 = Number(match[4]);
  const minute = Number(match[5]);
  if (
    Number.isNaN(year) || Number.isNaN(month) || Number.isNaN(day) ||
    Number.isNaN(hour24) || Number.isNaN(minute)
  ) {
    return null;
  }
  return { year, month, day, hour24, minute };
};

const toLocalValueString = (year, month, day, hour24, minute) => {
  return `${year}-${pad2(month + 1)}-${pad2(day)}T${pad2(hour24)}:${pad2(minute)}`;
};

const to12Hour = (hour24) => {
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return { hour12, period };
};

const to24Hour = (hour12, period) => {
  if (period === 'AM') return hour12 === 12 ? 0 : hour12;
  return hour12 === 12 ? 12 : hour12 + 12;
};

const formatDisplayValue = (parsed) => {
  if (!parsed) return '';
  const { hour12, period } = to12Hour(parsed.hour24);
  return `${pad2(parsed.day)} ${MONTHS_SHORT[parsed.month]} ${parsed.year}, ${pad2(hour12)}:${pad2(parsed.minute)} ${period}`;
};

const buildCalendarCells = (viewYear, viewMonth) => {
  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

  const cells = [];

  for (let i = firstDay - 1; i >= 0; i--) {
    const day = daysInPrevMonth - i;
    const date = new Date(viewYear, viewMonth - 1, day);
    cells.push({
      year: date.getFullYear(),
      month: date.getMonth(),
      day: date.getDate(),
      inCurrentMonth: false
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      year: viewYear,
      month: viewMonth,
      day: d,
      inCurrentMonth: true
    });
  }

  const remaining = 42 - cells.length;
  for (let d = 1; d <= remaining; d++) {
    const date = new Date(viewYear, viewMonth + 1, d);
    cells.push({
      year: date.getFullYear(),
      month: date.getMonth(),
      day: date.getDate(),
      inCurrentMonth: false
    });
  }

  return cells;
};

const ACCENT_STYLES = {
  indigo: {
    triggerFocus: 'border-indigo-500 ring-4 ring-indigo-500/15',
    triggerIcon: 'text-indigo-500 dark:text-indigo-400',
    selectedDay: 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/30',
    todayRing: 'ring-1 ring-indigo-400/70 text-indigo-600 dark:text-indigo-300 font-extrabold',
    activeTime: 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/30',
    activePeriod: 'bg-indigo-600 text-white shadow-sm',
    doneBtn: 'bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 text-white shadow-md shadow-indigo-500/25',
    pillText: 'text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200/70 dark:border-indigo-800/60',
    pillTextDark: 'text-indigo-300 bg-indigo-950/70 border-indigo-700/60',
    navHover: 'hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-300',
    navHoverDark: 'hover:bg-indigo-950/70 hover:text-indigo-300',
    hoverDay: 'hover:bg-indigo-50 hover:text-indigo-700 dark:hover:bg-indigo-950/50 dark:hover:text-indigo-200',
    hoverDayDark: 'hover:bg-indigo-950/60 hover:text-indigo-200',
    accentLink: 'text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50',
    accentLinkDark: 'text-indigo-300 hover:bg-indigo-950/60',
    activeMonth: 'bg-indigo-600 text-white shadow-sm'
  },
  amber: {
    triggerFocus: 'border-amber-500 ring-4 ring-amber-500/15',
    triggerIcon: 'text-amber-500 dark:text-amber-400',
    selectedDay: 'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-md shadow-amber-500/30',
    todayRing: 'ring-1 ring-amber-400/80 text-amber-600 dark:text-amber-300 font-extrabold',
    activeTime: 'bg-amber-500 text-white shadow-sm shadow-amber-500/30',
    activePeriod: 'bg-amber-500 text-white shadow-sm',
    doneBtn: 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white shadow-md shadow-amber-500/25',
    pillText: 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border-amber-200/80 dark:border-amber-800/60',
    pillTextDark: 'text-amber-300 bg-amber-950/70 border-amber-700/60',
    navHover: 'hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-950/60 dark:hover:text-amber-300',
    navHoverDark: 'hover:bg-amber-950/70 hover:text-amber-300',
    hoverDay: 'hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-950/50 dark:hover:text-amber-200',
    hoverDayDark: 'hover:bg-amber-950/60 hover:text-amber-200',
    accentLink: 'text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/50',
    accentLinkDark: 'text-amber-300 hover:bg-amber-950/60',
    activeMonth: 'bg-amber-500 text-white shadow-sm'
  }
};

const DateTimePicker = ({
  id,
  value = '',
  onChange,
  placeholder = 'Select date & time',
  accent = 'indigo',
  theme = 'auto',
  className = '',
  disabled = false,
  showClear = true
}) => {
  const isDark = theme === 'dark';
  const styles = ACCENT_STYLES[accent] || ACCENT_STYLES.indigo;

  const parsed = parseLocalValue(value);
  const now = new Date();

  const [isOpen, setIsOpen] = useState(false);
  const [viewMode, setViewMode] = useState('days'); // 'days' | 'months'
  const [viewYear, setViewYear] = useState(parsed ? parsed.year : now.getFullYear());
  const [viewMonth, setViewMonth] = useState(parsed ? parsed.month : now.getMonth());
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 460, openUp: false, isMobile: false, ready: false });

  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const hourListRef = useRef(null);
  const minuteListRef = useRef(null);

  const effectiveHour24 = parsed ? parsed.hour24 : now.getHours();
  const effectiveMinute = parsed ? parsed.minute : now.getMinutes();
  const { hour12: selectedHour12, period: selectedPeriod } = to12Hour(effectiveHour24);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isMobile = vw < 640;

    if (isMobile) {
      setCoords({
        top: 0,
        left: 0,
        width: Math.min(360, vw - 24),
        openUp: false,
        isMobile: true,
        ready: true
      });
      return;
    }

    const popoverWidth = Math.min(460, vw - 24);
    const popoverHeight = 368;

    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < popoverHeight && spaceAbove > spaceBelow;

    let left = rect.left;
    if (left + popoverWidth > vw - 12) {
      left = Math.max(12, vw - popoverWidth - 12);
    }
    if (left < 12) left = 12;

    const top = openUp
      ? Math.max(12, rect.top - popoverHeight - 8)
      : Math.min(vh - popoverHeight - 12, rect.bottom + 8);

    setCoords({ top, left, width: popoverWidth, openUp, isMobile: false, ready: true });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const p = parseLocalValue(value);
    if (p) {
      setViewYear(p.year);
      setViewMonth(p.month);
    }
    setViewMode('days');

    const handleScrollOrResize = (e) => {
      if (e?.type === 'scroll' && popoverRef.current?.contains(e.target)) return;
      updatePosition();
    };
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [isOpen, value, updatePosition]);

  // Auto-scroll selected hour and minute into view when popover opens
  useEffect(() => {
    if (!isOpen || !coords.ready) return;
    const timer = requestAnimationFrame(() => {
      const activeHourEl = hourListRef.current?.querySelector('[data-selected="true"]');
      if (activeHourEl && hourListRef.current) {
        hourListRef.current.scrollTop =
          activeHourEl.offsetTop - hourListRef.current.clientHeight / 2 + activeHourEl.clientHeight / 2;
      }
      const activeMinEl = minuteListRef.current?.querySelector('[data-selected="true"]');
      if (activeMinEl && minuteListRef.current) {
        minuteListRef.current.scrollTop =
          activeMinEl.offsetTop - minuteListRef.current.clientHeight / 2 + activeMinEl.clientHeight / 2;
      }
    });
    return () => cancelAnimationFrame(timer);
  }, [isOpen, coords.ready]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e) => {
      if (
        triggerRef.current?.contains(e.target) ||
        popoverRef.current?.contains(e.target)
      ) {
        return;
      }
      setIsOpen(false);
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handlePrevMonth = () => {
    if (viewMode === 'months') {
      setViewYear((y) => y - 1);
      return;
    }
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMode === 'months') {
      setViewYear((y) => y + 1);
      return;
    }
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const emitChange = (year, month, day, hour24, minute) => {
    onChange?.(toLocalValueString(year, month, day, hour24, minute));
  };

  const handleSelectDay = (cell) => {
    const h = parsed ? parsed.hour24 : now.getHours();
    const m = parsed ? parsed.minute : now.getMinutes();
    if (!cell.inCurrentMonth) {
      setViewYear(cell.year);
      setViewMonth(cell.month);
    }
    emitChange(cell.year, cell.month, cell.day, h, m);
  };

  const handleSelectHour12 = (h12) => {
    const base = parsed || {
      year: now.getFullYear(),
      month: now.getMonth(),
      day: now.getDate(),
      hour24: now.getHours(),
      minute: now.getMinutes()
    };
    const newHour24 = to24Hour(h12, selectedPeriod);
    emitChange(base.year, base.month, base.day, newHour24, base.minute);
  };

  const handleSelectMinute = (min) => {
    const base = parsed || {
      year: now.getFullYear(),
      month: now.getMonth(),
      day: now.getDate(),
      hour24: now.getHours(),
      minute: now.getMinutes()
    };
    emitChange(base.year, base.month, base.day, base.hour24, min);
  };

  const handleSelectPeriod = (period) => {
    if (period === selectedPeriod && parsed) return;
    const base = parsed || {
      year: now.getFullYear(),
      month: now.getMonth(),
      day: now.getDate(),
      hour24: now.getHours(),
      minute: now.getMinutes()
    };
    const newHour24 = to24Hour(selectedHour12, period);
    emitChange(base.year, base.month, base.day, newHour24, base.minute);
  };

  const handleSelectToday = () => {
    const current = new Date();
    setViewYear(current.getFullYear());
    setViewMonth(current.getMonth());
    setViewMode('days');
    emitChange(
      current.getFullYear(),
      current.getMonth(),
      current.getDate(),
      parsed ? parsed.hour24 : current.getHours(),
      parsed ? parsed.minute : current.getMinutes()
    );
  };

  const handleClear = (e) => {
    e?.stopPropagation();
    onChange?.('');
  };

  const cells = buildCalendarCells(viewYear, viewMonth);
  const todayY = now.getFullYear();
  const todayM = now.getMonth();
  const todayD = now.getDate();

  const surfaceCls = isDark
    ? 'bg-slate-900 border-slate-700/80 text-slate-100 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.65)]'
    : 'bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-700/80 text-slate-800 dark:text-slate-100 shadow-[0_24px_60px_-12px_rgba(79,70,229,0.22)] dark:shadow-[0_24px_60px_-12px_rgba(0,0,0,0.65)]';

  const dividerCls = isDark
    ? 'border-slate-800'
    : 'border-slate-100 dark:border-slate-800';

  const mutedTextCls = isDark
    ? 'text-slate-400'
    : 'text-slate-400 dark:text-slate-500';

  const triggerBaseCls = isDark
    ? `bg-slate-950/90 border-slate-700/80 text-slate-100 hover:border-slate-600 ${isOpen ? styles.triggerFocus : ''}`
    : `bg-white dark:bg-slate-950 border-slate-205 dark:border-slate-855 text-slate-800 dark:text-slate-100 hover:border-indigo-300 dark:hover:border-slate-700 ${isOpen ? styles.triggerFocus : ''}`;

  const popoverContent = (
    <div
      ref={popoverRef}
      style={{ width: coords.width }}
      className={`rounded-2xl border overflow-hidden font-sans select-none flex flex-col max-h-[calc(100vh-24px)] ${surfaceCls}`}
    >
      {/* Main Body: Calendar + Time Picker */}
      <div className="flex flex-col sm:flex-row overflow-y-auto min-h-0 flex-1">
        {/* Left: Calendar Panel */}
        <div className="flex-1 p-3 sm:p-4">
          {/* Calendar Header */}
          <div className="flex items-center justify-between mb-2 sm:mb-3">
            <button
              type="button"
              onClick={() => setViewMode((m) => (m === 'days' ? 'months' : 'days'))}
              className={`px-2 py-1 -ml-1.5 rounded-lg text-sm font-black tracking-tight transition-colors flex items-center gap-1.5 ${
                isDark
                  ? 'text-white hover:bg-slate-800'
                  : 'text-slate-850 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span>{viewMode === 'days' ? `${MONTHS[viewMonth]} ${viewYear}` : `${viewYear}`}</span>
              <ChevronRight
                className={`w-3.5 h-3.5 transition-transform duration-200 ${mutedTextCls} ${
                  viewMode === 'months' ? 'rotate-90' : ''
                }`}
              />
            </button>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Previous month"
                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${mutedTextCls} ${
                  isDark ? styles.navHoverDark : styles.navHover
                }`}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Next month"
                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${mutedTextCls} ${
                  isDark ? styles.navHoverDark : styles.navHover
                }`}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {viewMode === 'months' ? (
            <div className="grid grid-cols-3 gap-2 py-1 sm:py-2">
              {MONTHS_SHORT.map((mLabel, idx) => {
                const isSelectedMonth = parsed && parsed.year === viewYear && parsed.month === idx;
                const isCurrentMonth = viewYear === todayY && idx === todayM;
                return (
                  <button
                    key={mLabel}
                    type="button"
                    onClick={() => {
                      setViewMonth(idx);
                      setViewMode('days');
                    }}
                    className={`py-2 sm:py-2.5 rounded-xl text-xs font-bold transition-all ${
                      isSelectedMonth
                        ? styles.activeMonth
                        : isCurrentMonth
                        ? styles.todayRing
                        : isDark
                        ? `text-slate-200 ${styles.hoverDayDark}`
                        : `text-slate-700 dark:text-slate-200 ${styles.hoverDay}`
                    }`}
                  >
                    {mLabel}
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              {/* Weekday Labels */}
              <div className="grid grid-cols-7 mb-1">
                {WEEKDAYS.map((wd) => (
                  <div
                    key={wd}
                    className={`text-center text-[10px] font-black uppercase tracking-wider py-0.5 sm:py-1 ${mutedTextCls}`}
                  >
                    {wd}
                  </div>
                ))}
              </div>

              {/* Day Grid */}
              <div className="grid grid-cols-7 gap-y-0.5 gap-x-0.5">
                {cells.map((cell) => {
                  const isSelected =
                    parsed &&
                    parsed.year === cell.year &&
                    parsed.month === cell.month &&
                    parsed.day === cell.day;
                  const isToday =
                    cell.year === todayY &&
                    cell.month === todayM &&
                    cell.day === todayD;

                  return (
                    <button
                      key={`${cell.year}-${cell.month}-${cell.day}`}
                      type="button"
                      onClick={() => handleSelectDay(cell)}
                      className={`h-7 w-7 sm:h-8 sm:w-8 mx-auto rounded-lg text-[11px] sm:text-[11.5px] font-bold flex items-center justify-center transition-all duration-150 ${
                        isSelected
                          ? `${styles.selectedDay} scale-105`
                          : isToday
                          ? `${styles.todayRing} ${isDark ? styles.hoverDayDark : styles.hoverDay}`
                          : cell.inCurrentMonth
                          ? isDark
                            ? `text-slate-200 ${styles.hoverDayDark}`
                            : `text-slate-700 dark:text-slate-200 ${styles.hoverDay}`
                          : isDark
                          ? 'text-slate-600 hover:bg-slate-800/70'
                          : 'text-slate-300 dark:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Right: Time Picker Panel */}
        <div className={`sm:w-[168px] border-t sm:border-t-0 sm:border-l px-3 py-2.5 sm:p-4 flex flex-col shrink-0 ${dividerCls} ${
          isDark ? 'bg-slate-950/40' : 'bg-slate-50/70 dark:bg-slate-950/40'
        }`}>
          {/* Time Header */}
          <div className="flex items-center justify-between mb-1.5 sm:mb-2.5">
            <div className={`flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider ${mutedTextCls}`}>
              <Clock className="w-3.5 h-3.5" />
              <span>Time</span>
            </div>
            <span className={`px-2 py-0.5 rounded-md border text-[10px] font-black tracking-wide tabular-nums ${
              isDark ? styles.pillTextDark : styles.pillText
            }`}>
              {pad2(selectedHour12)}:{pad2(effectiveMinute)} {selectedPeriod}
            </span>
          </div>

          {/* Column Labels */}
          <div className={`grid grid-cols-2 gap-1.5 text-center text-[9.5px] font-black uppercase tracking-wider mb-1 ${mutedTextCls}`}>
            <span>Hr</span>
            <span>Min</span>
          </div>

          {/* Scrollable Hour & Minute Columns */}
          <div className="grid grid-cols-2 gap-1.5 h-[108px] sm:h-[176px]">
            <div
              ref={hourListRef}
              className="relative dtp-scroll overflow-y-auto pr-0.5 space-y-0.5"
            >
              {HOURS_12.map((h) => {
                const active = selectedHour12 === h;
                return (
                  <button
                    key={h}
                    type="button"
                    data-selected={active ? 'true' : 'false'}
                    onClick={() => handleSelectHour12(h)}
                    className={`w-full py-1 sm:py-1.5 rounded-lg text-xs font-bold tabular-nums transition-all duration-150 ${
                      active
                        ? styles.activeTime
                        : isDark
                        ? 'text-slate-300 hover:bg-slate-800'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                    }`}
                  >
                    {pad2(h)}
                  </button>
                );
              })}
            </div>

            <div
              ref={minuteListRef}
              className="relative dtp-scroll overflow-y-auto pr-0.5 space-y-0.5"
            >
              {MINUTES_60.map((m) => {
                const active = effectiveMinute === m;
                return (
                  <button
                    key={m}
                    type="button"
                    data-selected={active ? 'true' : 'false'}
                    onClick={() => handleSelectMinute(m)}
                    className={`w-full py-1 sm:py-1.5 rounded-lg text-xs font-bold tabular-nums transition-all duration-150 ${
                      active
                        ? styles.activeTime
                        : isDark
                        ? 'text-slate-300 hover:bg-slate-800'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                    }`}
                  >
                    {pad2(m)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* AM / PM Segmented Toggle */}
          <div className={`grid grid-cols-2 gap-1 p-1 rounded-xl border mt-2 sm:mt-2.5 ${
            isDark
              ? 'bg-slate-900 border-slate-800'
              : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800'
          }`}>
            {['AM', 'PM'].map((period) => {
              const active = selectedPeriod === period;
              return (
                <button
                  key={period}
                  type="button"
                  onClick={() => handleSelectPeriod(period)}
                  className={`py-1 sm:py-1.5 rounded-lg text-[10.5px] font-black tracking-wider transition-all duration-150 ${
                    active
                      ? styles.activePeriod
                      : isDark
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {period}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className={`flex items-center justify-between px-3 sm:px-4 py-2 sm:py-2.5 border-t shrink-0 ${dividerCls} ${
        isDark ? 'bg-slate-900/95' : 'bg-white dark:bg-slate-900'
      }`}>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleSelectToday}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black tracking-wide transition-colors ${
              isDark ? styles.accentLinkDark : styles.accentLink
            }`}
          >
            Today
          </button>
          {value && (
            <button
              type="button"
              onClick={handleClear}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                isDark
                  ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-950/40'
                  : 'text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
              }`}
            >
              Clear
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setIsOpen(false)}
          className={`flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-[11px] font-black tracking-wide transition-all ${styles.doneBtn}`}
        >
          <Check className="w-3.5 h-3.5" />
          Done
        </button>
      </div>

      <style>{`
        .dtp-scroll::-webkit-scrollbar {
          width: 4px;
        }
        .dtp-scroll::-webkit-scrollbar-track {
          background: transparent;
        }
        .dtp-scroll::-webkit-scrollbar-thumb {
          background: ${isDark ? 'rgba(148,163,184,0.28)' : 'rgba(99,102,241,0.25)'};
          border-radius: 9999px;
        }
        .dtp-scroll::-webkit-scrollbar-thumb:hover {
          background: ${isDark ? 'rgba(148,163,184,0.5)' : 'rgba(99,102,241,0.5)'};
        }
      `}</style>
    </div>
  );

  const popover = (
    <AnimatePresence>
      {isOpen && coords.ready && (
        coords.isMobile ? (
          <motion.div
            key="dtp-mobile-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsOpen(false);
            }}
            className="fixed inset-0 z-[9999] flex items-center justify-center p-3 bg-slate-950/40 backdrop-blur-[2px]"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
            >
              {popoverContent}
            </motion.div>
          </motion.div>
        ) : (
          <motion.div
            key="dtp-desktop-popover"
            initial={{ opacity: 0, y: coords.openUp ? 8 : -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: coords.openUp ? 6 : -6, scale: 0.97 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              zIndex: 9999
            }}
          >
            {popoverContent}
          </motion.div>
        )
      )}
    </AnimatePresence>
  );

  return (
    <>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border text-xs font-bold transition-all duration-150 focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed ${triggerBaseCls} ${className}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Calendar className={`w-4 h-4 shrink-0 ${styles.triggerIcon}`} />
          <span className={`truncate tabular-nums ${
            parsed
              ? isDark ? 'text-slate-100' : 'text-slate-800 dark:text-slate-100'
              : isDark ? 'text-slate-500 font-semibold' : 'text-slate-400 dark:text-slate-500 font-semibold'
          }`}>
            {parsed ? formatDisplayValue(parsed) : placeholder}
          </span>
        </div>

        {showClear && value && !disabled && (
          <span
            role="button"
            tabIndex={0}
            aria-label="Clear date and time"
            onClick={handleClear}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') handleClear(e);
            }}
            className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-colors ${
              isDark
                ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-950/50'
                : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
            }`}
          >
            <X className="w-3.5 h-3.5" />
          </span>
        )}
      </button>

      {typeof document !== 'undefined' && createPortal(popover, document.body)}
    </>
  );
};

export default DateTimePicker;
