'use client';

import { useState } from 'react';
import { readSheet } from 'read-excel-file/browser';
import { CheckCircle2, FileSpreadsheet, Trash2, Upload } from 'lucide-react';
import { LiquidModal } from '@/components/glass/LiquidModal';
import { addTransactionsBulk } from '@/lib/firestore-service';
import { formatIDR, formatShortDate } from '@/lib/format';
import {
  parseCsvText,
  parseStatementMatrix,
  type ParsedStatementRow,
} from '@/lib/statement-parser';
import type { Account, Category } from '@/lib/types';

export function ImportStatementModal({
  open,
  uid,
  accounts,
  categories,
  onClose,
}: {
  open: boolean;
  uid: string;
  accounts: Account[];
  categories: Category[];
  onClose: () => void;
}) {
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [rows, setRows] = useState<ParsedStatementRow[]>([]);
  const [fileName, setFileName] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedAccountId = accountId || accounts[0]?.id || '';

  const handleFile = async (file: File) => {
    setError(null);
    setBusy(true);
    setFileName(file.name);
    try {
      const lower = file.name.toLowerCase();
      let matrix: unknown[][] = [];

      if (lower.endsWith('.xlsx')) {
        matrix = await readSheet(file);
      } else {
        const text = await file.text();
        matrix = parseCsvText(text);
      }

      const parsed = parseStatementMatrix(matrix, categories);
      if (parsed.length === 0) {
        setError(
          'Tidak ditemukan baris mutasi yang terbaca. Pastikan ada kolom Tanggal, Keterangan, dan Nominal/Debit/Kredit.'
        );
      }
      setRows(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membaca file mutasi');
      setRows([]);
    } finally {
      setBusy(false);
    }
  };

  const loadSampleStatement = () => {
    const sampleCsv = [
      'Tanggal;Keterangan;Debit;Kredit',
      '2026-12-15;QRIS KOPI KENANGAN;32000;0',
      '2026-12-16;GRAB BIKE KANTOR;24000;0',
      '2026-12-17;TRANSFER MASUK FREELANCE;0;750000',
      '2026-12-18;INDOMARET BELANJA HARIAN;68500;0',
    ].join('\n');
    const parsed = parseStatementMatrix(parseCsvText(sampleCsv), categories);
    setFileName('contoh-mutasi-bca.csv');
    setError(null);
    setRows(parsed);
  };

  const updateRowCategory = (tempId: string, categoryId: string) => {
    setRows((prev) =>
      prev.map((r) => (r.tempId === tempId ? { ...r, categoryId } : r))
    );
  };

  const removeRow = (tempId: string) => {
    setRows((prev) => prev.filter((r) => r.tempId !== tempId));
  };

  const handleImport = async () => {
    if (!selectedAccountId || rows.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await addTransactionsBulk(
        uid,
        selectedAccountId,
        rows.map((r) => ({
          type: r.type,
          amount: r.amount,
          categoryId: r.categoryId,
          note: r.note,
          date: r.date,
        }))
      );
      setRows([]);
      setFileName('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan mutasi ke Firebase');
    } finally {
      setBusy(false);
    }
  };

  return (
    <LiquidModal
      open={open}
      title="Import Mutasi Bank / E-Wallet"
      subtitle="Unggah file .CSV atau .XLSX dari m-Banking / e-wallet untuk masuk sekaligus"
      onClose={onClose}
    >
      <div className="space-y-3.5">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Masukkan ke Akun
          </label>
          <select
            value={selectedAccountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="liquid-input"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id} className="text-slate-900">
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <label className="liquid-glass-tile flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-dashed px-4 py-5 text-center transition hover:scale-[1.01]">
          <Upload className="h-5 w-5 text-sky-600 dark:text-sky-400" />
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            {fileName ? `File: ${fileName}` : 'Pilih file .csv atau .xlsx'}
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Mendukung kolom Tanggal, Keterangan, Debit/Kredit atau Nominal
          </span>
          <input
            type="file"
            accept=".csv,.tsv,.txt,.xlsx"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
            }}
          />
        </label>

        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={loadSampleStatement}
            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Muat contoh mutasi CSV
          </button>
          {rows.length > 0 && (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {rows.length} baris siap diimpor
            </span>
          )}
        </div>

        {error && (
          <p className="rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </p>
        )}

        {rows.length > 0 && (
          <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
            {rows.map((r) => (
              <div
                key={r.tempId}
                className="liquid-glass-tile flex items-center justify-between gap-2 rounded-2xl px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                    {r.note}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      {formatShortDate(r.date)}
                    </span>
                    <select
                      value={r.categoryId ?? ''}
                      onChange={(e) => updateRowCategory(r.tempId, e.target.value)}
                      className="rounded-lg bg-white/60 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 outline-none dark:bg-white/10 dark:text-slate-200"
                    >
                      {categories
                        .filter((c) => c.type === r.type)
                        .map((c) => (
                          <option key={c.id} value={c.id} className="text-slate-900">
                            {c.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`text-xs font-bold ${
                      r.type === 'income'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {r.type === 'income' ? '+' : '-'}
                    {formatIDR(r.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeRow(r.tempId)}
                    aria-label="Hapus baris"
                    className="rounded-full p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          disabled={busy || rows.length === 0}
          onClick={handleImport}
          className="liquid-button-primary inline-flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-bold disabled:opacity-50"
        >
          <CheckCircle2 className="h-4 w-4" />
          {busy ? 'Menyimpan...' : `Impor ${rows.length} Transaksi`}
        </button>
      </div>
    </LiquidModal>
  );
}
