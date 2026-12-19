'use client';

import { useEffect, useState } from 'react';
import { Camera, KeyRound, ScanLine, Sparkles } from 'lucide-react';
import { LiquidModal } from '@/components/glass/LiquidModal';
import { scanReceiptImageClient } from '@/lib/client-ocr';
import { addTransaction } from '@/lib/firestore-service';
import { getTodayDateKey } from '@/lib/format';
import type { Account, Category } from '@/lib/types';

export function ScanReceiptModal({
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
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [showKeyBox, setShowKeyBox] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState('');
  const [engineUsed, setEngineUsed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [categoryId, setCategoryId] = useState(
    categories.find((c) => c.type === 'expense')?.id ?? ''
  );
  const [date, setDate] = useState(getTodayDateKey());
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const savedKey = window.localStorage.getItem('prichie-ocr-key') ?? '';
    if (savedKey) setApiKey(savedKey);
  }, []);

  const handleApiKeyChange = (val: string) => {
    setApiKey(val);
    window.localStorage.setItem('prichie-ocr-key', val.trim());
  };

  const applyScannedFields = (res: {
    type: 'expense' | 'income';
    amount: number;
    date: string;
    note: string;
    categoryId: string | null;
    engine: string;
  }) => {
    setType(res.type);
    setAmount(res.amount > 0 ? String(res.amount) : '');
    setDate(res.date || getTodayDateKey());
    setNote(res.note || '');
    if (res.categoryId) {
      setCategoryId(res.categoryId);
    }
    setEngineUsed(res.engine);
  };

  const runScan = async (file: File) => {
    setError(null);
    setEngineUsed(null);
    setScanning(true);
    setScanStatus('Membaca gambar...');

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
        reader.readAsDataURL(file);
      });
      setPreviewUrl(dataUrl);

      let result;
      try {
        result = await scanReceiptImageClient({
          dataUrl,
          mimeType: file.type || 'image/jpeg',
          apiKey,
          categories,
          onProgress: setScanStatus,
        });
      } catch (aiErr) {
        setError(aiErr instanceof Error ? aiErr.message : 'Beralih ke OCR lokal...');
        result = await scanReceiptImageClient({
          dataUrl,
          mimeType: file.type || 'image/jpeg',
          apiKey: '',
          categories,
          onProgress: setScanStatus,
        });
      }

      applyScannedFields(result);
      setScanStatus(
        result.amount > 0
          ? result.engine === 'local-ocr'
            ? 'Berhasil diekstrak dengan OCR lokal'
            : `Berhasil dibaca dengan ${result.engine.toUpperCase()}`
          : 'Teks terbaca, silakan lengkapi nominal secara manual'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memindai struk');
    } finally {
      setScanning(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount.replace(/[^\d]/g, ''));
    const chosenAcc = accountId || accounts[0]?.id;
    if (!numeric || numeric <= 0 || !chosenAcc) return;

    setSaving(true);
    setError(null);
    try {
      await addTransaction(uid, {
        type,
        amount: numeric,
        accountId: chosenAcc,
        categoryId: categoryId || categories.find((c) => c.type === type)?.id || null,
        note: note || 'Scan Struk',
        date,
      });
      setPreviewUrl(null);
      setAmount('');
      setNote('');
      setEngineUsed(null);
      setScanStatus('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan transaksi');
    } finally {
      setSaving(false);
    }
  };

  return (
    <LiquidModal
      open={open}
      title="Scan Struk & Bukti Transfer"
      subtitle="Baca foto struk belanja atau screenshot QRIS otomatis (AI Vision / OCR Lokal)"
      onClose={onClose}
    >
      <div className="space-y-3.5">
        <label className="liquid-glass-tile flex cursor-pointer items-center justify-center gap-3 rounded-2xl border-dashed px-4 py-4 transition hover:scale-[1.01]">
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt="Preview struk"
              className="h-16 w-16 rounded-xl object-cover shadow-sm"
            />
          ) : (
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <Camera className="h-5 w-5" />
            </div>
          )}
          <div className="text-left">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              {scanning ? scanStatus : 'Pilih foto struk atau screenshot QRIS'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {engineUsed
                ? `Terbaca via ${engineUsed === 'local-ocr' ? 'OCR Lokal (Offline)' : engineUsed.toUpperCase()}`
                : 'Bekerja offline otomatis, atau pakai Gemini/OpenAI Key untuk akurasi AI'}
            </p>
          </div>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) runScan(f);
            }}
          />
        </label>

        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowKeyBox((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 hover:underline dark:text-sky-400"
          >
            <KeyRound className="h-3 w-3" />
            {showKeyBox ? 'Sembunyikan API Key' : 'Pakai Gemini / OpenAI API Key (Opsional)'}
          </button>
          {scanStatus && !scanning && (
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
              <Sparkles className="h-3 w-3" />
              {scanStatus}
            </span>
          )}
        </div>

        {showKeyBox && (
          <div>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => handleApiKeyChange(e.target.value)}
              placeholder="Tempel Gemini Key (AIza...) atau OpenAI Key (sk-...)"
              className="liquid-input text-xs"
            />
          </div>
        )}

        {error && (
          <p className="rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </p>
        )}

        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Tipe
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as 'expense' | 'income')}
                className="liquid-input"
              >
                <option value="expense" className="text-slate-900">Pengeluaran</option>
                <option value="income" className="text-slate-900">Pemasukan</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Nominal (Rp)
              </label>
              <input
                type="number"
                min={1}
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="liquid-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Akun
              </label>
              <select
                value={accountId || accounts[0]?.id || ''}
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
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Kategori
              </label>
              <select
                value={categoryId || categories.find((c) => c.type === type)?.id || ''}
                onChange={(e) => setCategoryId(e.target.value)}
                className="liquid-input"
              >
                {categories
                  .filter((c) => c.type === type)
                  .map((c) => (
                    <option key={c.id} value={c.id} className="text-slate-900">
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Tanggal
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="liquid-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Merchant / Catatan
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Nama toko / catatan"
                className="liquid-input"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={scanning || saving}
            className="liquid-button-primary inline-flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-bold disabled:opacity-50"
          >
            <ScanLine className="h-4 w-4" />
            {saving ? 'Menyimpan...' : 'Simpan Hasil Scan'}
          </button>
        </form>
      </div>
    </LiquidModal>
  );
}
