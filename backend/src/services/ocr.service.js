import { query } from '../config/db.config.js';

/**
 * Optional prescription OCR. No OCR engine is bundled: the deployment can plug
 * one in (Tesseract, a cloud vision API, a phone camera app) and pass the raw
 * text here. What this service does own is the part that must be correct:
 * fuzzy matching of extracted lines against the medicine catalogue, using the
 * database's trigram index. Unmatched lines are returned for manual entry, never
 * silently guessed into a bill.
 */
export async function matchText({ prescriptionId, rawText, engine = 'manual' }) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 2)
    .slice(0, 60);

  const matched = [];
  for (const line of lines) {
    const { rows } = await query(
      `SELECT medicine_id, sku, name, similarity(name, $1) AS score
         FROM inventory.medicines
        WHERE is_active AND (name % $1 OR sku ILIKE $2)
        ORDER BY score DESC LIMIT 3`,
      [line, `%${line}%`],
    );
    matched.push({
      raw: line,
      medicine_id: rows[0]?.medicine_id || null,
      name: rows[0]?.name || null,
      score: rows[0] ? Number(rows[0].score).toFixed(3) : null,
      alternatives: rows.slice(1).map((row) => ({ medicine_id: row.medicine_id, name: row.name })),
    });
  }

  if (prescriptionId) {
    await query(
      `INSERT INTO sales.prescription_ocr (prescription_id, raw_text, confidence, matched, engine)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        prescriptionId,
        rawText,
        matched.length ? (matched.filter((m) => m.medicine_id).length / matched.length) * 100 : 0,
        JSON.stringify(matched),
        engine,
      ],
    );
  }

  return { lines: matched, engine, note: 'Unmatched lines must be entered manually.' };
}
