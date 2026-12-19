import { getTodayDateKey } from './format';
import type { Category } from './types';

export interface ParsedStatementRow {
  tempId: string;
  date: string;
  type: 'expense' | 'income';
  amount: number;
  note: string;
  categoryId: string | null;
}

export function guessCategoryId(
  note: string,
  type: 'expense' | 'income',
  categories: Category[]
): string | null {
  const lower = note.toLowerCase();
  const byType = categories.filter((c) => c.type === type);
  if (byType.length === 0) return null;

  const rules: [RegExp, string[]][] =
    type === 'income'
      ? [
          [/gaji|payroll|salary|tunjangan|bonus/, ['cat_salary', 'gaji']],
          [/freelance|proyek|project|invoice|jasa|komisi/, ['cat_freelance', 'freelance']],
        ]
      : [
          [/kopi|coffee|starbucks|kenangan|fore|makan|resto|warung|cafe|bakso|mie|nasi|gofood|grabfood|shopeefood/, ['cat_food', 'makan']],
          [/grab|gojek|ojek|bensin|pertamina|shell|spbu|tol|parkir|kereta|kai|mrt|transjakarta|tiket/, ['cat_transport', 'transport']],
          [/pln|listrik|pdam|air|internet|indihome|biznet|wifi|pulsa|telkomsel|xl|indosat|tagihan|bpjs/, ['cat_bills', 'tagihan']],
          [/indomaret|alfamart|supermarket|hypermart|shopee|tokopedia|lazada|blibli|belanja|uniqlo/, ['cat_shop', 'belanja']],
          [/netflix|spotify|bioskop|cgv|xxi|game|steam|hiburan|youtube/, ['cat_fun', 'hiburan']],
          [/apotek|kimia farma|halodoc|klinik|rumah sakit|dokter|obat|sehat/, ['cat_health', 'kesehatan']],
        ];

  for (const [pattern, hints] of rules) {
    if (pattern.test(lower)) {
      const match = byType.find(
        (c) => hints.includes(c.id) || hints.some((h) => c.name.toLowerCase().includes(h))
      );
      if (match) return match.id;
    }
  }

  return byType[0].id;
}

export function parseCsvText(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '').trim();
  if (!clean) return [];

  const firstLine = clean.split(/\r?\n/)[0] ?? '';
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  const semiCount = (firstLine.match(/;/g) ?? []).length;
  const tabCount = (firstLine.match(/\t/g) ?? []).length;
  const delimiter = tabCount > commaCount && tabCount > semiCount ? '\t' : semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (ch === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (!inQuotes && ch === delimiter) {
      row.push(cell.trim());
      cell = '';
      continue;
    }

    if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && next === '\n') i++;
      row.push(cell.trim());
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
      cell = '';
      continue;
    }

    cell += ch;
  }

  row.push(cell.trim());
  if (row.some((v) => v !== '')) rows.push(row);
  return rows;
}

function parseAmountValue(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw;
  }
  const str = String(raw ?? '').trim();
  if (!str) return 0;

  const isNegative = /^\(.*\)$/.test(str) || str.startsWith('-') || /\bDB\b/i.test(str);
  let cleaned = str.replace(/[^\d.,]/g, '');
  if (!cleaned) return 0;

  // Handle Indonesian "125.000,00" or US "125,000.00"
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(/,\d{1,2}$/, '');
  } else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, '').replace(/\.\d{1,2}$/, '');
  } else if (/^\d+[.,]\d{2}$/.test(cleaned)) {
    cleaned = cleaned.replace(/[.,]\d{2}$/, '');
  } else {
    cleaned = cleaned.replace(/[.,]/g, '');
  }

  const num = Number(cleaned);
  if (!Number.isFinite(num) || num === 0) return 0;
  return isNegative ? -Math.abs(num) : Math.abs(num);
}

function parseDateValue(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(raw ?? '').trim();
  if (!str) return getTodayDateKey();

  // YYYY-MM-DD or YYYY/MM/DD
  const iso = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (dmy) {
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${year}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }

  // DD/MM (e.g. BCA CSV often uses 18/12)
  const dm = str.match(/^(\d{1,2})[-/](\d{1,2})$/);
  if (dm) {
    const year = new Date().getFullYear();
    return `${year}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}`;
  }

  return getTodayDateKey();
}

export function parseStatementMatrix(
  matrix: unknown[][],
  categories: Category[]
): ParsedStatementRow[] {
  if (matrix.length === 0) return [];

  // Locate header row among first 8 rows
  let headerIdx = -1;
  let colDate = -1;
  let colNote = -1;
  let colAmount = -1;
  let colDebit = -1;
  let colCredit = -1;
  let colType = -1;

  for (let r = 0; r < Math.min(8, matrix.length); r++) {
    const cells = matrix[r].map((c) => String(c ?? '').trim().toLowerCase());
    const dateIdx = cells.findIndex((c) => /^(tgl|tanggal|date|waktu|posting)/.test(c) || c.includes('tanggal'));
    const noteIdx = cells.findIndex((c) =>
      /(keterangan|deskripsi|uraian|catatan|description|merchant|berita|remark|memo)/.test(c)
    );
    const debitIdx = cells.findIndex((c) => /^(debit|keluar|pengeluaran|debet)/.test(c));
    const creditIdx = cells.findIndex((c) => /^(kredit|credit|masuk|pemasukan)/.test(c));
    const amountIdx = cells.findIndex((c) => /(nominal|jumlah|amount|mutasi|nilai)/.test(c));
    const typeIdx = cells.findIndex((c) => /^(tipe|type|jenis|db\/cr|dc)$/.test(c));

    if (dateIdx !== -1 && (amountIdx !== -1 || debitIdx !== -1 || creditIdx !== -1)) {
      headerIdx = r;
      colDate = dateIdx;
      colNote = noteIdx;
      colAmount = amountIdx;
      colDebit = debitIdx;
      colCredit = creditIdx;
      colType = typeIdx;
      break;
    }
  }

  const startRow = headerIdx === -1 ? 0 : headerIdx + 1;
  if (headerIdx === -1) {
    // Fallback positional: [date, note, amount] or [date, note, debit, credit]
    colDate = 0;
    colNote = 1;
    colAmount = 2;
  }

  const results: ParsedStatementRow[] = [];

  for (let r = startRow; r < matrix.length; r++) {
    const row = matrix[r];
    if (!row || row.every((v) => String(v ?? '').trim() === '')) continue;

    const date = parseDateValue(row[colDate]);
    const note =
      colNote !== -1 && row[colNote] !== undefined
        ? String(row[colNote]).trim()
        : 'Mutasi rekening';

    let type: 'expense' | 'income' = 'expense';
    let amount = 0;

    if (colDebit !== -1 || colCredit !== -1) {
      const debitVal = colDebit !== -1 ? Math.abs(parseAmountValue(row[colDebit])) : 0;
      const creditVal = colCredit !== -1 ? Math.abs(parseAmountValue(row[colCredit])) : 0;
      if (creditVal > 0 && debitVal === 0) {
        type = 'income';
        amount = creditVal;
      } else if (debitVal > 0) {
        type = 'expense';
        amount = debitVal;
      }
    }

    if (amount === 0 && colAmount !== -1) {
      const rawCell = row[colAmount];
      const parsed = parseAmountValue(rawCell);
      const rawStr = String(rawCell ?? '');
      const typeStr = colType !== -1 ? String(row[colType] ?? '').toLowerCase() : '';

      if (
        /\bCR\b/i.test(rawStr) ||
        /(cr|kredit|credit|masuk|income)/.test(typeStr) ||
        (parsed > 0 && !/\bDB\b/i.test(rawStr) && !/(db|debit|keluar|expense)/.test(typeStr) && typeStr !== '')
      ) {
        type = 'income';
        amount = Math.abs(parsed);
      } else if (parsed < 0 || /\bDB\b/i.test(rawStr) || /(db|debit|keluar|expense)/.test(typeStr)) {
        type = 'expense';
        amount = Math.abs(parsed);
      } else {
        // Default positive single-column mutasi: treat as expense unless note suggests income
        type = /(gaji|payroll|top up|terima|refund|cashback|masuk)/i.test(note)
          ? 'income'
          : 'expense';
        amount = Math.abs(parsed);
      }
    }

    if (amount <= 0) continue;

    results.push({
      tempId: `imp_${r}_${Math.random().toString(36).slice(2, 7)}`,
      date,
      type,
      amount: Math.round(amount),
      note: note.slice(0, 120) || 'Mutasi rekening',
      categoryId: guessCategoryId(note, type, categories),
    });
  }

  return results;
}
