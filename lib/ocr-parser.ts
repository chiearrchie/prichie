import { getTodayDateKey } from './format';
import { guessCategoryId } from './statement-parser';
import type { Category } from './types';

export interface OcrScanResult {
  type: 'expense' | 'income';
  amount: number;
  date: string;
  note: string;
  categoryId: string | null;
  engine: 'gemini' | 'openai' | 'local-ocr';
  rawText?: string;
}

const INDONESIAN_MONTHS: Record<string, string> = {
  jan: '01',
  januari: '01',
  feb: '02',
  februari: '02',
  mar: '03',
  maret: '03',
  apr: '04',
  april: '04',
  mei: '05',
  may: '05',
  jun: '06',
  juni: '06',
  jul: '07',
  juli: '07',
  agu: '08',
  ags: '08',
  agustus: '08',
  aug: '08',
  sep: '09',
  sept: '09',
  september: '09',
  okt: '10',
  oct: '10',
  oktober: '10',
  nov: '11',
  november: '11',
  des: '12',
  dec: '12',
  desember: '12',
};

function parseReceiptAmountToken(token: string): number {
  let clean = token.replace(/[^\d.,]/g, '');
  if (!clean) return 0;

  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(clean)) {
    clean = clean.replace(/\./g, '').replace(/,\d{1,2}$/, '');
  } else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(clean)) {
    clean = clean.replace(/,/g, '').replace(/\.\d{1,2}$/, '');
  } else if (/^\d+[.,]\d{2}$/.test(clean)) {
    clean = clean.replace(/[.,]\d{2}$/, '');
  } else {
    clean = clean.replace(/[.,]/g, '');
  }

  const num = Number(clean);
  if (!Number.isFinite(num) || num < 500 || num > 500_000_000) return 0;
  return Math.round(num);
}

function extractDateFromText(text: string): string {
  const iso = text.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }

  const dmy = text.match(/\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2}|\d{2})\b/);
  if (dmy) {
    const y = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    const m = Number(dmy[2]);
    const d = Number(dmy[1]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const idMonth = text.match(
    /\b(\d{1,2})\s+(januari|jan|februari|feb|maret|mar|april|apr|mei|may|juni|jun|juli|jul|agustus|ags|agu|aug|september|sept|sep|oktober|okt|oct|november|nov|desember|des|dec)\s+(20\d{2})\b/i
  );
  if (idMonth) {
    const m = INDONESIAN_MONTHS[idMonth[2].toLowerCase()];
    if (m) {
      return `${idMonth[3]}-${m}-${idMonth[1].padStart(2, '0')}`;
    }
  }

  return getTodayDateKey();
}

export function parseReceiptText(rawText: string, categories: Category[]): OcrScanResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const fullLower = rawText.toLowerCase();
  const isIncome =
    /(uang masuk|transfer masuk|berhasil diterima|pembayaran diterima|top up berhasil|dana masuk)/.test(
      fullLower
    );
  const type: 'expense' | 'income' = isIncome ? 'income' : 'expense';

  let bestAmount = 0;

  // Pass 1: priority lines (TOTAL / NOMINAL / BAYAR / JUMLAH / RP)
  for (const line of lines) {
    if (/(grand\s*total|total\s*bayar|total\s*belanja|total|nominal|jumlah|tagihan|bayar|qris|rp\s*\d)/i.test(line)) {
      if (/(kembali|change|kembalian|poin|point|npwp|telp|hp|no\.|ref)/i.test(line)) continue;
      const matches = line.match(/(?:rp\.?\s*)?\d[\d.,]{2,}/gi) ?? [];
      for (const m of matches) {
        const val = parseReceiptAmountToken(m);
        if (val > bestAmount) bestAmount = val;
      }
    }
  }

  // Pass 2: fallback to largest currency-like number
  if (bestAmount === 0) {
    for (const line of lines) {
      if (/(npwp|telp|fax|ref|id\s*transaksi|no\.|wa\b)/i.test(line)) continue;
      const matches = line.match(/\d{1,3}(?:[.,]\d{3})+/g) ?? [];
      for (const m of matches) {
        const val = parseReceiptAmountToken(m);
        if (val > bestAmount) bestAmount = val;
      }
    }
  }

  // Pick merchant/note from meaningful top lines
  const ignoredHeading = /^(struk|receipt|bukti|transaksi|berhasil|sukses|qris|pt\.|cv\.|jl\.|jalan|telp|npwp|\d+)$/i;
  const candidateNote =
    lines.find(
      (l) =>
        l.length >= 3 &&
        l.length <= 45 &&
        !ignoredHeading.test(l) &&
        !/^rp\s*\d/i.test(l) &&
        !/^\d{2}[-/]\d{2}/.test(l)
    ) ?? 'Scan Struk / QRIS';

  const note = candidateNote.replace(/\s+/g, ' ').slice(0, 60);
  const date = extractDateFromText(rawText);
  const categoryId = guessCategoryId(`${note} ${rawText}`, type, categories);

  return {
    type,
    amount: bestAmount,
    date,
    note,
    categoryId,
    engine: 'local-ocr',
    rawText,
  };
}
