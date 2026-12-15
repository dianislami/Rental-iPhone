import {
  Branch,
  CustomerSurveyRecord,
  ExpenseRecord,
  extractRentalFine,
  getPaidFineAmount,
  getRecordedCancelRefundAmount,
  getRemainingCancelRefund,
  getRemainingFineReceivable,
  getRentalCancellationBreakdown,
  getRentalRemainingReceivable,
  getUntrackedLegacyDp,
  normalizePaymentHistory,
  normalizeProofAttachments,
  ProofAttachment,
  ProofBucket,
  RentalTransaction,
} from "@/lib/admin-types";
import { getBranchDisplayName } from "@/lib/public-data";
import {
  buildMonthlyFinanceSeries,
  computeFinanceAnalytics,
  extractExpenseCategory,
  FinanceAnalyticsResult,
} from "@/lib/finance-analytics";

const EXCEL_PROOF_URL_EXPIRES_SECONDS = 7 * 24 * 60 * 60; // 7 hari

async function fetchProofSignedUrlMap(
  bucket: ProofBucket,
  paths: string[]
): Promise<Record<string, string>> {
  const uniquePaths = Array.from(
    new Set(paths.map((p) => p.trim()).filter(Boolean))
  );
  if (uniquePaths.length === 0) return {};

  const urlMap: Record<string, string> = {};
  const chunkSize = 50;

  for (let i = 0; i < uniquePaths.length; i += chunkSize) {
    const batch = uniquePaths.slice(i, i + chunkSize);
    try {
      const res = await fetch("/api/proofs/signed-urls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bucket,
          paths: batch,
          expiresIn: EXCEL_PROOF_URL_EXPIRES_SECONDS,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json.urls) {
        Object.assign(urlMap, json.urls);
      }
    } catch {
      // Lanjutkan ekspor meski sebagian signed URL gagal diambil
    }
  }

  return urlMap;
}

interface ExcelCell {
  value: string | number;
  type?: "String" | "Number";
  styleId?: string;
  mergeAcross?: number;
  hyperlink?: string;
}

interface ExcelWorksheet {
  name: string;
  columnWidths: number[];
  rows: Array<{
    cells: ExcelCell[];
    height?: number;
  }>;
}

function escapeXml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sanitizeSheetName(name: string): string {
  // Excel sheet names max 31 chars and cannot contain : \ / ? * [ ]
  return (
    name
      .replace(/[:\\/?*\[\]]/g, " ")
      .trim()
      .slice(0, 31) || "Sheet1"
  );
}

function formatDateTimeId(isoStr: string | null | undefined): string {
  if (!isoStr) return "-";
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    return d.toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return isoStr;
  }
}

function formatPaymentStatusLabel(
  status: RentalTransaction["status_pembayaran"]
): string {
  if (status === "lunas") return "Lunas";
  if (status === "dp") return "DP";
  return "Belum Bayar";
}

function formatRentalStatusLabel(
  status: RentalTransaction["status_sewa"]
): string {
  if (status === "sedang_disewa") return "Sedang Disewa";
  if (status === "terjadwal") return "Terjadwal";
  if (status === "selesai") return "Selesai";
  return "Dibatalkan";
}

// ============================================================
// GENUINE OOXML (.xlsx) BUILDER (ZERO-DEPENDENCY PKZIP STORE)
// Menghasilkan file .xlsx standar resmi Microsoft Excel agar
// terbuka langsung tanpa peringatan format/ekstensi apa pun.
// ============================================================

const STYLE_INDEX_MAP: Record<string, number> = {
  Default: 0,
  Title: 1,
  Subtitle: 2,
  Header: 3,
  Cell: 4,
  CellAlt: 5,
  CellCenter: 6,
  CellCenterAlt: 7,
  Currency: 8,
  CurrencyAlt: 9,
  TotalLabel: 10,
  TotalCurrency: 11,
  TotalNumber: 12,
  SectionHeader: 13,
  Link: 14,
  LinkAlt: 15,
};

function colIndexToLetter(zeroBasedCol: number): string {
  let col = zeroBasedCol + 1;
  let letters = "";
  while (col > 0) {
    const rem = (col - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    col = Math.floor((col - 1) / 26);
  }
  return letters;
}

function buildStylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="8">
    <font><sz val="10"/><color rgb="FF1D1D1F"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FF0071E3"/><name val="Calibri"/></font>
    <font><i/><sz val="10"/><color rgb="FF6E6E73"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF1D1D1F"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF0071E3"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF0071E3"/><name val="Calibri"/></font>
    <font><u/><sz val="10"/><color rgb="FF0071E3"/><name val="Calibri"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0071E3"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF5F8FF"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE8F2FF"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="4">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FF298CEB"/></left>
      <right style="thin"><color rgb="FF298CEB"/></right>
      <top style="thin"><color rgb="FF005BB5"/></top>
      <bottom style="thin"><color rgb="FF005BB5"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FFE5E5EA"/></left>
      <right style="thin"><color rgb="FFE5E5EA"/></right>
      <top style="thin"><color rgb="FFE5E5EA"/></top>
      <bottom style="thin"><color rgb="FFE5E5EA"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left/><right/>
      <top style="thin"><color rgb="FF0071E3"/></top>
      <bottom style="medium"><color rgb="FF0071E3"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="16">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="2" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="2" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="2" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="2" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="3" fontId="0" fillId="0" borderId="2" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="3" fontId="0" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="4" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="3" fontId="5" fillId="4" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="4" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="6" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="7" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="7" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`;
}

function buildWorksheetXml(sheet: ExcelWorksheet): {
  xml: string;
  relsXml: string | null;
} {
  const colsXml =
    sheet.columnWidths.length > 0
      ? `<cols>${sheet.columnWidths
          .map((w, idx) => {
            const charWidth = Math.max(6, Math.round((w / 6.2) * 100) / 100);
            return `<col min="${idx + 1}" max="${idx + 1}" width="${charWidth}" customWidth="1"/>`;
          })
          .join("")}</cols>`
      : "";

  const merges: string[] = [];
  const hyperlinks: Array<{ ref: string; rId: string; url: string }> = [];
  const rowsXml = sheet.rows
    .map((row, rIdx) => {
      const rowNum = rIdx + 1;
      const htAttr = row.height ? ` ht="${row.height}" customHeight="1"` : "";
      let colCursor = 0;
      const cellsParts: string[] = [];

      for (const cell of row.cells) {
        const startCol = colCursor;
        const ref = `${colIndexToLetter(startCol)}${rowNum}`;
        const styleIdx =
          cell.styleId && STYLE_INDEX_MAP[cell.styleId] !== undefined
            ? STYLE_INDEX_MAP[cell.styleId]
            : 0;
        const sAttr = styleIdx > 0 ? ` s="${styleIdx}"` : "";

        const dataType =
          cell.type ||
          (typeof cell.value === "number" && Number.isFinite(cell.value)
            ? "Number"
            : "String");

        if (dataType === "Number") {
          const numVal = Number(cell.value);
          const safeNum = Number.isFinite(numVal) ? numVal : 0;
          cellsParts.push(`<c r="${ref}"${sAttr}><v>${safeNum}</v></c>`);
        } else {
          const safeStr = escapeXml(cell.value);
          cellsParts.push(
            `<c r="${ref}" t="inlineStr"${sAttr}><is><t xml:space="preserve">${safeStr}</t></is></c>`
          );
        }

        if (
          cell.hyperlink &&
          /^https?:\/\//i.test(cell.hyperlink.trim())
        ) {
          const rId = `rId${hyperlinks.length + 1}`;
          hyperlinks.push({
            ref,
            rId,
            url: cell.hyperlink.trim(),
          });
        }

        const span =
          cell.mergeAcross && cell.mergeAcross > 0 ? cell.mergeAcross : 0;
        if (span > 0) {
          const endCol = startCol + span;
          merges.push(
            `<mergeCell ref="${ref}:${colIndexToLetter(endCol)}${rowNum}"/>`
          );
          for (let m = 1; m <= span; m++) {
            const mergedRef = `${colIndexToLetter(startCol + m)}${rowNum}`;
            cellsParts.push(`<c r="${mergedRef}"${sAttr}/>`);
          }
          colCursor += span + 1;
        } else {
          colCursor += 1;
        }
      }

      return `<row r="${rowNum}"${htAttr}>${cellsParts.join("")}</row>`;
    })
    .join("");

  const mergeXml =
    merges.length > 0
      ? `<mergeCells count="${merges.length}">${merges.join("")}</mergeCells>`
      : "";

  const hyperlinksXml =
    hyperlinks.length > 0
      ? `<hyperlinks>${hyperlinks
          .map((h) => `<hyperlink ref="${h.ref}" r:id="${h.rId}"/>`)
          .join("")}</hyperlinks>`
      : "";

  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  ${colsXml}
  <sheetData>${rowsXml}</sheetData>
  ${mergeXml}
  ${hyperlinksXml}
</worksheet>`;

  const relsXml =
    hyperlinks.length > 0
      ? `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${hyperlinks
  .map(
    (h) =>
      `  <Relationship Id="${h.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escapeXml(
        h.url
      )}" TargetMode="External"/>`
  )
  .join("\n")}
</Relationships>`
      : null;

  return { xml, relsXml };
}

// CRC-32 table for standard PKZIP entries
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipArchive(
  entries: Array<{ name: string; content: string }>
): Uint8Array {
  const encoder = new TextEncoder();
  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = encoder.encode(entry.content);
    const checksum = crc32(dataBytes);

    // Local File Header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // compression method: 0 (store)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // signature
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // compression: store
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralDirSize = centralParts.reduce((s, p) => s + p.length, 0);

  // End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralDirSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralDirSize + eocd.length;
  const result = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of localParts) {
    result.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    result.set(part, pos);
    pos += part.length;
  }
  result.set(eocd, pos);
  return result;
}

function buildXlsxBytes(sheets: ExcelWorksheet[]): Uint8Array {
  const usedNames = new Set<string>();
  const normalizedSheets = sheets.map((s, idx) => {
    const base = sanitizeSheetName(s.name);
    let candidate = base;
    let suffix = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      const tag = ` (${suffix++})`;
      candidate = `${base.slice(0, 31 - tag.length)}${tag}`;
    }
    usedNames.add(candidate.toLowerCase());
    return { ...s, name: candidate, sheetId: idx + 1 };
  });

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${normalizedSheets
  .map(
    (s) =>
      `  <Override PartName="/xl/worksheets/sheet${s.sheetId}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
  )
  .join("\n")}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
${normalizedSheets
  .map(
    (s) =>
      `    <sheet name="${escapeXml(s.name)}" sheetId="${s.sheetId}" r:id="rId${s.sheetId}"/>`
  )
  .join("\n")}
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${normalizedSheets
  .map(
    (s) =>
      `  <Relationship Id="rId${s.sheetId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${s.sheetId}.xml"/>`
  )
  .join("\n")}
  <Relationship Id="rId${normalizedSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const zipEntries: Array<{ name: string; content: string }> = [
    { name: "[Content_Types].xml", content: contentTypesXml },
    { name: "_rels/.rels", content: rootRelsXml },
    { name: "xl/workbook.xml", content: workbookXml },
    { name: "xl/_rels/workbook.xml.rels", content: workbookRelsXml },
    { name: "xl/styles.xml", content: buildStylesXml() },
  ];

  for (const s of normalizedSheets) {
    const built = buildWorksheetXml(s);
    zipEntries.push({
      name: `xl/worksheets/sheet${s.sheetId}.xml`,
      content: built.xml,
    });
    if (built.relsXml) {
      zipEntries.push({
        name: `xl/worksheets/_rels/sheet${s.sheetId}.xml.rels`,
        content: built.relsXml,
      });
    }
  }

  return buildZipArchive(zipEntries);
}

function downloadXlsxFile(bytes: Uint8Array, filename: string) {
  const safeBuffer = new Uint8Array(bytes).buffer;
  const blob = new Blob([safeBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".xlsx")
    ? filename
    : `${filename.replace(/\.xls$/i, "")}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function getTodayFilenameStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function computeRentalExcelFinancials(r: RentalTransaction) {
  const totalVal = Math.max(0, Number(r.total_bayar) || 0);
  const dpVal = Math.max(0, Number(r.dp) || 0);
  const hasSnapshotNormal =
    r.harga_normal !== null &&
    r.harga_normal !== undefined &&
    Number.isFinite(Number(r.harga_normal));
  const hargaNormalVal = hasSnapshotNormal
    ? Math.max(0, Number(r.harga_normal))
    : totalVal;
  const diskonVal =
    r.nominal_diskon !== null &&
    r.nominal_diskon !== undefined &&
    Number.isFinite(Number(r.nominal_diskon))
      ? Math.max(0, Number(r.nominal_diskon))
      : Math.max(0, hargaNormalVal - totalVal);
  const promoStatusLabel = !hasSnapshotNormal
    ? "Data Lama"
    : diskonVal > 0
    ? "Ada Diskon"
    : "Harga Normal";

  const { fineAmount, cleanCatatan } = extractRentalFine(r);
  const history = normalizePaymentHistory(r.riwayat_pembayaran);
  const paidFineRecorded = getPaidFineAmount(r);
  const hasPenetapanDendaEvent = history.some(
    (ev) => ev.tipe === "penetapan_denda"
  );
  const isLegacyFinishedFine =
    fineAmount > 0 &&
    !(Number(r.denda) > 0) &&
    !hasPenetapanDendaEvent &&
    r.status_sewa === "selesai";
  const paidFineVal = isLegacyFinishedFine
    ? Math.max(paidFineRecorded, fineAmount)
    : paidFineRecorded;

  const isCancelled = r.status_sewa === "dibatalkan";
  const cancelInfo = isCancelled ? getRentalCancellationBreakdown(r) : null;
  const hasCancelPotonganEvent = history.some(
    (ev) => ev.tipe === "potongan_pembatalan"
  );
  const legacyCancelWithoutEvent =
    isCancelled && !hasCancelPotonganEvent && dpVal > 0;

  const potonganBatalVal = isCancelled && cancelInfo ? cancelInfo.retainedFee : 0;
  const refundDitransferVal = isCancelled
    ? legacyCancelWithoutEvent && cancelInfo
      ? cancelInfo.refundAmount
      : getRecordedCancelRefundAmount(r)
    : 0;

  const sisaVal = isCancelled
    ? 0
    : r.status_pembayaran === "lunas"
    ? 0
    : r.sisa_bayar !== undefined
    ? Math.max(0, Number(r.sisa_bayar) || 0)
    : Math.max(0, totalVal - dpVal);

  const actualCashVal = isCancelled
    ? Math.max(0, dpVal - refundDitransferVal) + paidFineVal
    : dpVal + paidFineVal;

  return {
    hargaNormalVal,
    diskonVal,
    promoStatusLabel,
    totalVal,
    dpVal,
    sisaVal,
    fineAmount,
    paidFineVal,
    potonganBatalVal,
    refundDitransferVal,
    actualCashVal,
    cleanCatatan,
    isCancelled,
    cancelInfo,
  };
}

export async function exportTransactionsToExcel(options: {
  rentals: RentalTransaction[];
  branches: Branch[];
  filterLabel?: string;
}) {
  const { rentals, branches, filterLabel = "Semua Cabang" } = options;
  const exportedAt = formatDateTimeId(new Date().toISOString());

  // Ambil Signed URL berlaku 7 hari untuk seluruh bukti pembayaran transaksi
  const allRentalProofPaths: string[] = [];
  rentals.forEach((r) => {
    normalizeProofAttachments(r.bukti_pembayaran, "rental-proofs").forEach(
      (p) => allRentalProofPaths.push(p.path)
    );
  });
  const signedUrlMap = await fetchProofSignedUrlMap(
    "rental-proofs",
    allRentalProofPaths
  );

  const headers = [
    "No",
    "Tanggal Input",
    "Cabang",
    "Pelanggan",
    "No. WhatsApp",
    "Unit iPhone",
    "Storage",
    "Warna",
    "Paket Durasi",
    "Tgl & Jam Ambil",
    "Tgl & Jam Kembali",
    "Harga Normal / Tanpa Diskon (Rp)",
    "Diskon / Promo (Rp)",
    "Status Promo",
    "Harga Deal / Total Sewa (Rp)",
    "Sudah Dibayar / DP (Rp)",
    "Sisa Piutang Sewa (Rp)",
    "Denda Ditetapkan (Rp)",
    "Denda Dibayar (Rp)",
    "Potongan Batal 25% (Rp)",
    "Refund Ditransfer (Rp)",
    "Pemasukan Kas Aktual (Rp)",
    "Status Pembayaran",
    "Status Sewa",
    "Lokasi Penggunaan",
    "Jaminan",
    "Catatan",
    "Bukti Pembayaran (Link 7 Hari)",
  ];

  const txRows: ExcelWorksheet["rows"] = [
    {
      height: 24,
      cells: [
        {
          value: "LAPORAN DATA TRANSAKSI PENYEWAAN",
          styleId: "Title",
          mergeAcross: headers.length - 1,
        },
      ],
    },
    {
      height: 18,
      cells: [
        {
          value: `Filter: ${filterLabel}  •  Total Data: ${rentals.length} transaksi  •  Diekspor: ${exportedAt}  •  Transaksi lama tanpa snapshot promo menampilkan Status Promo "Data Lama" (Diskon Rp 0)`,
          styleId: "Subtitle",
          mergeAcross: headers.length - 1,
        },
      ],
    },
    { height: 8, cells: [{ value: "" }] },
    {
      height: 28,
      cells: headers.map((h) => ({ value: h, styleId: "Header" })),
    },
  ];

  const proofAttachmentRows: Array<{
    txNo: number;
    createdAt: string;
    branchName: string;
    customerName: string;
    unitName: string;
    proofIndex: number;
    totalProofs: number;
    fileName: string;
    signedUrl: string;
  }> = [];

  let totalHargaNormal = 0;
  let totalDiskon = 0;
  let totalDiscountedTx = 0;
  let totalRevenue = 0;
  let totalDp = 0;
  let totalRemaining = 0;
  let totalFine = 0;
  let totalPaidFine = 0;
  let totalPotonganBatal = 0;
  let totalRefundDitransfer = 0;
  let totalActualCash = 0;

  rentals.forEach((r, idx) => {
    const isAlt = idx % 2 === 1;
    const cellStyle = isAlt ? "CellAlt" : "Cell";
    const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";
    const currStyle = isAlt ? "CurrencyAlt" : "Currency";
    const linkStyle = isAlt ? "LinkAlt" : "Link";

    const branchObj = branches.find((b) => b.id === r.branch_id);
    const branchName =
      r.branches?.nama_cabang || branchObj?.nama_cabang || "-";

    const fin = computeRentalExcelFinancials(r);

    if (!fin.isCancelled) {
      totalHargaNormal += fin.hargaNormalVal;
      totalDiskon += fin.diskonVal;
      if (fin.diskonVal > 0) totalDiscountedTx += 1;
      totalRevenue += fin.totalVal;
      totalDp += fin.dpVal;
      totalRemaining += fin.sisaVal;
    }
    totalFine += fin.fineAmount;
    totalPaidFine += fin.paidFineVal;
    totalPotonganBatal += fin.potonganBatalVal;
    totalRefundDitransfer += fin.refundDitransferVal;
    totalActualCash += fin.actualCashVal;

    const ambilStr = `${r.tanggal_pengambilan || "-"} ${
      r.jam_pengambilan ? r.jam_pengambilan.slice(0, 5) : ""
    }`.trim();
    const kembaliStr = `${r.tanggal_pengembalian || "-"} ${
      r.jam_pengembalian ? r.jam_pengembalian.slice(0, 5) : ""
    }`.trim();

    const cancelSummaryNote =
      fin.cancelInfo && fin.cancelInfo.paidAmount > 0
        ? `Potongan batal 25%: Rp ${fin.cancelInfo.retainedFee.toLocaleString(
            "id-ID"
          )}, Hak Refund: Rp ${fin.cancelInfo.refundAmount.toLocaleString(
            "id-ID"
          )} (Ditransfer: Rp ${fin.refundDitransferVal.toLocaleString("id-ID")})`
        : "";
    const catatanFinal = [cancelSummaryNote, fin.cleanCatatan]
      .filter(Boolean)
      .join(" | ");

    const proofs = normalizeProofAttachments(
      r.bukti_pembayaran,
      "rental-proofs"
    );
    const resolvedUrls = proofs
      .map((p) => ({ proof: p, url: signedUrlMap[p.path] || "" }))
      .filter((item) => Boolean(item.url));

    resolvedUrls.forEach((item, pIdx) => {
      proofAttachmentRows.push({
        txNo: idx + 1,
        createdAt: formatDateTimeId(r.created_at),
        branchName,
        customerName: r.customers?.nama || "-",
        unitName: r.iphones?.nama_unit || "-",
        proofIndex: pIdx + 1,
        totalProofs: resolvedUrls.length,
        fileName: item.proof.name,
        signedUrl: item.url,
      });
    });

    const firstUrl = resolvedUrls[0]?.url;
    const proofCell: ExcelCell =
      resolvedUrls.length === 0
        ? { value: "-", styleId: centerStyle }
        : resolvedUrls.length === 1
        ? {
            value: "Buka Bukti (1 Gambar)",
            styleId: linkStyle,
            hyperlink: firstUrl,
          }
        : {
            value: `Buka Bukti 1 (Total ${resolvedUrls.length} — lihat sheet Lampiran Bukti)`,
            styleId: linkStyle,
            hyperlink: firstUrl,
          };

    txRows.push({
      height: 21,
      cells: [
        { value: idx + 1, type: "Number", styleId: centerStyle },
        { value: formatDateTimeId(r.created_at), styleId: cellStyle },
        { value: branchName, styleId: cellStyle },
        { value: r.customers?.nama || "-", styleId: cellStyle },
        { value: r.customers?.no_whatsapp || "-", styleId: cellStyle },
        { value: r.iphones?.nama_unit || "-", styleId: cellStyle },
        { value: r.iphones?.storage || "-", styleId: centerStyle },
        { value: r.iphones?.warna || "-", styleId: cellStyle },
        { value: r.price_variants?.nama_varian || "-", styleId: cellStyle },
        { value: ambilStr, styleId: centerStyle },
        { value: kembaliStr, styleId: centerStyle },
        { value: fin.hargaNormalVal, type: "Number", styleId: currStyle },
        { value: fin.diskonVal, type: "Number", styleId: currStyle },
        { value: fin.promoStatusLabel, styleId: centerStyle },
        { value: fin.totalVal, type: "Number", styleId: currStyle },
        { value: fin.dpVal, type: "Number", styleId: currStyle },
        { value: fin.sisaVal, type: "Number", styleId: currStyle },
        { value: fin.fineAmount, type: "Number", styleId: currStyle },
        { value: fin.paidFineVal, type: "Number", styleId: currStyle },
        { value: fin.potonganBatalVal, type: "Number", styleId: currStyle },
        { value: fin.refundDitransferVal, type: "Number", styleId: currStyle },
        { value: fin.actualCashVal, type: "Number", styleId: currStyle },
        {
          value: formatPaymentStatusLabel(r.status_pembayaran),
          styleId: centerStyle,
        },
        {
          value: formatRentalStatusLabel(r.status_sewa),
          styleId: centerStyle,
        },
        { value: r.lokasi_penggunaan || "-", styleId: cellStyle },
        { value: r.jaminan || "-", styleId: cellStyle },
        { value: catatanFinal || "-", styleId: cellStyle },
        proofCell,
      ],
    });
  });

  // Total summary row
  txRows.push({
    height: 24,
    cells: [
      {
        value: "TOTAL KESELURUHAN (HARGA NORMAL, DISKON & KAS AKTUAL)",
        styleId: "TotalLabel",
        mergeAcross: 10,
      },
      { value: totalHargaNormal, type: "Number", styleId: "TotalCurrency" },
      { value: totalDiskon, type: "Number", styleId: "TotalCurrency" },
      { value: `${totalDiscountedTx} Diskon`, styleId: "TotalNumber" },
      { value: totalRevenue, type: "Number", styleId: "TotalCurrency" },
      { value: totalDp, type: "Number", styleId: "TotalCurrency" },
      { value: totalRemaining, type: "Number", styleId: "TotalCurrency" },
      { value: totalFine, type: "Number", styleId: "TotalCurrency" },
      { value: totalPaidFine, type: "Number", styleId: "TotalCurrency" },
      { value: totalPotonganBatal, type: "Number", styleId: "TotalCurrency" },
      {
        value: totalRefundDitransfer,
        type: "Number",
        styleId: "TotalCurrency",
      },
      { value: totalActualCash, type: "Number", styleId: "TotalCurrency" },
      { value: "", styleId: "TotalLabel", mergeAcross: 5 },
    ],
  });

  // Sheet 2: Branch Summary (termasuk perbandingan Pendapatan Tanpa Diskon vs Diskon vs Aktual)
  const summaryHeaders = [
    "Cabang",
    "Kota",
    "Total Transaksi",
    "Transaksi Diskon",
    "Sedang Disewa",
    "Terjadwal",
    "Selesai",
    "Dibatalkan",
    "Pendapatan Tanpa Diskon (Rp)",
    "Total Diskon (Rp)",
    "Pendapatan Setelah Diskon (Rp)",
    "Denda Dibayar (Rp)",
    "Potongan Batal 25% (Rp)",
    "Sisa Piutang Sewa (Rp)",
    "Pemasukan Kas Aktual (Rp)",
  ];

  const summaryRows: ExcelWorksheet["rows"] = [
    {
      height: 24,
      cells: [
        {
          value: "RINGKASAN TRANSAKSI & DISKON PER CABANG — SEWA IPHONE",
          styleId: "Title",
          mergeAcross: summaryHeaders.length - 1,
        },
      ],
    },
    {
      height: 18,
      cells: [
        {
          value: `Periode/Filter: ${filterLabel}  •  Diekspor: ${exportedAt}`,
          styleId: "Subtitle",
          mergeAcross: summaryHeaders.length - 1,
        },
      ],
    },
    { height: 8, cells: [{ value: "" }] },
    {
      height: 28,
      cells: summaryHeaders.map((h) => ({ value: h, styleId: "Header" })),
    },
  ];

  let grandTotalTx = 0;
  let grandDiscountedTx = 0;
  let grandActive = 0;
  let grandScheduled = 0;
  let grandDone = 0;
  let grandCancelled = 0;
  let grandHargaNormal = 0;
  let grandDiskon = 0;
  let grandAfterDiscount = 0;
  let grandPaidFine = 0;
  let grandPotonganBatal = 0;
  let grandRemaining = 0;
  let grandActualCash = 0;

  const branchGroups =
    branches.length > 0
      ? branches
      : Array.from(
          new Map(
            rentals.map((r) => [
              r.branch_id,
              {
                id: r.branch_id,
                nama_cabang: r.branches?.nama_cabang || "Cabang",
                kota: r.branches?.kota || "-",
                alamat: null,
              } as Branch,
            ])
          ).values()
        );

  branchGroups.forEach((b, idx) => {
    const bRentals = rentals.filter((r) => r.branch_id === b.id);
    const active = bRentals.filter(
      (r) => r.status_sewa === "sedang_disewa"
    ).length;
    const scheduled = bRentals.filter(
      (r) => r.status_sewa === "terjadwal"
    ).length;
    const done = bRentals.filter((r) => r.status_sewa === "selesai").length;
    const cancelled = bRentals.filter(
      (r) => r.status_sewa === "dibatalkan"
    ).length;

    let bDiscountedTx = 0;
    let bHargaNormal = 0;
    let bDiskon = 0;
    let bAfterDiscount = 0;
    let bPaidFine = 0;
    let bPotonganBatal = 0;
    let bRemaining = 0;
    let bActualCash = 0;

    for (const r of bRentals) {
      const fin = computeRentalExcelFinancials(r);
      if (!fin.isCancelled) {
        bHargaNormal += fin.hargaNormalVal;
        bDiskon += fin.diskonVal;
        if (fin.diskonVal > 0) bDiscountedTx += 1;
        bAfterDiscount += fin.totalVal;
        bRemaining += fin.sisaVal;
      }
      bPaidFine += fin.paidFineVal;
      bPotonganBatal += fin.potonganBatalVal;
      bActualCash += fin.actualCashVal;
    }

    grandTotalTx += bRentals.length;
    grandDiscountedTx += bDiscountedTx;
    grandActive += active;
    grandScheduled += scheduled;
    grandDone += done;
    grandCancelled += cancelled;
    grandHargaNormal += bHargaNormal;
    grandDiskon += bDiskon;
    grandAfterDiscount += bAfterDiscount;
    grandPaidFine += bPaidFine;
    grandPotonganBatal += bPotonganBatal;
    grandRemaining += bRemaining;
    grandActualCash += bActualCash;

    const isAlt = idx % 2 === 1;
    const cellStyle = isAlt ? "CellAlt" : "Cell";
    const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";
    const currStyle = isAlt ? "CurrencyAlt" : "Currency";

    summaryRows.push({
      height: 21,
      cells: [
        { value: b.nama_cabang, styleId: cellStyle },
        { value: b.kota, styleId: cellStyle },
        { value: bRentals.length, type: "Number", styleId: centerStyle },
        { value: bDiscountedTx, type: "Number", styleId: centerStyle },
        { value: active, type: "Number", styleId: centerStyle },
        { value: scheduled, type: "Number", styleId: centerStyle },
        { value: done, type: "Number", styleId: centerStyle },
        { value: cancelled, type: "Number", styleId: centerStyle },
        { value: bHargaNormal, type: "Number", styleId: currStyle },
        { value: bDiskon, type: "Number", styleId: currStyle },
        { value: bAfterDiscount, type: "Number", styleId: currStyle },
        { value: bPaidFine, type: "Number", styleId: currStyle },
        { value: bPotonganBatal, type: "Number", styleId: currStyle },
        { value: bRemaining, type: "Number", styleId: currStyle },
        { value: bActualCash, type: "Number", styleId: currStyle },
      ],
    });
  });

  summaryRows.push({
    height: 24,
    cells: [
      { value: "TOTAL KESELURUHAN", styleId: "TotalLabel", mergeAcross: 1 },
      { value: grandTotalTx, type: "Number", styleId: "TotalNumber" },
      { value: grandDiscountedTx, type: "Number", styleId: "TotalNumber" },
      { value: grandActive, type: "Number", styleId: "TotalNumber" },
      { value: grandScheduled, type: "Number", styleId: "TotalNumber" },
      { value: grandDone, type: "Number", styleId: "TotalNumber" },
      { value: grandCancelled, type: "Number", styleId: "TotalNumber" },
      { value: grandHargaNormal, type: "Number", styleId: "TotalCurrency" },
      { value: grandDiskon, type: "Number", styleId: "TotalCurrency" },
      { value: grandAfterDiscount, type: "Number", styleId: "TotalCurrency" },
      { value: grandPaidFine, type: "Number", styleId: "TotalCurrency" },
      { value: grandPotonganBatal, type: "Number", styleId: "TotalCurrency" },
      { value: grandRemaining, type: "Number", styleId: "TotalCurrency" },
      { value: grandActualCash, type: "Number", styleId: "TotalCurrency" },
    ],
  });

  const sheetsToBuild: ExcelWorksheet[] = [
    {
      name: "Data Transaksi",
      columnWidths: [
        36, 118, 130, 145, 115, 135, 72, 105, 105, 115, 115, 135, 115, 95, 130,
        115, 115, 110, 110, 115, 115, 130, 110, 105, 135, 120, 220, 195,
      ],
      rows: txRows,
    },
    {
      name: "Ringkasan Cabang",
      columnWidths: [
        155, 115, 90, 95, 85, 80, 75, 85, 145, 115, 145, 115, 125, 125, 140,
      ],
      rows: summaryRows,
    },
  ];

  if (proofAttachmentRows.length > 0) {
    const proofHeaders = [
      "No",
      "No. Transaksi",
      "Tanggal Input",
      "Cabang",
      "Pelanggan",
      "Unit iPhone",
      "Bukti Ke-",
      "Nama File",
      "Tautan Bukti (Klik)",
      "URL Akses (Berlaku 7 Hari)",
    ];
    const proofSheetRows: ExcelWorksheet["rows"] = [
      {
        height: 24,
        cells: [
          {
            value: "LAMPIRAN LINK BUKTI PEMBAYARAN TRANSAKSI",
            styleId: "Title",
            mergeAcross: proofHeaders.length - 1,
          },
        ],
      },
      {
        height: 18,
        cells: [
          {
            value: `Total Lampiran: ${proofAttachmentRows.length} gambar • Tautan Signed URL berlaku 7 hari sejak diekspor (${exportedAt})`,
            styleId: "Subtitle",
            mergeAcross: proofHeaders.length - 1,
          },
        ],
      },
      { height: 8, cells: [{ value: "" }] },
      {
        height: 24,
        cells: proofHeaders.map((h) => ({ value: h, styleId: "Header" })),
      },
      ...proofAttachmentRows.map((row, idx) => {
        const isAlt = idx % 2 === 1;
        const cellStyle = isAlt ? "CellAlt" : "Cell";
        const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";
        const linkStyle = isAlt ? "LinkAlt" : "Link";
        return {
          height: 21,
          cells: [
            { value: idx + 1, type: "Number" as const, styleId: centerStyle },
            { value: `#${row.txNo}`, styleId: centerStyle },
            { value: row.createdAt, styleId: cellStyle },
            { value: row.branchName, styleId: cellStyle },
            { value: row.customerName, styleId: cellStyle },
            { value: row.unitName, styleId: cellStyle },
            {
              value: `${row.proofIndex} / ${row.totalProofs}`,
              styleId: centerStyle,
            },
            { value: row.fileName, styleId: cellStyle },
            {
              value: `Buka Bukti #${row.proofIndex}`,
              styleId: linkStyle,
              hyperlink: row.signedUrl,
            },
            {
              value: row.signedUrl,
              styleId: linkStyle,
              hyperlink: row.signedUrl,
            },
          ],
        };
      }),
    ];

    sheetsToBuild.push({
      name: "Lampiran Bukti",
      columnWidths: [36, 85, 118, 130, 140, 130, 75, 160, 135, 290],
      rows: proofSheetRows,
    });
  }

  const xlsxBytes = buildXlsxBytes(sheetsToBuild);

  const safeSlug = filterLabel
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  downloadXlsxFile(
    xlsxBytes,
    `Laporan-Transaksi-Sewa-iPhone-${safeSlug || "Semua"}-${getTodayFilenameStamp()}.xlsx`
  );
}

export function exportSurveysToExcel(options: {
  surveys: CustomerSurveyRecord[];
  periodLabel?: string;
}) {
  const { surveys, periodLabel = "Semua Bulan" } = options;
  const exportedAt = formatDateTimeId(new Date().toISOString());

  const headers = [
    "No",
    "Tanggal & Waktu",
    "Domisili / Kota",
    "Rentang Usia",
    "Jenis Kelamin",
    "Pekerjaan",
    "Pengalaman Sewa",
    "Tujuan Penyewaan",
    "Keterangan Tujuan Lainnya",
    "ID Percakapan",
  ];

  const dataRows: ExcelWorksheet["rows"] = [
    {
      height: 24,
      cells: [
        {
          value: "LAPORAN DATA SURVEI PENGUNJUNG",
          styleId: "Title",
          mergeAcross: headers.length - 1,
        },
      ],
    },
    {
      height: 18,
      cells: [
        {
          value: `Periode: ${periodLabel}  •  Total Responden: ${surveys.length}  •  Diekspor: ${exportedAt}`,
          styleId: "Subtitle",
          mergeAcross: headers.length - 1,
        },
      ],
    },
    { height: 8, cells: [{ value: "" }] },
    {
      height: 26,
      cells: headers.map((h) => ({ value: h, styleId: "Header" })),
    },
  ];

  surveys.forEach((s, idx) => {
    const isAlt = idx % 2 === 1;
    const cellStyle = isAlt ? "CellAlt" : "Cell";
    const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";

    dataRows.push({
      height: 21,
      cells: [
        { value: idx + 1, type: "Number", styleId: centerStyle },
        { value: formatDateTimeId(s.created_at), styleId: cellStyle },
        { value: s.domisili || "-", styleId: cellStyle },
        { value: s.rentang_usia || "-", styleId: centerStyle },
        { value: s.jenis_kelamin || "-", styleId: centerStyle },
        { value: s.pekerjaan || "-", styleId: cellStyle },
        { value: s.pengalaman_sewa || "-", styleId: cellStyle },
        { value: s.tujuan_penyewaan || "-", styleId: cellStyle },
        { value: s.tujuan_lainnya || "-", styleId: cellStyle },
        { value: s.conversation_id || "-", styleId: cellStyle },
      ],
    });
  });

  // Sheet 2: Statistical Distributions
  const summaryRows: ExcelWorksheet["rows"] = [
    {
      height: 24,
      cells: [
        {
          value: "RINGKASAN STATISTIK SURVEI PENGUNJUNG — SEWA IPHONE",
          styleId: "Title",
          mergeAcross: 3,
        },
      ],
    },
    {
      height: 18,
      cells: [
        {
          value: `Periode: ${periodLabel}  •  Total Responden: ${surveys.length}  •  Diekspor: ${exportedAt}`,
          styleId: "Subtitle",
          mergeAcross: 3,
        },
      ],
    },
    { height: 8, cells: [{ value: "" }] },
  ];

  const sections: Array<{
    title: string;
    getter: (s: CustomerSurveyRecord) => string | null | undefined;
  }> = [
    {
      title: "Tujuan Penyewaan",
      getter: (s) =>
        s.tujuan_penyewaan === "Lainnya" && s.tujuan_lainnya
          ? `Lainnya (${s.tujuan_lainnya})`
          : s.tujuan_penyewaan,
    },
    { title: "Domisili / Asal Kota", getter: (s) => s.domisili },
    { title: "Pekerjaan Responden", getter: (s) => s.pekerjaan },
    { title: "Pengalaman Sewa", getter: (s) => s.pengalaman_sewa },
    { title: "Rentang Usia", getter: (s) => s.rentang_usia },
    { title: "Jenis Kelamin", getter: (s) => s.jenis_kelamin },
  ];

  const totalCount = surveys.length || 1;

  sections.forEach((sec) => {
    summaryRows.push({
      height: 22,
      cells: [
        { value: sec.title, styleId: "SectionHeader", mergeAcross: 3 },
      ],
    });
    summaryRows.push({
      height: 22,
      cells: [
        { value: "No", styleId: "Header" },
        { value: "Pilihan Jawaban", styleId: "Header" },
        { value: "Jumlah Responden", styleId: "Header" },
        { value: "Persentase", styleId: "Header" },
      ],
    });

    const bucketMap = new Map<string, number>();
    surveys.forEach((s) => {
      const label = (sec.getter(s) || "Tidak Diisi").trim() || "Tidak Diisi";
      bucketMap.set(label, (bucketMap.get(label) || 0) + 1);
    });

    const sortedBuckets = Array.from(bucketMap.entries()).sort(
      (a, b) => b[1] - a[1]
    );

    if (sortedBuckets.length === 0) {
      summaryRows.push({
        height: 20,
        cells: [
          { value: "-", styleId: "CellCenter" },
          { value: "Belum ada data survei", styleId: "Cell" },
          { value: 0, type: "Number", styleId: "CellCenter" },
          { value: "0%", styleId: "CellCenter" },
        ],
      });
    } else {
      sortedBuckets.forEach(([label, count], idx) => {
        const isAlt = idx % 2 === 1;
        const cellStyle = isAlt ? "CellAlt" : "Cell";
        const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";
        const pct = Math.round((count / totalCount) * 100);
        summaryRows.push({
          height: 20,
          cells: [
            { value: idx + 1, type: "Number", styleId: centerStyle },
            { value: label, styleId: cellStyle },
            { value: count, type: "Number", styleId: centerStyle },
            { value: `${pct}%`, styleId: centerStyle },
          ],
        });
      });
    }

    summaryRows.push({ height: 10, cells: [{ value: "" }] });
  });

  const xlsxBytes = buildXlsxBytes([
    {
      name: "Data Survei",
      columnWidths: [36, 125, 130, 95, 95, 135, 150, 150, 165, 195],
      rows: dataRows,
    },
    {
      name: "Ringkasan Statistik",
      columnWidths: [42, 230, 125, 95],
      rows: summaryRows,
    },
  ]);

  const safePeriod = periodLabel
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  downloadXlsxFile(
    xlsxBytes,
    `Laporan-Survei-Sewa-iPhone-${safePeriod || "Semua"}-${getTodayFilenameStamp()}.xlsx`
  );
}

export interface CashflowExportEntry {
  dateStr: string;
  refId?: string;
  branchName: string;
  title: string;
  subtitle: string;
  type: "income" | "expense" | "non_kas";
  categoryLabel?: string;
  amount: number;
  runningBalance: number;
  proofs?: ProofAttachment[];
  proofBucket?: ProofBucket;
}

export interface FinanceExportSummary {
  uangMasukSewa: number;
  dendaDibayar: number;
  totalKasMasuk: number;
  totalPengeluaran: number;
  totalRefundPembatalan: number;
  totalRefundKelebihan: number;
  totalRefund: number;
  totalKasKeluar: number;
  saldoKasBersih: number;
  pendapatanPotonganPembatalan: number;
  diskonPeriode: number;
  dendaDitetapkanPeriode: number;
  piutangSewaSaatIni: number;
  piutangDendaSaatIni: number;
  totalPiutangSaatIni: number;
  utangRefundSaatIni: number;
  totalUntrackedLegacyDp: number;
  legacyUnknownDiscountCount: number;
}

function formatRefId(prefix: "TRX" | "EXP", id?: string | null): string {
  if (!id) return "-";
  return `${prefix}-${id.slice(0, 8).toUpperCase()}`;
}

function isDateWithinPeriod(
  dateStr: string,
  startDate?: string | null,
  endDate?: string | null
): boolean {
  if (!dateStr) return false;
  if (startDate && dateStr < startDate) return false;
  if (endDate && dateStr > endDate) return false;
  return true;
}

function formatPercentLabel(part: number, total: number): string {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) {
    return "0.0%";
  }
  return `${((part / total) * 100).toFixed(1)}%`;
}

function formatMonthKeyLabel(monthKey: string): string {
  const MONTHS = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
  ];
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  return `${MONTHS[m - 1]} ${y}`;
}

function splitDpAndPelunasan(r: RentalTransaction): {
  dpAwal: number;
  pelunasan: number;
} {
  const history = normalizePaymentHistory(r.riwayat_pembayaran);
  const untrackedLegacyDp = getUntrackedLegacyDp(r);
  let dpAwal = untrackedLegacyDp;
  let pelunasan = 0;

  for (const ev of history) {
    if (ev.tipe === "dp" && ev.arah === "masuk") {
      dpAwal += ev.nominal;
    } else if (
      (ev.tipe === "pelunasan" || ev.tipe === "koreksi_dp") &&
      ev.arah === "masuk"
    ) {
      pelunasan += ev.nominal;
    } else if (ev.tipe === "refund_kelebihan_bayar" && ev.arah === "keluar") {
      pelunasan -= Math.max(0, ev.nominal);
    }
  }

  return {
    dpAwal: Math.max(0, Math.round(dpAwal)),
    pelunasan: Math.round(pelunasan),
  };
}

export async function exportCashflowToExcel(options: {
  entries: CashflowExportEntry[];
  filterLabel?: string;
  periodLabel?: string;
  summary?: FinanceExportSummary;
  analytics?: FinanceAnalyticsResult;
  rentals?: RentalTransaction[];
  expenses?: ExpenseRecord[];
  branches?: Branch[];
  selectedBranchId?: string;
  startDate?: string | null;
  endDate?: string | null;
}) {
  const {
    entries,
    filterLabel = "Semua Cabang",
    periodLabel = "Semua Periode",
    summary,
    analytics: passedAnalytics,
    rentals = [],
    expenses = [],
    branches = [],
    selectedBranchId = "all",
    startDate = null,
    endDate = null,
  } = options;
  const exportedAt = formatDateTimeId(new Date().toISOString());

  const analytics =
    passedAnalytics ||
    (rentals.length > 0 || expenses.length > 0
      ? computeFinanceAnalytics({
          rentals,
          expenses,
          branches,
          branchId: selectedBranchId,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        })
      : null);

  const branchRentals =
    selectedBranchId === "all"
      ? rentals
      : rentals.filter((r) => r.branch_id === selectedBranchId);

  const scopedRentals = branchRentals.filter((r) => {
    if (!startDate && !endDate) return true;
    const txDate = (r.tanggal_pengambilan || r.created_at.slice(0, 10)).slice(
      0,
      10
    );
    if (isDateWithinPeriod(txDate, startDate, endDate)) return true;
    const history = normalizePaymentHistory(r.riwayat_pembayaran);
    return history.some((ev) => isDateWithinPeriod(ev.tanggal, startDate, endDate));
  });

  // Transaksi non-batal pada periode berdasarkan tanggal sewa untuk analisis Potensi Tanpa Diskon
  const periodNonCancelledRentals = branchRentals.filter((r) => {
    if (r.status_sewa === "dibatalkan") return false;
    const txDate = (r.tanggal_pengambilan || r.created_at.slice(0, 10)).slice(
      0,
      10
    );
    return isDateWithinPeriod(txDate, startDate, endDate);
  });

  let potensiTanpaDiskon = 0;
  let totalDiskonContract = 0;
  let pendapatanSetelahDiskon = 0;
  let discountedTxCount = 0;
  periodNonCancelledRentals.forEach((r) => {
    const fin = computeRentalExcelFinancials(r);
    potensiTanpaDiskon += fin.hargaNormalVal;
    totalDiskonContract += fin.diskonVal;
    pendapatanSetelahDiskon += fin.totalVal;
    if (fin.diskonVal > 0) discountedTxCount += 1;
  });

  const filteredExpenses = analytics?.filteredExpenses || [];

  // Kumpulkan seluruh path bukti dari buku kas + pengeluaran untuk fetch Signed URL 7 hari sekali jalan
  const rentalPaths: string[] = [];
  const expensePaths: string[] = [];
  entries.forEach((item) => {
    const bucket: ProofBucket =
      item.proofBucket ||
      (item.type === "expense" ? "expense-proofs" : "rental-proofs");
    const list = normalizeProofAttachments(item.proofs, bucket);
    list.forEach((p) => {
      if (bucket === "rental-proofs") rentalPaths.push(p.path);
      else expensePaths.push(p.path);
    });
  });
  filteredExpenses.forEach((e) => {
    normalizeProofAttachments(e.bukti_pengeluaran, "expense-proofs").forEach(
      (p) => expensePaths.push(p.path)
    );
  });

  const [rentalUrlMap, expenseUrlMap] = await Promise.all([
    fetchProofSignedUrlMap("rental-proofs", rentalPaths),
    fetchProofSignedUrlMap("expense-proofs", expensePaths),
  ]);

  const branchNameById = new Map<string, string>();
  branches.forEach((b) => branchNameById.set(b.id, getBranchDisplayName(b)));

  const proofAttachmentRows: Array<{
    refId: string;
    dateStr: string;
    branchName: string;
    typeLabel: string;
    title: string;
    proofIndex: number;
    totalProofs: number;
    fileName: string;
    signedUrl: string;
  }> = [];
  const seenProofKeys = new Set<string>();

  const registerProofRows = (
    refId: string,
    dateStr: string,
    branchName: string,
    typeLabel: string,
    title: string,
    resolvedUrls: Array<{ proof: ProofAttachment; url: string }>
  ) => {
    resolvedUrls.forEach((x, pIdx) => {
      const dedupeKey = `${refId}|${x.proof.path}`;
      if (seenProofKeys.has(dedupeKey)) return;
      seenProofKeys.add(dedupeKey);
      proofAttachmentRows.push({
        refId,
        dateStr,
        branchName,
        typeLabel,
        title,
        proofIndex: pIdx + 1,
        totalProofs: resolvedUrls.length,
        fileName: x.proof.name,
        signedUrl: x.url,
      });
    });
  };

  const sheetsToBuild: ExcelWorksheet[] = [];

  // =========================================================================
  // SHEET 1: RINGKASAN KEUANGAN (EKSEKUTIF)
  // =========================================================================
  const s = summary || (analytics
    ? {
        uangMasukSewa: analytics.uangMasukSewa,
        dendaDibayar: analytics.dendaDibayar,
        totalKasMasuk: analytics.totalKasMasuk,
        totalPengeluaran: analytics.totalPengeluaran,
        totalRefundPembatalan: analytics.totalRefundPembatalan,
        totalRefundKelebihan: analytics.totalRefundKelebihan,
        totalRefund: analytics.totalRefund,
        totalKasKeluar: analytics.totalKasKeluar,
        saldoKasBersih: analytics.saldoKasBersih,
        pendapatanPotonganPembatalan: analytics.pendapatanPotonganPembatalan,
        diskonPeriode: analytics.diskonPeriode,
        dendaDitetapkanPeriode: analytics.dendaDitetapkanPeriode,
        piutangSewaSaatIni: analytics.piutangSewaSaatIni,
        piutangDendaSaatIni: analytics.piutangDendaSaatIni,
        totalPiutangSaatIni: analytics.totalPiutangSaatIni,
        utangRefundSaatIni: analytics.utangRefundSaatIni,
        totalUntrackedLegacyDp: analytics.totalUntrackedLegacyDp,
        legacyUnknownDiscountCount: analytics.legacyUnknownDiscountCount,
      }
    : null);

  if (s) {
    const expenseRatioStr = formatPercentLabel(s.totalKasKeluar, s.totalKasMasuk);
    const effectiveDiscountDisplay =
      totalDiskonContract > 0 ? totalDiskonContract : s.diskonPeriode;
    const discountPctStr = formatPercentLabel(
      effectiveDiscountDisplay,
      potensiTanpaDiskon
    );

    const summaryRows: ExcelWorksheet["rows"] = [
      {
        height: 28,
        cells: [
          {
            value: `LAPORAN RINGKASAN KEUANGAN — SEWA IPHONE`,
            styleId: "Title",
            mergeAcross: 3,
          },
        ],
      },
      {
        height: 19,
        cells: [
          {
            value: `Cabang: ${filterLabel}  •  Periode: ${periodLabel}  •  Diekspor: ${exportedAt}`,
            styleId: "Subtitle",
            mergeAcross: 3,
          },
        ],
      },
      { height: 8, cells: [{ value: "" }] },
      {
        height: 24,
        cells: [
          { value: "Kategori", styleId: "Header" },
          { value: "Komponen Keuangan", styleId: "Header" },
          { value: "Nominal (Rp)", styleId: "Header" },
          { value: "Keterangan / Analisis", styleId: "Header" },
        ],
      },
      // Bagian A: Arus Kas Aktual
      {
        height: 22,
        cells: [
          {
            value: "A. ARUS KAS AKTUAL PERIODE",
            styleId: "SectionHeader",
            mergeAcross: 3,
          },
        ],
      },
      {
        height: 21,
        cells: [
          { value: "Kas Masuk", styleId: "Cell" },
          { value: "Pemasukan Sewa (DP + Pelunasan)", styleId: "Cell" },
          { value: s.uangMasukSewa, type: "Number", styleId: "Currency" },
          { value: "Seluruh pembayaran sewa masuk pada periode", styleId: "Cell" },
        ],
      },
      {
        height: 21,
        cells: [
          { value: "Kas Masuk", styleId: "CellAlt" },
          { value: "Pemasukan Denda (Denda Dibayar)", styleId: "CellAlt" },
          { value: s.dendaDibayar, type: "Number", styleId: "CurrencyAlt" },
          { value: "Hanya denda yang sudah dibayar aktual", styleId: "CellAlt" },
        ],
      },
      {
        height: 23,
        cells: [
          { value: "Subtotal", styleId: "TotalLabel" },
          { value: "Total Kas Masuk Periode", styleId: "TotalLabel" },
          { value: s.totalKasMasuk, type: "Number", styleId: "TotalCurrency" },
          { value: "Pemasukan Sewa + Denda Dibayar", styleId: "TotalLabel" },
        ],
      },
      {
        height: 21,
        cells: [
          { value: "Kas Keluar", styleId: "Cell" },
          { value: "Pengeluaran Operasional", styleId: "Cell" },
          { value: s.totalPengeluaran, type: "Number", styleId: "Currency" },
          {
            value: `${filteredExpenses.length} catatan pengeluaran (lihat sheet Detail Pengeluaran)`,
            styleId: "Cell",
          },
        ],
      },
      {
        height: 21,
        cells: [
          { value: "Kas Keluar", styleId: "CellAlt" },
          { value: "Refund Pembatalan (Aktual)", styleId: "CellAlt" },
          {
            value: s.totalRefundPembatalan,
            type: "Number",
            styleId: "CurrencyAlt",
          },
          { value: "Dana batal yang sudah benar-benar ditransfer", styleId: "CellAlt" },
        ],
      },
      {
        height: 21,
        cells: [
          { value: "Kas Keluar", styleId: "Cell" },
          { value: "Refund Kelebihan Bayar (Aktual)", styleId: "Cell" },
          { value: s.totalRefundKelebihan, type: "Number", styleId: "Currency" },
          { value: "Pengembalian kelebihan bayar aktual", styleId: "Cell" },
        ],
      },
      {
        height: 23,
        cells: [
          { value: "Subtotal", styleId: "TotalLabel" },
          { value: "Total Kas Keluar Periode", styleId: "TotalLabel" },
          { value: s.totalKasKeluar, type: "Number", styleId: "TotalCurrency" },
          { value: "Pengeluaran Operasional + Total Refund Aktual", styleId: "TotalLabel" },
        ],
      },
      {
        height: 25,
        cells: [
          { value: "SALDO BERSIH", styleId: "TotalLabel" },
          { value: "Saldo Kas Bersih Periode (Masuk − Keluar)", styleId: "TotalLabel" },
          { value: s.saldoKasBersih, type: "Number", styleId: "TotalCurrency" },
          { value: `Rasio Kas Keluar / Masuk: ${expenseRatioStr}`, styleId: "TotalLabel" },
        ],
      },
      { height: 10, cells: [{ value: "" }] },
      // Bagian B: Analisis Potensi Pendapatan, Diskon & Non-Kas
      {
        height: 22,
        cells: [
          {
            value: "B. PERBANDINGAN PENDAPATAN TANPA DISKON VS DISKON & NON-KAS (PERIODE)",
            styleId: "SectionHeader",
            mergeAcross: 3,
          },
        ],
      },
      {
        height: 21,
        cells: [
          { value: "Potensi Pendapatan", styleId: "Cell" },
          { value: "Potensi Pendapatan Sewa Tanpa Diskon", styleId: "Cell" },
          { value: potensiTanpaDiskon, type: "Number", styleId: "Currency" },
          {
            value: `${periodNonCancelledRentals.length} transaksi non-batal (nilai harga normal sebelum promo)`,
            styleId: "Cell",
          },
        ],
      },
      {
        height: 21,
        cells: [
          { value: "Potongan Promo", styleId: "CellAlt" },
          { value: "Total Diskon Diberikan", styleId: "CellAlt" },
          {
            value: effectiveDiscountDisplay,
            type: "Number",
            styleId: "CurrencyAlt",
          },
          {
            value: `${discountedTxCount} transaksi berdiskon (${discountPctStr} dari potensi normal)`,
            styleId: "CellAlt",
          },
        ],
      },
      {
        height: 23,
        cells: [
          { value: "Nilai Kontrak Aktual", styleId: "TotalLabel" },
          { value: "Pendapatan Sewa Setelah Diskon", styleId: "TotalLabel" },
          {
            value: pendapatanSetelahDiskon,
            type: "Number",
            styleId: "TotalCurrency",
          },
          {
            value: "Potensi Tanpa Diskon − Total Diskon (sebagian bisa masih piutang)",
            styleId: "TotalLabel",
          },
        ],
      },
      {
        height: 21,
        cells: [
          { value: "Non-Kas Pembatalan", styleId: "Cell" },
          { value: "Potongan Pembatalan 25% (Non-Kas)", styleId: "Cell" },
          {
            value: s.pendapatanPotonganPembatalan,
            type: "Number",
            styleId: "Currency",
          },
          {
            value: `${analytics?.jumlahPembatalanPeriode ?? 0} pembatalan — sudah ditahan di kas masuk`,
            styleId: "Cell",
          },
        ],
      },
      {
        height: 21,
        cells: [
          { value: "Non-Kas Denda", styleId: "CellAlt" },
          { value: "Denda Ditetapkan pada Periode", styleId: "CellAlt" },
          {
            value: s.dendaDitetapkanPeriode,
            type: "Number",
            styleId: "CurrencyAlt",
          },
          {
            value: "Nominal penetapan/penyesuaian denda pada periode ini",
            styleId: "CellAlt",
          },
        ],
      },
      { height: 10, cells: [{ value: "" }] },
      // Bagian C: Posisi Snapshot Lintas Periode
      {
        height: 22,
        cells: [
          {
            value: "C. POSISI PIUTANG & KEWAJIBAN REFUND SAAT INI (LINTAS PERIODE)",
            styleId: "SectionHeader",
            mergeAcross: 3,
          },
        ],
      },
      {
        height: 21,
        cells: [
          { value: "Piutang Aktif", styleId: "Cell" },
          { value: "Piutang Sewa Aktif (Belum Lunas)", styleId: "Cell" },
          { value: s.piutangSewaSaatIni, type: "Number", styleId: "Currency" },
          {
            value: `${analytics?.jumlahTransaksiPiutangSewa ?? 0} transaksi aktif belum lunas`,
            styleId: "Cell",
          },
        ],
      },
      {
        height: 21,
        cells: [
          { value: "Piutang Aktif", styleId: "CellAlt" },
          { value: "Piutang Denda Aktif (Belum Dibayar)", styleId: "CellAlt" },
          {
            value: s.piutangDendaSaatIni,
            type: "Number",
            styleId: "CurrencyAlt",
          },
          {
            value: `${analytics?.jumlahTransaksiPiutangDenda ?? 0} transaksi dengan denda belum dibayar`,
            styleId: "CellAlt",
          },
        ],
      },
      {
        height: 23,
        cells: [
          { value: "Total Piutang", styleId: "TotalLabel" },
          { value: "Total Piutang Belum Dibayar", styleId: "TotalLabel" },
          {
            value: s.totalPiutangSaatIni,
            type: "Number",
            styleId: "TotalCurrency",
          },
          { value: "Piutang Sewa + Piutang Denda (lihat sheet Piutang & Refund)", styleId: "TotalLabel" },
        ],
      },
      {
        height: 21,
        cells: [
          { value: "Kewajiban Refund", styleId: "Cell" },
          { value: "Kewajiban Refund Belum Ditransfer", styleId: "Cell" },
          { value: s.utangRefundSaatIni, type: "Number", styleId: "Currency" },
          {
            value: `${analytics?.jumlahTransaksiUtangRefund ?? 0} pembatalan menunggu transfer refund`,
            styleId: "Cell",
          },
        ],
      },
    ];

    sheetsToBuild.push({
      name: "Ringkasan Keuangan",
      columnWidths: [165, 285, 140, 315],
      rows: summaryRows,
    });
  }

  // =========================================================================
  // SHEET 2: ANALISIS DISKON, DENDA & KINERJA PER CABANG / BULAN
  // =========================================================================
  if (rentals.length > 0 || expenses.length > 0) {
    const analysisHeadersBranch = [
      "Cabang",
      "Kota",
      "Jml Trx",
      "Trx Diskon",
      "Potensi Tanpa Diskon (Rp)",
      "Total Diskon (Rp)",
      "% Diskon",
      "Pendapatan Setelah Diskon (Rp)",
      "Kas Masuk Sewa (Rp)",
      "Denda Ditetapkan (Rp)",
      "Denda Dibayar (Rp)",
      "Piutang Denda (Rp)",
      "Pengeluaran (Rp)",
      "Refund Aktual (Rp)",
      "Saldo Kas Bersih (Rp)",
    ];

    const analysisRows: ExcelWorksheet["rows"] = [
      {
        height: 28,
        cells: [
          {
            value: "ANALISIS DISKON, DENDA & ARUS KAS PER CABANG DAN BULAN",
            styleId: "Title",
            mergeAcross: 14,
          },
        ],
      },
      {
        height: 19,
        cells: [
          {
            value: `Cabang: ${filterLabel}  •  Periode: ${periodLabel}  •  Perbandingan pendapatan sebelum diskon vs setelah diskon, denda, dan kas aktual`,
            styleId: "Subtitle",
            mergeAcross: 14,
          },
        ],
      },
      { height: 8, cells: [{ value: "" }] },
      {
        height: 22,
        cells: [
          {
            value: "1. REKAPITULASI PER CABANG (PERIODE AKTIF)",
            styleId: "SectionHeader",
            mergeAcross: 14,
          },
        ],
      },
      {
        height: 28,
        cells: analysisHeadersBranch.map((h) => ({ value: h, styleId: "Header" })),
      },
    ];

    const targetBranches =
      selectedBranchId !== "all"
        ? branches.filter((b) => b.id === selectedBranchId)
        : branches.length > 0
        ? branches
        : Array.from(
            new Map(
              rentals.map((r) => [
                r.branch_id,
                {
                  id: r.branch_id,
                  nama_cabang: r.branches?.nama_cabang || "Cabang",
                  kota: r.branches?.kota || "-",
                  alamat: null,
                } as Branch,
              ])
            ).values()
          );

    let gTrx = 0;
    let gDiskonTrx = 0;
    let gPotensi = 0;
    let gDiskon = 0;
    let gAfterDiskon = 0;
    let gKasSewa = 0;
    let gDendaTetap = 0;
    let gDendaBayar = 0;
    let gPiutangDenda = 0;
    let gPengeluaran = 0;
    let gRefund = 0;
    let gSaldo = 0;

    targetBranches.forEach((b, idx) => {
      const bAnalytics = computeFinanceAnalytics({
        rentals,
        expenses,
        branches,
        branchId: b.id,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      const bPeriodNonCancel = rentals.filter((r) => {
        if (r.branch_id !== b.id || r.status_sewa === "dibatalkan") return false;
        const txDate = (r.tanggal_pengambilan || r.created_at.slice(0, 10)).slice(
          0,
          10
        );
        return isDateWithinPeriod(txDate, startDate, endDate);
      });

      let bPotensi = 0;
      let bDiskon = 0;
      let bAfterDiskon = 0;
      let bDiskonTrx = 0;
      bPeriodNonCancel.forEach((r) => {
        const fin = computeRentalExcelFinancials(r);
        bPotensi += fin.hargaNormalVal;
        bDiskon += fin.diskonVal;
        bAfterDiskon += fin.totalVal;
        if (fin.diskonVal > 0) bDiskonTrx += 1;
      });

      gTrx += bPeriodNonCancel.length;
      gDiskonTrx += bDiskonTrx;
      gPotensi += bPotensi;
      gDiskon += bDiskon;
      gAfterDiskon += bAfterDiskon;
      gKasSewa += bAnalytics.uangMasukSewa;
      gDendaTetap += bAnalytics.dendaDitetapkanPeriode;
      gDendaBayar += bAnalytics.dendaDibayar;
      gPiutangDenda += bAnalytics.piutangDendaSaatIni;
      gPengeluaran += bAnalytics.totalPengeluaran;
      gRefund += bAnalytics.totalRefund;
      gSaldo += bAnalytics.saldoKasBersih;

      const isAlt = idx % 2 === 1;
      const cellStyle = isAlt ? "CellAlt" : "Cell";
      const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";
      const currStyle = isAlt ? "CurrencyAlt" : "Currency";

      analysisRows.push({
        height: 21,
        cells: [
          { value: getBranchDisplayName(b), styleId: cellStyle },
          { value: b.kota || "-", styleId: cellStyle },
          { value: bPeriodNonCancel.length, type: "Number", styleId: centerStyle },
          { value: bDiskonTrx, type: "Number", styleId: centerStyle },
          { value: bPotensi, type: "Number", styleId: currStyle },
          { value: bDiskon, type: "Number", styleId: currStyle },
          { value: formatPercentLabel(bDiskon, bPotensi), styleId: centerStyle },
          { value: bAfterDiskon, type: "Number", styleId: currStyle },
          { value: bAnalytics.uangMasukSewa, type: "Number", styleId: currStyle },
          { value: bAnalytics.dendaDitetapkanPeriode, type: "Number", styleId: currStyle },
          { value: bAnalytics.dendaDibayar, type: "Number", styleId: currStyle },
          { value: bAnalytics.piutangDendaSaatIni, type: "Number", styleId: currStyle },
          { value: bAnalytics.totalPengeluaran, type: "Number", styleId: currStyle },
          { value: bAnalytics.totalRefund, type: "Number", styleId: currStyle },
          { value: bAnalytics.saldoKasBersih, type: "Number", styleId: currStyle },
        ],
      });
    });

    analysisRows.push({
      height: 24,
      cells: [
        { value: "TOTAL PER CABANG", styleId: "TotalLabel", mergeAcross: 1 },
        { value: gTrx, type: "Number", styleId: "TotalNumber" },
        { value: gDiskonTrx, type: "Number", styleId: "TotalNumber" },
        { value: gPotensi, type: "Number", styleId: "TotalCurrency" },
        { value: gDiskon, type: "Number", styleId: "TotalCurrency" },
        { value: formatPercentLabel(gDiskon, gPotensi), styleId: "TotalNumber" },
        { value: gAfterDiskon, type: "Number", styleId: "TotalCurrency" },
        { value: gKasSewa, type: "Number", styleId: "TotalCurrency" },
        { value: gDendaTetap, type: "Number", styleId: "TotalCurrency" },
        { value: gDendaBayar, type: "Number", styleId: "TotalCurrency" },
        { value: gPiutangDenda, type: "Number", styleId: "TotalCurrency" },
        { value: gPengeluaran, type: "Number", styleId: "TotalCurrency" },
        { value: gRefund, type: "Number", styleId: "TotalCurrency" },
        { value: gSaldo, type: "Number", styleId: "TotalCurrency" },
      ],
    });

    // Bagian 2: Tren Bulanan
    const monthlySeries = buildMonthlyFinanceSeries({
      rentals,
      expenses,
      branches,
      branchId: selectedBranchId,
    });

    // Kumpulkan potensi tanpa diskon & diskon per bulan (berdasarkan tanggal sewa non-batal)
    const monthContractMap = new Map<
      string,
      {
        trxCount: number;
        diskonTrx: number;
        potensi: number;
        diskon: number;
        afterDiskon: number;
      }
    >();

    branchRentals.forEach((r) => {
      if (r.status_sewa === "dibatalkan") return;
      const txDate = (r.tanggal_pengambilan || r.created_at.slice(0, 10)).slice(
        0,
        10
      );
      if (txDate.length < 7) return;
      if (!isDateWithinPeriod(txDate, startDate, endDate)) return;
      const mKey = txDate.slice(0, 7);
      const cur = monthContractMap.get(mKey) || {
        trxCount: 0,
        diskonTrx: 0,
        potensi: 0,
        diskon: 0,
        afterDiskon: 0,
      };
      const fin = computeRentalExcelFinancials(r);
      cur.trxCount += 1;
      if (fin.diskonVal > 0) cur.diskonTrx += 1;
      cur.potensi += fin.hargaNormalVal;
      cur.diskon += fin.diskonVal;
      cur.afterDiskon += fin.totalVal;
      monthContractMap.set(mKey, cur);
    });

    const filteredMonths = monthlySeries.filter((pt) => {
      const mStart = `${pt.monthKey}-01`;
      const mEnd = `${pt.monthKey}-31`;
      if (startDate && mEnd < startDate) return false;
      if (endDate && mStart > endDate) return false;
      const hasContract = (monthContractMap.get(pt.monthKey)?.trxCount || 0) > 0;
      const hasCash =
        pt.income > 0 ||
        pt.expense > 0 ||
        pt.potonganPembatalan > 0 ||
        pt.diskon > 0 ||
        pt.dendaDitetapkan !== 0;
      return hasContract || hasCash;
    });

    analysisRows.push({ height: 14, cells: [{ value: "" }] });
    analysisRows.push({
      height: 22,
      cells: [
        {
          value: "2. TREN BULANAN — DISKON, DENDA & ARUS KAS",
          styleId: "SectionHeader",
          mergeAcross: 14,
        },
      ],
    });
    analysisRows.push({
      height: 28,
      cells: [
        { value: "Bulan", styleId: "Header", mergeAcross: 1 },
        { value: "Jml Trx", styleId: "Header" },
        { value: "Trx Diskon", styleId: "Header" },
        { value: "Potensi Tanpa Diskon (Rp)", styleId: "Header" },
        { value: "Total Diskon (Rp)", styleId: "Header" },
        { value: "% Diskon", styleId: "Header" },
        { value: "Pendapatan Setelah Diskon (Rp)", styleId: "Header" },
        { value: "Kas Masuk Sewa (Rp)", styleId: "Header" },
        { value: "Denda Ditetapkan (Rp)", styleId: "Header" },
        { value: "Denda Dibayar (Rp)", styleId: "Header" },
        { value: "Potongan Batal 25% (Rp)", styleId: "Header" },
        { value: "Pengeluaran (Rp)", styleId: "Header" },
        { value: "Refund Aktual (Rp)", styleId: "Header" },
        { value: "Saldo Kas Bersih (Rp)", styleId: "Header" },
      ],
    });

    let mTrx = 0;
    let mDiskonTrx = 0;
    let mPotensi = 0;
    let mDiskon = 0;
    let mAfterDiskon = 0;
    let mKasSewa = 0;
    let mDendaTetap = 0;
    let mDendaBayar = 0;
    let mPotBatal = 0;
    let mPengeluaran = 0;
    let mRefund = 0;
    let mSaldo = 0;

    if (filteredMonths.length === 0) {
      analysisRows.push({
        height: 21,
        cells: [
          {
            value: "Belum ada aktivitas keuangan bulanan pada filter periode ini.",
            styleId: "CellCenter",
            mergeAcross: 14,
          },
        ],
      });
    } else {
      filteredMonths.forEach((pt, idx) => {
        const mc = monthContractMap.get(pt.monthKey) || {
          trxCount: 0,
          diskonTrx: 0,
          potensi: 0,
          diskon: 0,
          afterDiskon: 0,
        };
        const isAlt = idx % 2 === 1;
        const cellStyle = isAlt ? "CellAlt" : "Cell";
        const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";
        const currStyle = isAlt ? "CurrencyAlt" : "Currency";

        mTrx += mc.trxCount;
        mDiskonTrx += mc.diskonTrx;
        mPotensi += mc.potensi;
        mDiskon += mc.diskon;
        mAfterDiskon += mc.afterDiskon;
        mKasSewa += pt.uangMasukSewa;
        mDendaTetap += pt.dendaDitetapkan;
        mDendaBayar += pt.dendaDibayar;
        mPotBatal += pt.potonganPembatalan;
        mPengeluaran += pt.pengeluaran;
        mRefund += pt.refund;
        mSaldo += pt.net;

        analysisRows.push({
          height: 21,
          cells: [
            {
              value: formatMonthKeyLabel(pt.monthKey),
              styleId: cellStyle,
              mergeAcross: 1,
            },
            { value: mc.trxCount, type: "Number", styleId: centerStyle },
            { value: mc.diskonTrx, type: "Number", styleId: centerStyle },
            { value: mc.potensi, type: "Number", styleId: currStyle },
            { value: mc.diskon, type: "Number", styleId: currStyle },
            {
              value: formatPercentLabel(mc.diskon, mc.potensi),
              styleId: centerStyle,
            },
            { value: mc.afterDiskon, type: "Number", styleId: currStyle },
            { value: pt.uangMasukSewa, type: "Number", styleId: currStyle },
            { value: pt.dendaDitetapkan, type: "Number", styleId: currStyle },
            { value: pt.dendaDibayar, type: "Number", styleId: currStyle },
            { value: pt.potonganPembatalan, type: "Number", styleId: currStyle },
            { value: pt.pengeluaran, type: "Number", styleId: currStyle },
            { value: pt.refund, type: "Number", styleId: currStyle },
            { value: pt.net, type: "Number", styleId: currStyle },
          ],
        });
      });

      analysisRows.push({
        height: 24,
        cells: [
          { value: "TOTAL BULANAN", styleId: "TotalLabel", mergeAcross: 1 },
          { value: mTrx, type: "Number", styleId: "TotalNumber" },
          { value: mDiskonTrx, type: "Number", styleId: "TotalNumber" },
          { value: mPotensi, type: "Number", styleId: "TotalCurrency" },
          { value: mDiskon, type: "Number", styleId: "TotalCurrency" },
          { value: formatPercentLabel(mDiskon, mPotensi), styleId: "TotalNumber" },
          { value: mAfterDiskon, type: "Number", styleId: "TotalCurrency" },
          { value: mKasSewa, type: "Number", styleId: "TotalCurrency" },
          { value: mDendaTetap, type: "Number", styleId: "TotalCurrency" },
          { value: mDendaBayar, type: "Number", styleId: "TotalCurrency" },
          { value: mPotBatal, type: "Number", styleId: "TotalCurrency" },
          { value: mPengeluaran, type: "Number", styleId: "TotalCurrency" },
          { value: mRefund, type: "Number", styleId: "TotalCurrency" },
          { value: mSaldo, type: "Number", styleId: "TotalCurrency" },
        ],
      });
    }

    sheetsToBuild.push({
      name: "Analisis Diskon & Cabang",
      columnWidths: [
        150, 105, 72, 78, 138, 115, 72, 138, 125, 115, 115, 118, 120, 112, 135,
      ],
      rows: analysisRows,
    });
  }

  // =========================================================================
  // SHEET 3: BUKU KAS (PERGERAKAN UANG AKTUAL KRONOLOGIS)
  // =========================================================================
  let totalIncome = 0;
  let totalExpense = 0;
  entries.forEach((e) => {
    if (e.type === "income") totalIncome += Number(e.amount) || 0;
    else if (e.type === "expense") totalExpense += Math.max(0, Number(e.amount) || 0);
  });

  const cashbookRows: ExcelWorksheet["rows"] = [
    {
      height: 28,
      cells: [
        {
          value: `BUKU KAS & ARUS KAS AKTUAL (${filterLabel} — ${periodLabel})`,
          styleId: "Title",
          mergeAcross: 10,
        },
      ],
    },
    {
      height: 19,
      cells: [
        {
          value: `Diekspor: ${exportedAt}  •  Total Catatan: ${entries.length}  •  DP, pelunasan, denda dibayar, pengeluaran & refund tercatat sesuai tanggal aktual`,
          styleId: "Subtitle",
          mergeAcross: 10,
        },
      ],
    },
    { height: 8, cells: [{ value: "" }] },
    {
      height: 26,
      cells: [
        { value: "No", styleId: "Header" },
        { value: "Tanggal Aktual", styleId: "Header" },
        { value: "Ref ID", styleId: "Header" },
        { value: "Cabang", styleId: "Header" },
        { value: "Klasifikasi", styleId: "Header" },
        { value: "Deskripsi", styleId: "Header" },
        { value: "Rincian & Catatan", styleId: "Header" },
        { value: "Kas Masuk (Rp)", styleId: "Header" },
        { value: "Kas Keluar (Rp)", styleId: "Header" },
        { value: "Saldo Berjalan (Rp)", styleId: "Header" },
        { value: "Bukti (Link 7 Hari)", styleId: "Header" },
      ],
    },
  ];

  entries.forEach((item, idx) => {
    const isAlt = idx % 2 === 1;
    const cellStyle = isAlt ? "CellAlt" : "Cell";
    const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";
    const currStyle = isAlt ? "CurrencyAlt" : "Currency";
    const linkStyle = isAlt ? "LinkAlt" : "Link";

    const typeLabel =
      item.categoryLabel ||
      (item.type === "income"
        ? "Kas Masuk"
        : item.type === "expense"
        ? "Kas Keluar"
        : "Non-Kas");

    const refId = item.refId || `#${idx + 1}`;

    const bucket: ProofBucket =
      item.proofBucket ||
      (item.type === "expense" ? "expense-proofs" : "rental-proofs");
    const urlMap = bucket === "rental-proofs" ? rentalUrlMap : expenseUrlMap;
    const proofs = normalizeProofAttachments(item.proofs, bucket);
    const resolvedUrls = proofs
      .map((p) => ({ proof: p, url: urlMap[p.path] || "" }))
      .filter((x) => Boolean(x.url));

    registerProofRows(
      refId,
      item.dateStr,
      item.branchName,
      typeLabel,
      item.title,
      resolvedUrls
    );

    const firstUrl = resolvedUrls[0]?.url;
    const proofCell: ExcelCell =
      resolvedUrls.length === 0
        ? { value: "-", styleId: centerStyle }
        : resolvedUrls.length === 1
        ? {
            value: "Buka Bukti (1 Gambar)",
            styleId: linkStyle,
            hyperlink: firstUrl,
          }
        : {
            value: `Buka Bukti 1 (Total ${resolvedUrls.length} — lihat Lampiran Bukti)`,
            styleId: linkStyle,
            hyperlink: firstUrl,
          };

    cashbookRows.push({
      height: 22,
      cells: [
        { value: idx + 1, type: "Number", styleId: centerStyle },
        { value: item.dateStr, styleId: centerStyle },
        { value: refId, styleId: centerStyle },
        { value: item.branchName, styleId: cellStyle },
        { value: typeLabel, styleId: centerStyle },
        { value: item.title, styleId: cellStyle },
        { value: item.subtitle, styleId: cellStyle },
        {
          value: item.type === "income" ? Number(item.amount) || 0 : 0,
          type: "Number",
          styleId: currStyle,
        },
        {
          value:
            item.type === "expense" ? Math.max(0, Number(item.amount) || 0) : 0,
          type: "Number",
          styleId: currStyle,
        },
        {
          value: Number(item.runningBalance) || 0,
          type: "Number",
          styleId: currStyle,
        },
        proofCell,
      ],
    });
  });

  cashbookRows.push({
    height: 25,
    cells: [
      { value: "TOTAL ARUS KAS PERIODE", styleId: "TotalLabel", mergeAcross: 6 },
      { value: totalIncome, type: "Number", styleId: "TotalCurrency" },
      { value: totalExpense, type: "Number", styleId: "TotalCurrency" },
      {
        value: totalIncome - totalExpense,
        type: "Number",
        styleId: "TotalCurrency",
      },
      { value: "", styleId: "TotalLabel" },
    ],
  });

  sheetsToBuild.push({
    name: "Buku Kas",
    columnWidths: [36, 95, 96, 125, 130, 185, 210, 115, 115, 125, 195],
    rows: cashbookRows,
  });

  // =========================================================================
  // SHEET 4: DETAIL TRANSAKSI SEWA (FOKUS AUDIT AKUNTANSI)
  // =========================================================================
  if (rentals.length > 0) {
    const detailTxHeaders = [
      "No",
      "Ref ID",
      "Tgl Sewa",
      "Cabang",
      "Pelanggan",
      "Unit iPhone",
      "Harga Normal (Rp)",
      "Diskon (Rp)",
      "Status Promo",
      "Harga Setelah Diskon (Rp)",
      "DP Awal (Rp)",
      "Pelunasan (Rp)",
      "Sisa Sewa (Rp)",
      "Denda Ditetapkan (Rp)",
      "Denda Dibayar (Rp)",
      "Refund Aktual (Rp)",
      "Status Sewa",
      "Status Bayar",
    ];

    const detailTxRows: ExcelWorksheet["rows"] = [
      {
        height: 28,
        cells: [
          {
            value: `DETAIL TRANSAKSI SEWA (${filterLabel} — ${periodLabel})`,
            styleId: "Title",
            mergeAcross: 17,
          },
        ],
      },
      {
        height: 19,
        cells: [
          {
            value: `Total: ${scopedRentals.length} transaksi terkait periode ini  •  DP Awal + Pelunasan = Total Pembayaran Sewa Diterima`,
            styleId: "Subtitle",
            mergeAcross: 17,
          },
        ],
      },
      { height: 8, cells: [{ value: "" }] },
      {
        height: 28,
        cells: detailTxHeaders.map((h) => ({ value: h, styleId: "Header" })),
      },
    ];

    let dtNormal = 0;
    let dtDiskon = 0;
    let dtDiskonCount = 0;
    let dtDeal = 0;
    let dtDpAwal = 0;
    let dtPelunasan = 0;
    let dtSisa = 0;
    let dtDendaTetap = 0;
    let dtDendaBayar = 0;
    let dtRefund = 0;

    if (scopedRentals.length === 0) {
      detailTxRows.push({
        height: 22,
        cells: [
          {
            value: "Tidak ada transaksi sewa pada filter cabang & periode ini.",
            styleId: "CellCenter",
            mergeAcross: 17,
          },
        ],
      });
    } else {
      scopedRentals.forEach((r, idx) => {
        const isAlt = idx % 2 === 1;
        const cellStyle = isAlt ? "CellAlt" : "Cell";
        const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";
        const currStyle = isAlt ? "CurrencyAlt" : "Currency";

        const fin = computeRentalExcelFinancials(r);
        const { dpAwal, pelunasan } = splitDpAndPelunasan(r);
        const branchName =
          branchNameById.get(r.branch_id) ||
          r.branches?.nama_cabang ||
          "-";
        const txDate = (r.tanggal_pengambilan || r.created_at.slice(0, 10)).slice(
          0,
          10
        );

        if (!fin.isCancelled) {
          dtNormal += fin.hargaNormalVal;
          dtDiskon += fin.diskonVal;
          if (fin.diskonVal > 0) dtDiskonCount += 1;
          dtDeal += fin.totalVal;
          dtDpAwal += dpAwal;
          dtPelunasan += pelunasan;
          dtSisa += fin.sisaVal;
        }
        dtDendaTetap += fin.fineAmount;
        dtDendaBayar += fin.paidFineVal;
        dtRefund += fin.refundDitransferVal;

        detailTxRows.push({
          height: 21,
          cells: [
            { value: idx + 1, type: "Number", styleId: centerStyle },
            { value: formatRefId("TRX", r.id), styleId: centerStyle },
            { value: txDate, styleId: centerStyle },
            { value: branchName, styleId: cellStyle },
            { value: r.customers?.nama || "-", styleId: cellStyle },
            { value: r.iphones?.nama_unit || "-", styleId: cellStyle },
            { value: fin.hargaNormalVal, type: "Number", styleId: currStyle },
            { value: fin.diskonVal, type: "Number", styleId: currStyle },
            { value: fin.promoStatusLabel, styleId: centerStyle },
            { value: fin.totalVal, type: "Number", styleId: currStyle },
            { value: dpAwal, type: "Number", styleId: currStyle },
            { value: pelunasan, type: "Number", styleId: currStyle },
            { value: fin.sisaVal, type: "Number", styleId: currStyle },
            { value: fin.fineAmount, type: "Number", styleId: currStyle },
            { value: fin.paidFineVal, type: "Number", styleId: currStyle },
            { value: fin.refundDitransferVal, type: "Number", styleId: currStyle },
            { value: formatRentalStatusLabel(r.status_sewa), styleId: centerStyle },
            {
              value: formatPaymentStatusLabel(r.status_pembayaran),
              styleId: centerStyle,
            },
          ],
        });
      });

      detailTxRows.push({
        height: 24,
        cells: [
          {
            value: "TOTAL TRANSAKSI (NON-BATAL + DENDA & REFUND)",
            styleId: "TotalLabel",
            mergeAcross: 5,
          },
          { value: dtNormal, type: "Number", styleId: "TotalCurrency" },
          { value: dtDiskon, type: "Number", styleId: "TotalCurrency" },
          { value: `${dtDiskonCount} Diskon`, styleId: "TotalNumber" },
          { value: dtDeal, type: "Number", styleId: "TotalCurrency" },
          { value: dtDpAwal, type: "Number", styleId: "TotalCurrency" },
          { value: dtPelunasan, type: "Number", styleId: "TotalCurrency" },
          { value: dtSisa, type: "Number", styleId: "TotalCurrency" },
          { value: dtDendaTetap, type: "Number", styleId: "TotalCurrency" },
          { value: dtDendaBayar, type: "Number", styleId: "TotalCurrency" },
          { value: dtRefund, type: "Number", styleId: "TotalCurrency" },
          { value: "", styleId: "TotalLabel", mergeAcross: 1 },
        ],
      });
    }

    sheetsToBuild.push({
      name: "Detail Transaksi",
      columnWidths: [
        36, 96, 92, 125, 135, 130, 120, 105, 92, 125, 110, 110, 110, 110, 110,
        110, 100, 95,
      ],
      rows: detailTxRows,
    });
  }

  // =========================================================================
  // SHEET 5: DETAIL PENGELUARAN OPERASIONAL (+ REKAP PER KATEGORI)
  // =========================================================================
  if (analytics) {
    const expRows: ExcelWorksheet["rows"] = [
      {
        height: 28,
        cells: [
          {
            value: `DETAIL PENGELUARAN OPERASIONAL (${filterLabel} — ${periodLabel})`,
            styleId: "Title",
            mergeAcross: 8,
          },
        ],
      },
      {
        height: 19,
        cells: [
          {
            value: `Total Catatan: ${filteredExpenses.length} pengeluaran  •  Total Nominal: Rp ${analytics.totalPengeluaran.toLocaleString("id-ID")}`,
            styleId: "Subtitle",
            mergeAcross: 8,
          },
        ],
      },
      { height: 8, cells: [{ value: "" }] },
      {
        height: 22,
        cells: [
          {
            value: "1. REKAP PENGELUARAN PER KATEGORI",
            styleId: "SectionHeader",
            mergeAcross: 8,
          },
        ],
      },
      {
        height: 24,
        cells: [
          { value: "No", styleId: "Header" },
          { value: "Kategori Pengeluaran", styleId: "Header", mergeAcross: 3 },
          { value: "Jumlah Catatan", styleId: "Header" },
          { value: "Total Nominal (Rp)", styleId: "Header" },
          { value: "Porsi (%)", styleId: "Header" },
          { value: "Keterangan", styleId: "Header" },
        ],
      },
    ];

    if (analytics.expenseCategories.length === 0) {
      expRows.push({
        height: 21,
        cells: [
          {
            value: "Belum ada pengeluaran operasional pada periode ini.",
            styleId: "CellCenter",
            mergeAcross: 8,
          },
        ],
      });
    } else {
      analytics.expenseCategories.forEach((cat, idx) => {
        const isAlt = idx % 2 === 1;
        const cellStyle = isAlt ? "CellAlt" : "Cell";
        const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";
        const currStyle = isAlt ? "CurrencyAlt" : "Currency";
        expRows.push({
          height: 21,
          cells: [
            { value: idx + 1, type: "Number", styleId: centerStyle },
            { value: cat.kategori, styleId: cellStyle, mergeAcross: 3 },
            { value: cat.jumlah, type: "Number", styleId: centerStyle },
            { value: cat.nominal, type: "Number", styleId: currStyle },
            { value: `${cat.persen}%`, styleId: centerStyle },
            {
              value: `${cat.jumlah} transaksi pengeluaran`,
              styleId: cellStyle,
            },
          ],
        });
      });

      expRows.push({
        height: 24,
        cells: [
          { value: "TOTAL PENGELUARAN", styleId: "TotalLabel", mergeAcross: 4 },
          {
            value: filteredExpenses.length,
            type: "Number",
            styleId: "TotalNumber",
          },
          {
            value: analytics.totalPengeluaran,
            type: "Number",
            styleId: "TotalCurrency",
          },
          { value: "100%", styleId: "TotalNumber" },
          { value: "", styleId: "TotalLabel" },
        ],
      });
    }

    expRows.push({ height: 14, cells: [{ value: "" }] });
    expRows.push({
      height: 22,
      cells: [
        {
          value: "2. RINCIAN SELURUH PENGELUARAN OPERASIONAL",
          styleId: "SectionHeader",
          mergeAcross: 8,
        },
      ],
    });
    expRows.push({
      height: 26,
      cells: [
        { value: "No", styleId: "Header" },
        { value: "Ref ID", styleId: "Header" },
        { value: "Tanggal", styleId: "Header" },
        { value: "Cabang", styleId: "Header" },
        { value: "Kategori", styleId: "Header" },
        { value: "Keterangan / Deskripsi", styleId: "Header" },
        { value: "Nominal (Rp)", styleId: "Header" },
        { value: "Nama File Bukti", styleId: "Header" },
        { value: "Tautan Bukti (Link 7 Hari)", styleId: "Header" },
      ],
    });

    if (filteredExpenses.length === 0) {
      expRows.push({
        height: 21,
        cells: [
          {
            value: "Belum ada catatan pengeluaran pada filter ini.",
            styleId: "CellCenter",
            mergeAcross: 8,
          },
        ],
      });
    } else {
      const sortedExpenses = [...filteredExpenses].sort((a, b) =>
        (b.tanggal || "").localeCompare(a.tanggal || "")
      );
      let expTotal = 0;

      sortedExpenses.forEach((e, idx) => {
        const isAlt = idx % 2 === 1;
        const cellStyle = isAlt ? "CellAlt" : "Cell";
        const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";
        const currStyle = isAlt ? "CurrencyAlt" : "Currency";
        const linkStyle = isAlt ? "LinkAlt" : "Link";

        const nominal = Math.max(0, Number(e.nominal) || 0);
        expTotal += nominal;
        const branchName =
          branchNameById.get(e.branch_id) ||
          e.branches?.nama_cabang ||
          "-";
        const refId = formatRefId("EXP", e.id);
        const proofs = normalizeProofAttachments(
          e.bukti_pengeluaran,
          "expense-proofs"
        );
        const resolvedUrls = proofs
          .map((p) => ({ proof: p, url: expenseUrlMap[p.path] || "" }))
          .filter((x) => Boolean(x.url));

        const expKategori = extractExpenseCategory(e.keterangan);
        registerProofRows(
          refId,
          (e.tanggal || "").slice(0, 10),
          branchName,
          "Pengeluaran",
          expKategori,
          resolvedUrls
        );

        const fileNamesStr =
          proofs.length > 0 ? proofs.map((p) => p.name).join(", ") : "-";
        const firstUrl = resolvedUrls[0]?.url;
        const proofCell: ExcelCell =
          resolvedUrls.length === 0
            ? { value: "-", styleId: centerStyle }
            : resolvedUrls.length === 1
            ? {
                value: "Buka Bukti (1 Gambar)",
                styleId: linkStyle,
                hyperlink: firstUrl,
              }
            : {
                value: `Buka Bukti 1 (Total ${resolvedUrls.length} — lihat Lampiran Bukti)`,
                styleId: linkStyle,
                hyperlink: firstUrl,
              };

        expRows.push({
          height: 21,
          cells: [
            { value: idx + 1, type: "Number", styleId: centerStyle },
            { value: refId, styleId: centerStyle },
            { value: (e.tanggal || "-").slice(0, 10), styleId: centerStyle },
            { value: branchName, styleId: cellStyle },
            { value: expKategori, styleId: cellStyle },
            { value: e.keterangan || "-", styleId: cellStyle },
            { value: nominal, type: "Number", styleId: currStyle },
            { value: fileNamesStr, styleId: cellStyle },
            proofCell,
          ],
        });
      });

      expRows.push({
        height: 24,
        cells: [
          {
            value: "TOTAL PENGELUARAN OPERASIONAL",
            styleId: "TotalLabel",
            mergeAcross: 5,
          },
          { value: expTotal, type: "Number", styleId: "TotalCurrency" },
          { value: "", styleId: "TotalLabel", mergeAcross: 1 },
        ],
      });
    }

    sheetsToBuild.push({
      name: "Detail Pengeluaran",
      columnWidths: [36, 96, 92, 125, 135, 225, 120, 165, 195],
      rows: expRows,
    });
  }

  // =========================================================================
  // SHEET 6: PIUTANG AKTIF & KEWAJIBAN REFUND (SNAPSHOT LINTAS PERIODE)
  // =========================================================================
  if (rentals.length > 0) {
    const receivablesList = branchRentals
      .map((r) => {
        const sisaSewa = getRentalRemainingReceivable(r);
        const { fineAmount } = extractRentalFine(r);
        const history = normalizePaymentHistory(r.riwayat_pembayaran);
        const hasPenetapanDendaEvent = history.some(
          (ev) => ev.tipe === "penetapan_denda"
        );
        const isLegacyFinishedFine =
          fineAmount > 0 &&
          !(Number(r.denda) > 0) &&
          !hasPenetapanDendaEvent &&
          r.status_sewa === "selesai";
        const sisaDenda =
          r.status_sewa === "dibatalkan" || isLegacyFinishedFine
            ? 0
            : getRemainingFineReceivable(r);
        const totalPiutang = sisaSewa + sisaDenda;
        return { r, sisaSewa, sisaDenda, totalPiutang };
      })
      .filter((item) => item.totalPiutang > 0);

    const cancelRefundList = branchRentals
      .filter((r) => r.status_sewa === "dibatalkan")
      .map((r) => {
        const breakdown = getRentalCancellationBreakdown(r);
        const history = normalizePaymentHistory(r.riwayat_pembayaran);
        const hasCancelPotonganEvent = history.some(
          (ev) => ev.tipe === "potongan_pembatalan"
        );
        const legacyCancelWithoutEvent =
          !hasCancelPotonganEvent && breakdown.paidAmount > 0;
        const refState = getRemainingCancelRefund(r);
        const sudahTransfer = legacyCancelWithoutEvent
          ? breakdown.refundAmount
          : refState.sudahDirefund;
        const sisaTransfer = legacyCancelWithoutEvent
          ? 0
          : refState.sisaRefund;
        return {
          r,
          paidAmount: breakdown.paidAmount,
          retainedFee: breakdown.retainedFee,
          hakRefund: breakdown.refundAmount,
          sudahTransfer,
          sisaTransfer,
          legacyCancelWithoutEvent,
        };
      })
      .filter((item) => item.paidAmount > 0 || item.hakRefund > 0);

    const prRows: ExcelWorksheet["rows"] = [
      {
        height: 28,
        cells: [
          {
            value: `POSISI PIUTANG AKTIF & KEWAJIBAN REFUND (${filterLabel})`,
            styleId: "Title",
            mergeAcross: 12,
          },
        ],
      },
      {
        height: 19,
        cells: [
          {
            value: `Snapshot Lintas Periode per ${exportedAt}  •  ${receivablesList.length} piutang aktif  •  ${cancelRefundList.filter((x) => x.sisaTransfer > 0).length} refund menunggu transfer`,
            styleId: "Subtitle",
            mergeAcross: 12,
          },
        ],
      },
      { height: 8, cells: [{ value: "" }] },
      {
        height: 22,
        cells: [
          {
            value: "1. DAFTAR PIUTANG AKTIF BELUM LUNAS (SEWA & DENDA)",
            styleId: "SectionHeader",
            mergeAcross: 12,
          },
        ],
      },
      {
        height: 26,
        cells: [
          { value: "No", styleId: "Header" },
          { value: "Ref ID", styleId: "Header" },
          { value: "Cabang", styleId: "Header" },
          { value: "Pelanggan", styleId: "Header" },
          { value: "No. WhatsApp", styleId: "Header" },
          { value: "Unit iPhone", styleId: "Header" },
          { value: "Tgl Sewa", styleId: "Header" },
          { value: "Total Sewa (Rp)", styleId: "Header" },
          { value: "Sudah Dibayar (Rp)", styleId: "Header" },
          { value: "Sisa Piutang Sewa (Rp)", styleId: "Header" },
          { value: "Piutang Denda (Rp)", styleId: "Header" },
          { value: "Total Piutang (Rp)", styleId: "Header" },
          { value: "Status Sewa", styleId: "Header" },
        ],
      },
    ];

    if (receivablesList.length === 0) {
      prRows.push({
        height: 21,
        cells: [
          {
            value: "Tidak ada piutang aktif yang belum dibayar.",
            styleId: "CellCenter",
            mergeAcross: 12,
          },
        ],
      });
    } else {
      let totSewa = 0;
      let totPaid = 0;
      let totSisaSewa = 0;
      let totSisaDenda = 0;
      let totPiutang = 0;

      receivablesList.forEach(({ r, sisaSewa, sisaDenda, totalPiutang }, idx) => {
        const isAlt = idx % 2 === 1;
        const cellStyle = isAlt ? "CellAlt" : "Cell";
        const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";
        const currStyle = isAlt ? "CurrencyAlt" : "Currency";

        const totalVal = Math.max(0, Number(r.total_bayar) || 0);
        const dpVal = Math.max(0, Number(r.dp) || 0);
        const branchName =
          branchNameById.get(r.branch_id) ||
          r.branches?.nama_cabang ||
          "-";
        const txDate = (r.tanggal_pengambilan || r.created_at.slice(0, 10)).slice(
          0,
          10
        );

        totSewa += totalVal;
        totPaid += dpVal;
        totSisaSewa += sisaSewa;
        totSisaDenda += sisaDenda;
        totPiutang += totalPiutang;

        prRows.push({
          height: 21,
          cells: [
            { value: idx + 1, type: "Number", styleId: centerStyle },
            { value: formatRefId("TRX", r.id), styleId: centerStyle },
            { value: branchName, styleId: cellStyle },
            { value: r.customers?.nama || "-", styleId: cellStyle },
            { value: r.customers?.no_whatsapp || "-", styleId: cellStyle },
            { value: r.iphones?.nama_unit || "-", styleId: cellStyle },
            { value: txDate, styleId: centerStyle },
            { value: totalVal, type: "Number", styleId: currStyle },
            { value: dpVal, type: "Number", styleId: currStyle },
            { value: sisaSewa, type: "Number", styleId: currStyle },
            { value: sisaDenda, type: "Number", styleId: currStyle },
            { value: totalPiutang, type: "Number", styleId: currStyle },
            { value: formatRentalStatusLabel(r.status_sewa), styleId: centerStyle },
          ],
        });
      });

      prRows.push({
        height: 24,
        cells: [
          {
            value: "TOTAL PIUTANG AKTIF BELUM DIBAYAR",
            styleId: "TotalLabel",
            mergeAcross: 6,
          },
          { value: totSewa, type: "Number", styleId: "TotalCurrency" },
          { value: totPaid, type: "Number", styleId: "TotalCurrency" },
          { value: totSisaSewa, type: "Number", styleId: "TotalCurrency" },
          { value: totSisaDenda, type: "Number", styleId: "TotalCurrency" },
          { value: totPiutang, type: "Number", styleId: "TotalCurrency" },
          { value: "", styleId: "TotalLabel" },
        ],
      });
    }

    prRows.push({ height: 14, cells: [{ value: "" }] });
    prRows.push({
      height: 22,
      cells: [
        {
          value: "2. DAFTAR PEMBATALAN & KEWAJIBAN REFUND",
          styleId: "SectionHeader",
          mergeAcross: 12,
        },
      ],
    });
    prRows.push({
      height: 26,
      cells: [
        { value: "No", styleId: "Header" },
        { value: "Ref ID", styleId: "Header" },
        { value: "Cabang", styleId: "Header" },
        { value: "Pelanggan", styleId: "Header" },
        { value: "No. WhatsApp", styleId: "Header" },
        { value: "Unit iPhone", styleId: "Header" },
        { value: "Tgl Sewa", styleId: "Header" },
        { value: "Uang Masuk (Rp)", styleId: "Header" },
        { value: "Potongan 25% (Rp)", styleId: "Header" },
        { value: "Hak Refund (Rp)", styleId: "Header" },
        { value: "Sudah Ditransfer (Rp)", styleId: "Header" },
        { value: "Sisa Wajib Transfer (Rp)", styleId: "Header" },
        { value: "Status Penyelesaian", styleId: "Header" },
      ],
    });

    if (cancelRefundList.length === 0) {
      prRows.push({
        height: 21,
        cells: [
          {
            value: "Tidak ada data pembatalan yang memiliki kewajiban refund.",
            styleId: "CellCenter",
            mergeAcross: 12,
          },
        ],
      });
    } else {
      let totMasuk = 0;
      let totPot = 0;
      let totHak = 0;
      let totDone = 0;
      let totSisa = 0;

      cancelRefundList.forEach((item, idx) => {
        const isAlt = idx % 2 === 1;
        const cellStyle = isAlt ? "CellAlt" : "Cell";
        const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";
        const currStyle = isAlt ? "CurrencyAlt" : "Currency";

        const branchName =
          branchNameById.get(item.r.branch_id) ||
          item.r.branches?.nama_cabang ||
          "-";
        const txDate = (
          item.r.tanggal_pengambilan || item.r.created_at.slice(0, 10)
        ).slice(0, 10);

        totMasuk += item.paidAmount;
        totPot += item.retainedFee;
        totHak += item.hakRefund;
        totDone += item.sudahTransfer;
        totSisa += item.sisaTransfer;

        const statusLabel =
          item.hakRefund <= 0
            ? "Tanpa Refund"
            : item.sisaTransfer <= 0
            ? item.legacyCancelWithoutEvent
              ? "Selesai (Data Lama)"
              : "Refund Lunas"
            : item.sudahTransfer > 0
            ? "Refund Sebagian"
            : "Menunggu Transfer";

        prRows.push({
          height: 21,
          cells: [
            { value: idx + 1, type: "Number", styleId: centerStyle },
            { value: formatRefId("TRX", item.r.id), styleId: centerStyle },
            { value: branchName, styleId: cellStyle },
            { value: item.r.customers?.nama || "-", styleId: cellStyle },
            { value: item.r.customers?.no_whatsapp || "-", styleId: cellStyle },
            { value: item.r.iphones?.nama_unit || "-", styleId: cellStyle },
            { value: txDate, styleId: centerStyle },
            { value: item.paidAmount, type: "Number", styleId: currStyle },
            { value: item.retainedFee, type: "Number", styleId: currStyle },
            { value: item.hakRefund, type: "Number", styleId: currStyle },
            { value: item.sudahTransfer, type: "Number", styleId: currStyle },
            { value: item.sisaTransfer, type: "Number", styleId: currStyle },
            { value: statusLabel, styleId: centerStyle },
          ],
        });
      });

      prRows.push({
        height: 24,
        cells: [
          {
            value: "TOTAL PEMBATALAN & KEWAJIBAN REFUND",
            styleId: "TotalLabel",
            mergeAcross: 6,
          },
          { value: totMasuk, type: "Number", styleId: "TotalCurrency" },
          { value: totPot, type: "Number", styleId: "TotalCurrency" },
          { value: totHak, type: "Number", styleId: "TotalCurrency" },
          { value: totDone, type: "Number", styleId: "TotalCurrency" },
          { value: totSisa, type: "Number", styleId: "TotalCurrency" },
          { value: "", styleId: "TotalLabel" },
        ],
      });
    }

    sheetsToBuild.push({
      name: "Piutang & Refund",
      columnWidths: [
        36, 96, 125, 135, 115, 125, 92, 115, 115, 115, 115, 120, 125,
      ],
      rows: prRows,
    });
  }

  // =========================================================================
  // SHEET 7 (OTOMATIS): LAMPIRAN LINK BUKTI TRANSAKSI & PENGELUARAN
  // =========================================================================
  if (proofAttachmentRows.length > 0) {
    const proofHeaders = [
      "No",
      "Ref ID",
      "Tanggal",
      "Cabang",
      "Tipe",
      "Deskripsi",
      "Bukti Ke-",
      "Nama File",
      "Tautan Bukti (Klik)",
      "URL Akses (Berlaku 7 Hari)",
    ];
    const proofSheetRows: ExcelWorksheet["rows"] = [
      {
        height: 24,
        cells: [
          {
            value: "LAMPIRAN LINK BUKTI TRANSAKSI & PENGELUARAN",
            styleId: "Title",
            mergeAcross: proofHeaders.length - 1,
          },
        ],
      },
      {
        height: 18,
        cells: [
          {
            value: `Total Lampiran: ${proofAttachmentRows.length} gambar • Tautan Signed URL berlaku 7 hari sejak diekspor (${exportedAt})`,
            styleId: "Subtitle",
            mergeAcross: proofHeaders.length - 1,
          },
        ],
      },
      { height: 8, cells: [{ value: "" }] },
      {
        height: 24,
        cells: proofHeaders.map((h) => ({ value: h, styleId: "Header" })),
      },
      ...proofAttachmentRows.map((row, idx) => {
        const isAlt = idx % 2 === 1;
        const cellStyle = isAlt ? "CellAlt" : "Cell";
        const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";
        const linkStyle = isAlt ? "LinkAlt" : "Link";
        return {
          height: 21,
          cells: [
            { value: idx + 1, type: "Number" as const, styleId: centerStyle },
            { value: row.refId, styleId: centerStyle },
            { value: row.dateStr, styleId: centerStyle },
            { value: row.branchName, styleId: cellStyle },
            { value: row.typeLabel, styleId: centerStyle },
            { value: row.title, styleId: cellStyle },
            {
              value: `${row.proofIndex} / ${row.totalProofs}`,
              styleId: centerStyle,
            },
            { value: row.fileName, styleId: cellStyle },
            {
              value: `Buka Bukti #${row.proofIndex}`,
              styleId: linkStyle,
              hyperlink: row.signedUrl,
            },
            {
              value: row.signedUrl,
              styleId: linkStyle,
              hyperlink: row.signedUrl,
            },
          ],
        };
      }),
    ];

    sheetsToBuild.push({
      name: "Lampiran Bukti",
      columnWidths: [36, 96, 95, 120, 120, 185, 75, 160, 135, 290],
      rows: proofSheetRows,
    });
  }

  const xlsxBytes = buildXlsxBytes(sheetsToBuild);

  const safeSlug = filterLabel
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  downloadXlsxFile(
    xlsxBytes,
    `Laporan-Keuangan-Sewa-iPhone-${safeSlug || "Semua"}-${getTodayFilenameStamp()}.xlsx`
  );
}
