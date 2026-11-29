// A small, strict CSV reader and writer (RFC 4180 plus the quirks real
// exports have). No dependencies.

export type ParsedCsv = {
  headers: string[];
  rows: string[][];
  /** Rows dropped because they were completely empty. */
  blankRows: number;
  delimiter: string;
};

function detectDelimiter(sample: string): string {
  // Look at the first line outside quotes and pick the most common candidate.
  const candidates = [",", ";", "\t", "|"];
  let line = "";
  let inQuotes = false;
  for (const ch of sample) {
    if (ch === '"') inQuotes = !inQuotes;
    if (!inQuotes && (ch === "\n" || ch === "\r")) break;
    line += ch;
  }
  let best = ",";
  let bestCount = 0;
  for (const c of candidates) {
    let count = 0;
    let q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (!q && ch === c) count++;
    }
    if (count > bestCount) {
      best = c;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Parse CSV text. Handles a UTF-8 BOM, quoted fields, doubled quotes inside
 * quotes, commas and line breaks inside quotes, CRLF / LF / CR line endings,
 * and a missing final newline.
 */
export function parseCsv(input: string, opts: { delimiter?: string; maxRows?: number } = {}): ParsedCsv {
  let text = input;
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const delimiter = opts.delimiter ?? detectDelimiter(text.slice(0, 10_000));
  const maxRows = opts.maxRows ?? Infinity;

  const records: string[][] = [];
  let field = "";
  let record: string[] = [];
  let inQuotes = false;
  let fieldStarted = false;
  let i = 0;
  const n = text.length;

  const endField = () => {
    record.push(field);
    field = "";
    fieldStarted = false;
  };
  const endRecord = () => {
    endField();
    records.push(record);
    record = [];
  };

  while (i < n) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
      i += 1;
      continue;
    }
    if (ch === delimiter) {
      endField();
      i += 1;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      endRecord();
      if (ch === "\r" && text[i + 1] === "\n") i += 2;
      else i += 1;
      if (records.length > maxRows + 1) break;
      continue;
    }
    field += ch;
    fieldStarted = true;
    i += 1;
  }
  if (field !== "" || fieldStarted || record.length > 0) endRecord();

  let blankRows = 0;
  const nonBlank = records.filter((r) => {
    const blank = r.every((c) => c.trim() === "");
    if (blank) blankRows++;
    return !blank;
  });
  const [headerRow = [], ...body] = nonBlank;
  const headers = headerRow.map((h, idx) => h.trim() || `Column ${idx + 1}`);
  const width = headers.length;
  const rows = body.slice(0, maxRows).map((r) => {
    if (r.length === width) return r;
    if (r.length > width) return r.slice(0, width);
    return [...r, ...Array.from({ length: width - r.length }, () => "")];
  });
  return { headers, rows, blankRows, delimiter };
}

/**
 * Cells that start with = + - @ (or a tab/CR) are treated as formulas by
 * Excel and Sheets. Prefix them with an apostrophe so an exported donor name
 * like "=HYPERLINK(...)" stays text. Plain numbers are left alone.
 */
function neutralizeFormula(value: string): string {
  if (/^[=+\-@\t\r]/.test(value) && !/^[+-]?\d+(\.\d+)?$/.test(value)) return "'" + value;
  return value;
}

export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    if (v === null || v === undefined) return "";
    const s = typeof v === "number" ? String(v) : neutralizeFormula(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(cell).join(","), ...rows.map((r) => r.map(cell).join(","))];
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
