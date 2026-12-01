import { getDocument, PasswordResponses } from 'pdfjs-dist/legacy/build/pdf.mjs';

const MAX_PAGES = 60;

function httpError(name, message, statusCode) {
  return Object.assign(new Error(message), { name, statusCode });
}

/**
 * Extracts text from a PDF as visual lines (items grouped by their baseline), top to bottom.
 * Wide horizontal gaps become double spaces so table columns stay separable.
 * Throws a 422 `PasswordRequired` / `PasswordIncorrect` error for protected files.
 */
export async function extractPdfLines(buffer, password) {
  let doc;
  try {
    doc = await getDocument({
      data: new Uint8Array(buffer),
      password: password || undefined,
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: false,
      verbosity: 0,
    }).promise;
  } catch (err) {
    if (err?.name === 'PasswordException') {
      throw err.code === PasswordResponses.INCORRECT_PASSWORD
        ? httpError('PasswordIncorrect', 'Incorrect PDF password', 422)
        : httpError('PasswordRequired', 'This PDF is password-protected. Enter its password to import it.', 422);
    }
    throw httpError('InvalidPdf', 'Could not read this file as a PDF', 400);
  }

  const lines = [];
  try {
    const pages = Math.min(doc.numPages, MAX_PAGES);
    for (let n = 1; n <= pages; n++) {
      const page = await doc.getPage(n);
      const { items } = await page.getTextContent();
      const rows = [];
      for (const item of items) {
        if (!item.str || !item.str.trim()) continue;
        const x = item.transform[4];
        const y = item.transform[5];
        let row = rows.find((r) => Math.abs(r.y - y) <= 2.5);
        if (!row) {
          row = { y, items: [] };
          rows.push(row);
        }
        row.items.push({ x, str: item.str, width: item.width || 0 });
      }
      rows.sort((a, b) => b.y - a.y);
      for (const row of rows) {
        row.items.sort((a, b) => a.x - b.x);
        let text = '';
        let lastEnd = null;
        for (const it of row.items) {
          if (lastEnd != null) {
            const gap = it.x - lastEnd;
            text += gap > 12 ? '  ' : gap > 1.5 ? ' ' : '';
          }
          text += it.str;
          lastEnd = it.x + it.width;
        }
        const clean = text.replace(/[ \t]{3,}/g, '  ').trim();
        if (clean) lines.push(clean);
      }
      page.cleanup();
    }
  } finally {
    await doc.destroy();
  }
  return lines;
}
