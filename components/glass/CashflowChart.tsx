'use client';

import { useState } from 'react';
import { formatCompactIDR, formatShortDate } from '@/lib/format';
import type { DailySeriesPoint } from '@/lib/types';

export function CashflowChart({ data }: { data: DailySeriesPoint[] }) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        Belum ada transaksi bulan ini untuk grafik arus kas.
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => [d.income, d.expense])
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]" />
            Pemasukan
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.7)]" />
            Pengeluaran
          </span>
        </div>
        {hoveredIndex !== null && data[hoveredIndex] && (
          <span className="rounded-full bg-white/50 px-2.5 py-0.5 font-medium text-slate-700 dark:bg-white/10 dark:text-slate-200">
            {formatShortDate(data[hoveredIndex].date)} · +{formatCompactIDR(data[hoveredIndex].income)} / -
            {formatCompactIDR(data[hoveredIndex].expense)}
          </span>
        )}
      </div>

      <div className="flex h-44 items-end gap-2 pt-3">
        {data.map((point, idx) => {
          const incomeH = point.income > 0 ? Math.max(8, Math.round((point.income / maxVal) * 100)) : 0;
          const expenseH = point.expense > 0 ? Math.max(8, Math.round((point.expense / maxVal) * 100)) : 0;
          const active = hoveredIndex === idx;

          return (
            <button
              key={point.date}
              type="button"
              onMouseEnter={() => setHoveredIndex(idx)}
              onMouseLeave={() => setHoveredIndex(null)}
              onFocus={() => setHoveredIndex(idx)}
              className={`group flex flex-1 flex-col items-center gap-1.5 rounded-xl px-1 py-1 transition ${
                active ? 'bg-white/40 dark:bg-white/10' : ''
              }`}
              aria-label={`${formatShortDate(point.date)} pemasukan ${point.income}, pengeluaran ${point.expense}`}
            >
              <div className="flex h-32 w-full items-end justify-center gap-1">
                <div
                  className="w-2.5 rounded-full bg-gradient-to-t from-emerald-500/80 to-teal-300/95 shadow-[0_0_12px_rgba(16,185,129,0.35)] transition-all duration-300"
                  style={{ height: `${incomeH}%` }}
                />
                <div
                  className="w-2.5 rounded-full bg-gradient-to-t from-rose-500/85 to-orange-300/95 shadow-[0_0_12px_rgba(244,63,94,0.35)] transition-all duration-300"
                  style={{ height: `${expenseH}%` }}
                />
              </div>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {point.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
