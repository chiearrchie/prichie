import { getTodayDateKey } from './format';
import { parseReceiptText, type OcrScanResult } from './ocr-parser';
import { guessCategoryId } from './statement-parser';
import type { Category } from './types';

function buildVisionPrompt(categories: Category[]): string {
  const catNames = categories.map((c) => `${c.name} (${c.type})`).join(', ');
  return [
    'Baca gambar struk belanja atau screenshot bukti transfer/QRIS Indonesia ini.',
    'Kembalikan HANYA JSON valid dengan format:',
    '{"type":"expense"|"income","amount":number,"date":"YYYY-MM-DD","note":"nama merchant/keterangan singkat","categoryName":"pilih salah satu"}',
    `Daftar kategori tersedia: ${catNames}.`,
    `Jika tanggal tidak terlihat, gunakan "${getTodayDateKey()}".`,
    'Nominal harus berupa angka bulat Rupiah tanpa titik/koma.',
  ].join('\n');
}

function matchCategory(
  categoryName: string | undefined,
  note: string,
  type: 'expense' | 'income',
  categories: Category[]
): string | null {
  if (categoryName) {
    const lower = categoryName.toLowerCase();
    const direct = categories.find(
      (c) => c.type === type && c.name.toLowerCase().includes(lower)
    );
    if (direct) return direct.id;
  }
  return guessCategoryId(note, type, categories);
}

export async function scanReceiptImageClient({
  dataUrl,
  mimeType,
  apiKey,
  categories,
  onProgress,
}: {
  dataUrl: string;
  mimeType: string;
  apiKey: string;
  categories: Category[];
  onProgress?: (msg: string) => void;
}): Promise<OcrScanResult> {
  const cleanKey = apiKey.trim();
  const rawBase64 = dataUrl.replace(/^data:[^;]+;base64,/, '');

  if (cleanKey.startsWith('AIza')) {
    onProgress?.('Membaca struk dengan Gemini Vision...');
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(cleanKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: buildVisionPrompt(categories) },
                { inline_data: { mime_type: mimeType, data: rawBase64 } },
              ],
            },
          ],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    );

    if (!res.ok) {
      throw new Error(`Gemini Vision gagal (${res.status}), beralih ke OCR lokal`);
    }

    const json = await res.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    const parsed = JSON.parse(text);
    const type = parsed.type === 'income' ? 'income' : 'expense';
    const note = String(parsed.note || 'Scan Struk').slice(0, 60);
    return {
      type,
      amount: Math.max(0, Math.round(Number(parsed.amount) || 0)),
      date: String(parsed.date || getTodayDateKey()),
      note,
      categoryId: matchCategory(parsed.categoryName, note, type, categories),
      engine: 'gemini',
    };
  }

  if (cleanKey) {
    onProgress?.('Membaca struk dengan OpenAI Vision...');
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cleanKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: buildVisionPrompt(categories) },
              {
                type: 'image_url',
                image_url: { url: `data:${mimeType};base64,${rawBase64}` },
              },
            ],
          },
        ],
      }),
    });

    if (!res.ok) {
      throw new Error(`OpenAI Vision gagal (${res.status}), beralih ke OCR lokal`);
    }

    const json = await res.json();
    const content = json?.choices?.[0]?.message?.content ?? '{}';
    const parsed = JSON.parse(content);
    const type = parsed.type === 'income' ? 'income' : 'expense';
    const note = String(parsed.note || 'Scan Struk').slice(0, 60);
    return {
      type,
      amount: Math.max(0, Math.round(Number(parsed.amount) || 0)),
      date: String(parsed.date || getTodayDateKey()),
      note,
      categoryId: matchCategory(parsed.categoryName, note, type, categories),
      engine: 'openai',
    };
  }

  // Offline local OCR via Tesseract.js
  onProgress?.('Menjalankan OCR lokal offline...');
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  const {
    data: { text },
  } = await worker.recognize(dataUrl);
  await worker.terminate();

  return parseReceiptText(text, categories);
}
