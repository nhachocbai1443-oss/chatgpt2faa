import React, { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock } from 'lucide-react';

interface DateTimePickerProps {
  // "" hoặc "YYYY-MM-DDTHH:mm" (giờ địa phương), cùng định dạng với ô datetime-local cũ
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const TIME_STEP_MINUTES = 15;

const pad = (n: number) => String(n).padStart(2, '0');

const toValue = (y: number, m: number, d: number, time: string): string =>
  `${y}-${pad(m + 1)}-${pad(d)}T${time}`;

const parseValue = (value: string): { y: number; m: number; d: number; time: string } | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  return {
    y: Number(match[1]),
    m: Number(match[2]) - 1,
    d: Number(match[3]),
    time: `${match[4]}:${match[5]}`,
  };
};

const timeOptions = (): string[] => {
  const list: string[] = [];
  for (let mins = 0; mins < 24 * 60; mins += TIME_STEP_MINUTES) {
    list.push(`${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`);
  }
  return list;
};

const TIME_OPTIONS = timeOptions();

export const DateTimePicker: React.FC<DateTimePickerProps> = ({ value, onChange, disabled }) => {
  const parsed = parseValue(value);
  const today = new Date();

  const [open, setOpen] = useState<'none' | 'calendar' | 'time'>('none');
  const [viewY, setViewY] = useState(parsed?.y ?? today.getFullYear());
  const [viewM, setViewM] = useState(parsed?.m ?? today.getMonth());
  const [timeDraft, setTimeDraft] = useState(parsed?.time ?? '');
  const wrapRef = useRef<HTMLDivElement>(null);
  const timeListRef = useRef<HTMLDivElement>(null);

  // Đồng bộ ô giờ khi giá trị đổi từ bên ngoài (VD: bấm Sửa user khác)
  useEffect(() => {
    setTimeDraft(parsed?.time ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Bấm ra ngoài thì đóng lịch / danh sách giờ
  useEffect(() => {
    if (open === 'none') return;
    const handler = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen('none');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // Mở danh sách giờ thì cuộn tới giờ đang chọn
  useEffect(() => {
    if (open !== 'time' || !timeListRef.current) return;
    const selected = timeListRef.current.querySelector('[data-selected="true"]');
    selected?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  const openCalendar = () => {
    const base = parsed ?? { y: today.getFullYear(), m: today.getMonth(), d: today.getDate(), time: '' };
    setViewY(base.y);
    setViewM(base.m);
    setOpen(open === 'calendar' ? 'none' : 'calendar');
  };

  const pickDate = (y: number, m: number, d: number) => {
    onChange(toValue(y, m, d, parsed?.time || timeDraft || '09:00'));
    setOpen('none');
  };

  const pickPreset = (daysFromToday: number) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + daysFromToday);
    onChange(toValue(date.getFullYear(), date.getMonth(), date.getDate(), parsed?.time || timeDraft || '09:00'));
    setViewY(date.getFullYear());
    setViewM(date.getMonth());
    setOpen('none');
  };

  const pickTime = (time: string) => {
    setTimeDraft(time);
    // Chưa chọn ngày thì chỉ nhớ giờ đã chọn, chưa tính là hết hạn
    if (!parsed) {
      setOpen('none');
      return;
    }
    onChange(toValue(parsed.y, parsed.m, parsed.d, time));
    setOpen('none');
  };

  const commitTimeDraft = () => {
    if (!timeDraft) {
      setTimeDraft(parsed?.time ?? '');
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(timeDraft)) {
      setTimeDraft(parsed?.time ?? '');
      return;
    }
    // Chưa chọn ngày thì chỉ giữ giờ đã gõ, không tự tạo hạn
    if (!parsed) return;
    onChange(toValue(parsed.y, parsed.m, parsed.d, timeDraft));
  };

  const moveMonth = (delta: number) => {
    const date = new Date(viewY, viewM + delta, 1);
    setViewY(date.getFullYear());
    setViewM(date.getMonth());
  };

  // Lưới lịch: 6 hàng x 7 cột, gồm ngày của tháng trước/sau (mờ)
  const firstWeekday = new Date(viewY, viewM, 1).getDay();
  const daysInMonth = new Date(viewY, viewM + 1, 0).getDate();
  const daysInPrevMonth = new Date(viewY, viewM, 0).getDate();
  const cells: { y: number; m: number; d: number; inMonth: boolean }[] = [];
  for (let i = 0; i < 42; i++) {
    const dayNum = i - firstWeekday + 1;
    if (dayNum < 1) {
      const prev = new Date(viewY, viewM - 1, 1);
      cells.push({ y: prev.getFullYear(), m: prev.getMonth(), d: daysInPrevMonth + dayNum, inMonth: false });
    } else if (dayNum > daysInMonth) {
      const next = new Date(viewY, viewM + 1, 1);
      cells.push({ y: next.getFullYear(), m: next.getMonth(), d: dayNum - daysInMonth, inMonth: false });
    } else {
      cells.push({ y: viewY, m: viewM, d: dayNum, inMonth: true });
    }
  }

  const dateDisplay = parsed ? `${pad(parsed.d)}/${pad(parsed.m + 1)}/${parsed.y}` : 'Chọn ngày';

  return (
    <div ref={wrapRef} className="relative w-full">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={openCalendar}
          disabled={disabled}
          className="flex-1 flex items-center gap-2 bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white hover:border-indigo-500 focus:border-indigo-500 outline-none disabled:opacity-50 text-left"
        >
          <Calendar className="w-4 h-4 text-slate-400 flex-shrink-0" />
          <span className={parsed ? '' : 'text-slate-500'}>{dateDisplay}</span>
        </button>

        <div className="relative w-[104px] flex-shrink-0">
          <div className="flex items-center gap-1 bg-slate-900 border border-slate-600 rounded-lg px-2 py-2 focus-within:border-indigo-500">
            <Clock className="w-4 h-4 text-slate-400 flex-shrink-0" />
            <input
              type="text"
              inputMode="numeric"
              value={timeDraft}
              placeholder="09:00"
              disabled={disabled}
              onChange={(e) => setTimeDraft(e.target.value.replace(/[^\d:]/g, '').slice(0, 5))}
              onFocus={() => setOpen('time')}
              onBlur={commitTimeDraft}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitTimeDraft(); setOpen('none'); } }}
              className="w-full bg-transparent outline-none text-sm text-white placeholder:text-slate-600"
            />
          </div>
          {open === 'time' && (
            <div ref={timeListRef} className="absolute right-0 top-full mt-2 z-50 w-[104px] max-h-48 overflow-y-auto bg-slate-800 border border-slate-700 rounded-xl shadow-2xl py-1">
              {TIME_OPTIONS.map(t => (
                <button
                  key={t}
                  type="button"
                  data-selected={t === parsed?.time}
                  onMouseDown={(e) => { e.preventDefault(); pickTime(t); }}
                  className={`block w-full text-center px-2 py-1.5 text-sm ${t === parsed?.time ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-700'}`}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>

        {value && (
          <button
            type="button"
            onClick={() => { onChange(''); setTimeDraft(''); }}
            disabled={disabled}
            title="Xóa ngày giờ hết hạn (dùng vĩnh viễn)"
            className="px-2 bg-slate-700 text-slate-400 rounded-lg hover:bg-slate-600 disabled:opacity-50 flex-shrink-0"
          >
            ✕
          </button>
        )}
      </div>

      {open === 'calendar' && (
        <div className="absolute left-0 top-full mt-2 z-50 w-[280px] bg-slate-800 border border-slate-700 rounded-xl shadow-2xl p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-white">
              Tháng {viewM + 1}, {viewY}
            </span>
            <div className="flex gap-1">
              <button type="button" onClick={() => moveMonth(-1)} className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-700" title="Tháng trước">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => moveMonth(1)} className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-700" title="Tháng sau">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 text-center text-[11px] font-medium text-slate-400 mb-1">
            {WEEKDAYS.map(d => <span key={d} className="py-1">{d}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((cell, i) => {
              const isSelected = !!parsed && parsed.y === cell.y && parsed.m === cell.m && parsed.d === cell.d;
              const isToday = today.getFullYear() === cell.y && today.getMonth() === cell.m && today.getDate() === cell.d;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => pickDate(cell.y, cell.m, cell.d)}
                  className={`aspect-square rounded-lg text-sm flex items-center justify-center ${
                    isSelected
                      ? 'bg-indigo-600 text-white font-bold'
                      : isToday
                        ? 'text-indigo-300 ring-1 ring-indigo-500 hover:bg-slate-700'
                        : cell.inMonth
                          ? 'text-slate-200 hover:bg-slate-700'
                          : 'text-slate-600 hover:bg-slate-700/50'
                  }`}
                >
                  {cell.d}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t border-slate-700">
            {[
              { label: 'Hôm nay', days: 0 },
              { label: 'Ngày mai', days: 1 },
              { label: '+7 ngày', days: 7 },
              { label: '+30 ngày', days: 30 },
            ].map(p => (
              <button
                key={p.label}
                type="button"
                onClick={() => pickPreset(p.days)}
                className="px-2.5 py-1 rounded-full text-xs bg-slate-700 text-slate-200 hover:bg-indigo-600 hover:text-white"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
