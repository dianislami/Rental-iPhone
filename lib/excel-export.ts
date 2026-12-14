import {
  Branch,
  CustomerSurveyRecord,
  extractRentalFine,
  getRentalCancellationBreakdown,
  getRentalRecognizedIncome,
  normalizeProofAttachments,
  ProofAttachment,
  ProofBucket,
  RentalTransaction,
} from "@/lib/admin-types";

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
    "Total Bayar (Rp)",
    "DP (Rp)",
    "Sisa Bayar (Rp)",
    "Denda (Rp)",
    "Pemasukan Diakui (Rp)",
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
          value: `Filter: ${filterLabel}  •  Total Data: ${rentals.length} transaksi  •  Diekspor: ${exportedAt}`,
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

  let totalRevenue = 0;
  let totalDp = 0;
  let totalRemaining = 0;
  let totalFine = 0;
  let totalRecognizedIncome = 0;

  rentals.forEach((r, idx) => {
    const isAlt = idx % 2 === 1;
    const cellStyle = isAlt ? "CellAlt" : "Cell";
    const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";
    const currStyle = isAlt ? "CurrencyAlt" : "Currency";
    const linkStyle = isAlt ? "LinkAlt" : "Link";

    const branchObj = branches.find((b) => b.id === r.branch_id);
    const branchName =
      r.branches?.nama_cabang || branchObj?.nama_cabang || "-";
    const totalVal = Number(r.total_bayar) || 0;
    const dpVal = Number(r.dp) || 0;
    const { fineAmount, cleanCatatan } = extractRentalFine(r);
    const recognizedIncome = getRentalRecognizedIncome(r);
    const isCancelled = r.status_sewa === "dibatalkan";
    const cancelInfo = isCancelled
      ? getRentalCancellationBreakdown(r)
      : null;
    const sisaVal = isCancelled
      ? 0
      : r.status_pembayaran === "lunas"
      ? 0
      : r.sisa_bayar !== undefined
      ? Number(r.sisa_bayar) || 0
      : Math.max(0, totalVal - dpVal);

    if (!isCancelled) {
      totalRevenue += totalVal;
      totalDp += dpVal;
      totalRemaining += sisaVal;
    }
    totalFine += fineAmount;
    totalRecognizedIncome += recognizedIncome;

    const ambilStr = `${r.tanggal_pengambilan || "-"} ${
      r.jam_pengambilan ? r.jam_pengambilan.slice(0, 5) : ""
    }`.trim();
    const kembaliStr = `${r.tanggal_pengembalian || "-"} ${
      r.jam_pengembalian ? r.jam_pengembalian.slice(0, 5) : ""
    }`.trim();

    const cancelSummaryNote =
      cancelInfo && cancelInfo.paidAmount > 0
        ? `Potongan batal 25%: Rp ${cancelInfo.retainedFee.toLocaleString(
            "id-ID"
          )}, Refund: Rp ${cancelInfo.refundAmount.toLocaleString("id-ID")}`
        : "";
    const catatanFinal = [cancelSummaryNote, cleanCatatan]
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
        { value: totalVal, type: "Number", styleId: currStyle },
        { value: dpVal, type: "Number", styleId: currStyle },
        { value: sisaVal, type: "Number", styleId: currStyle },
        { value: fineAmount, type: "Number", styleId: currStyle },
        { value: recognizedIncome, type: "Number", styleId: currStyle },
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

  // Total summary row (including fines & 25% cancellation fees)
  txRows.push({
    height: 24,
    cells: [
      {
        value: "TOTAL KESELURUHAN (TERMASUK DENDA & POTONGAN BATAL 25%)",
        styleId: "TotalLabel",
        mergeAcross: 10,
      },
      { value: totalRevenue, type: "Number", styleId: "TotalCurrency" },
      { value: totalDp, type: "Number", styleId: "TotalCurrency" },
      { value: totalRemaining, type: "Number", styleId: "TotalCurrency" },
      { value: totalFine, type: "Number", styleId: "TotalCurrency" },
      { value: totalRecognizedIncome, type: "Number", styleId: "TotalCurrency" },
      { value: "", styleId: "TotalLabel", mergeAcross: 5 },
    ],
  });

  // Sheet 2: Branch Summary
  const summaryHeaders = [
    "Cabang",
    "Kota",
    "Total Transaksi",
    "Sedang Disewa",
    "Terjadwal",
    "Selesai",
    "Dibatalkan",
    "Total Pendapatan (Rp)",
  ];

  const summaryRows: ExcelWorksheet["rows"] = [
    {
      height: 24,
      cells: [
        {
          value: "RINGKASAN TRANSAKSI PER CABANG — SEWA IPHONE",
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
      height: 24,
      cells: summaryHeaders.map((h) => ({ value: h, styleId: "Header" })),
    },
  ];

  let grandTotalTx = 0;
  let grandActive = 0;
  let grandScheduled = 0;
  let grandDone = 0;
  let grandCancelled = 0;
  let grandIncome = 0;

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
    const income = bRentals.reduce(
      (sum, r) => sum + getRentalRecognizedIncome(r),
      0
    );

    grandTotalTx += bRentals.length;
    grandActive += active;
    grandScheduled += scheduled;
    grandDone += done;
    grandCancelled += cancelled;
    grandIncome += income;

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
        { value: active, type: "Number", styleId: centerStyle },
        { value: scheduled, type: "Number", styleId: centerStyle },
        { value: done, type: "Number", styleId: centerStyle },
        { value: cancelled, type: "Number", styleId: centerStyle },
        { value: income, type: "Number", styleId: currStyle },
      ],
    });
  });

  summaryRows.push({
    height: 24,
    cells: [
      { value: "TOTAL KESELURUHAN", styleId: "TotalLabel", mergeAcross: 1 },
      { value: grandTotalTx, type: "Number", styleId: "TotalNumber" },
      { value: grandActive, type: "Number", styleId: "TotalNumber" },
      { value: grandScheduled, type: "Number", styleId: "TotalNumber" },
      { value: grandDone, type: "Number", styleId: "TotalNumber" },
      { value: grandCancelled, type: "Number", styleId: "TotalNumber" },
      { value: grandIncome, type: "Number", styleId: "TotalCurrency" },
    ],
  });

  const sheetsToBuild: ExcelWorksheet[] = [
    {
      name: "Data Transaksi",
      columnWidths: [
        36, 118, 130, 145, 115, 135, 72, 105, 105, 115, 115, 110, 95, 105, 95,
        125, 110, 105, 135, 120, 210, 195,
      ],
      rows: txRows,
    },
    {
      name: "Ringkasan Cabang",
      columnWidths: [155, 120, 95, 95, 90, 85, 90, 135],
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
  branchName: string;
  title: string;
  subtitle: string;
  type: "income" | "expense";
  amount: number;
  runningBalance: number;
  proofs?: ProofAttachment[];
  proofBucket?: ProofBucket;
}

export async function exportCashflowToExcel(options: {
  entries: CashflowExportEntry[];
  filterLabel?: string;
}) {
  const { entries, filterLabel = "Semua Cabang" } = options;
  const exportedAt = formatDateTimeId(new Date().toISOString());

  // Ambil Signed URL berlaku 7 hari untuk seluruh bukti pemasukan & pengeluaran
  const rentalPaths: string[] = [];
  const expensePaths: string[] = [];
  entries.forEach((item) => {
    const bucket: ProofBucket =
      item.proofBucket ||
      (item.type === "income" ? "rental-proofs" : "expense-proofs");
    const list = normalizeProofAttachments(item.proofs, bucket);
    list.forEach((p) => {
      if (bucket === "rental-proofs") rentalPaths.push(p.path);
      else expensePaths.push(p.path);
    });
  });

  const [rentalUrlMap, expenseUrlMap] = await Promise.all([
    fetchProofSignedUrlMap("rental-proofs", rentalPaths),
    fetchProofSignedUrlMap("expense-proofs", expensePaths),
  ]);

  let totalIncome = 0;
  let totalExpense = 0;
  entries.forEach((e) => {
    if (e.type === "income") totalIncome += Number(e.amount) || 0;
    else totalExpense += Number(e.amount) || 0;
  });

  const rows: ExcelWorksheet["rows"] = [
    {
      height: 28,
      cells: [
        {
          value: `LAPORAN ARUS KAS & KEUANGAN (${filterLabel})`,
          styleId: "Title",
          mergeAcross: 9,
        },
      ],
    },
    {
      height: 19,
      cells: [
        {
          value: `Diekspor pada: ${exportedAt} • Total Catatan: ${entries.length}`,
          styleId: "Subtitle",
          mergeAcross: 9,
        },
      ],
    },
    { height: 8, cells: [{ value: "" }] },
    {
      height: 26,
      cells: [
        { value: "No", styleId: "Header" },
        { value: "Tanggal", styleId: "Header" },
        { value: "Cabang", styleId: "Header" },
        { value: "Tipe", styleId: "Header" },
        { value: "Deskripsi", styleId: "Header" },
        { value: "Keterangan", styleId: "Header" },
        { value: "Pemasukan (Rp)", styleId: "Header" },
        { value: "Pengeluaran (Rp)", styleId: "Header" },
        { value: "Saldo Akumulasi (Rp)", styleId: "Header" },
        { value: "Bukti Transaksi / Pengeluaran (Link 7 Hari)", styleId: "Header" },
      ],
    },
  ];

  const proofAttachmentRows: Array<{
    rowNo: number;
    dateStr: string;
    branchName: string;
    typeLabel: string;
    title: string;
    proofIndex: number;
    totalProofs: number;
    fileName: string;
    signedUrl: string;
  }> = [];

  entries.forEach((item, idx) => {
    const isAlt = idx % 2 === 1;
    const cellStyle = isAlt ? "CellAlt" : "Cell";
    const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";
    const currStyle = isAlt ? "CurrencyAlt" : "Currency";
    const linkStyle = isAlt ? "LinkAlt" : "Link";

    const bucket: ProofBucket =
      item.proofBucket ||
      (item.type === "income" ? "rental-proofs" : "expense-proofs");
    const urlMap = bucket === "rental-proofs" ? rentalUrlMap : expenseUrlMap;
    const proofs = normalizeProofAttachments(item.proofs, bucket);
    const resolvedUrls = proofs
      .map((p) => ({ proof: p, url: urlMap[p.path] || "" }))
      .filter((x) => Boolean(x.url));

    resolvedUrls.forEach((x, pIdx) => {
      proofAttachmentRows.push({
        rowNo: idx + 1,
        dateStr: item.dateStr,
        branchName: item.branchName,
        typeLabel: item.type === "income" ? "Pemasukan (Sewa)" : "Pengeluaran",
        title: item.title,
        proofIndex: pIdx + 1,
        totalProofs: resolvedUrls.length,
        fileName: x.proof.name,
        signedUrl: x.url,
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

    rows.push({
      height: 22,
      cells: [
        { value: idx + 1, type: "Number", styleId: centerStyle },
        { value: item.dateStr, styleId: centerStyle },
        { value: item.branchName, styleId: cellStyle },
        {
          value: item.type === "income" ? "Pemasukan (Sewa)" : "Pengeluaran",
          styleId: centerStyle,
        },
        { value: item.title, styleId: cellStyle },
        { value: item.subtitle, styleId: cellStyle },
        {
          value: item.type === "income" ? Number(item.amount) || 0 : 0,
          type: "Number",
          styleId: currStyle,
        },
        {
          value: item.type === "expense" ? Number(item.amount) || 0 : 0,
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

  rows.push({
    height: 25,
    cells: [
      { value: "TOTAL ARUS KAS", styleId: "TotalLabel", mergeAcross: 5 },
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

  const sheetsToBuild: ExcelWorksheet[] = [
    {
      name: "Buku Kas & Arus Kas",
      columnWidths: [36, 95, 115, 120, 185, 195, 120, 120, 130, 205],
      rows,
    },
  ];

  if (proofAttachmentRows.length > 0) {
    const proofHeaders = [
      "No",
      "No. Baris",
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
            { value: `#${row.rowNo}`, styleId: centerStyle },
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
      columnWidths: [36, 75, 95, 115, 120, 185, 75, 160, 135, 290],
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
