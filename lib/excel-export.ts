import {
  Branch,
  CustomerSurveyRecord,
  RentalTransaction,
} from "@/lib/admin-types";

interface ExcelCell {
  value: string | number;
  type?: "String" | "Number";
  styleId?: string;
  mergeAcross?: number;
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

function buildExcelWorkbookXml(sheets: ExcelWorksheet[]): string {
  const worksheetXml = sheets
    .map((sheet) => {
      const colsXml = sheet.columnWidths
        .map((w) => `      <Column ss:AutoFitWidth="0" ss:Width="${w}"/>`)
        .join("\n");

      const rowsXml = sheet.rows
        .map((row) => {
          const heightAttr = row.height ? ` ss:Height="${row.height}"` : "";
          const cellsXml = row.cells
            .map((cell) => {
              const styleAttr = cell.styleId
                ? ` ss:StyleID="${cell.styleId}"`
                : "";
              const mergeAttr =
                cell.mergeAcross && cell.mergeAcross > 0
                  ? ` ss:MergeAcross="${cell.mergeAcross}"`
                  : "";
              const dataType =
                cell.type ||
                (typeof cell.value === "number" && Number.isFinite(cell.value)
                  ? "Number"
                  : "String");
              const safeVal =
                dataType === "Number"
                  ? Number(cell.value) || 0
                  : escapeXml(cell.value);
              return `        <Cell${styleAttr}${mergeAttr}><Data ss:Type="${dataType}">${safeVal}</Data></Cell>`;
            })
            .join("\n");
          return `      <Row${heightAttr}>\n${cellsXml}\n      </Row>`;
        })
        .join("\n");

      return `  <Worksheet ss:Name="${escapeXml(sanitizeSheetName(sheet.name))}">
    <Table>
${colsXml}
${rowsXml}
    </Table>
  </Worksheet>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:html="http://www.w3.org/TR/REC-html40">
  <Styles>
    <Style ss:ID="Default" ss:Name="Normal">
      <Alignment ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#1D1D1F"/>
    </Style>
    <Style ss:ID="Title">
      <Alignment ss:Horizontal="Left" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="14" ss:Bold="1" ss:Color="#0071E3"/>
    </Style>
    <Style ss:ID="Subtitle">
      <Alignment ss:Horizontal="Left" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="10" ss:Italic="1" ss:Color="#6E6E73"/>
    </Style>
    <Style ss:ID="Header">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#005BB5"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#298CEB"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#298CEB"/>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#005BB5"/>
      </Borders>
      <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#0071E3" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="Cell">
      <Alignment ss:Vertical="Center" ss:WrapText="1"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
      </Borders>
    </Style>
    <Style ss:ID="CellAlt">
      <Alignment ss:Vertical="Center" ss:WrapText="1"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
      </Borders>
      <Interior ss:Color="#F5F8FF" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="CellCenter">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
      </Borders>
    </Style>
    <Style ss:ID="CellCenterAlt">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
      </Borders>
      <Interior ss:Color="#F5F8FF" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="Currency">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
      </Borders>
      <NumberFormat ss:Format="#,##0"/>
    </Style>
    <Style ss:ID="CurrencyAlt">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E5EA"/>
      </Borders>
      <Interior ss:Color="#F5F8FF" ss:Pattern="Solid"/>
      <NumberFormat ss:Format="#,##0"/>
    </Style>
    <Style ss:ID="TotalLabel">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#0071E3"/>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#0071E3"/>
      </Borders>
      <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#1D1D1F"/>
      <Interior ss:Color="#E8F2FF" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="TotalCurrency">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#0071E3"/>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#0071E3"/>
      </Borders>
      <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#0071E3"/>
      <Interior ss:Color="#E8F2FF" ss:Pattern="Solid"/>
      <NumberFormat ss:Format="#,##0"/>
    </Style>
    <Style ss:ID="TotalNumber">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#0071E3"/>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#0071E3"/>
      </Borders>
      <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#0071E3"/>
      <Interior ss:Color="#E8F2FF" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="SectionHeader">
      <Alignment ss:Horizontal="Left" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#0071E3"/>
      <Interior ss:Color="#E8F2FF" ss:Pattern="Solid"/>
    </Style>
  </Styles>
${worksheetXml}
</Workbook>`;
}

function downloadExcelFile(xml: string, filename: string) {
  const blob = new Blob(["\uFEFF" + xml], {
    type: "application/vnd.ms-excel;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".xls") ? filename : `${filename}.xls`;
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

export function exportTransactionsToExcel(options: {
  rentals: RentalTransaction[];
  branches: Branch[];
  filterLabel?: string;
}) {
  const { rentals, branches, filterLabel = "Semua Cabang" } = options;
  const exportedAt = formatDateTimeId(new Date().toISOString());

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
    "Status Pembayaran",
    "Status Sewa",
    "Lokasi Penggunaan",
    "Jaminan",
    "Catatan",
  ];

  const txRows: ExcelWorksheet["rows"] = [
    {
      height: 24,
      cells: [
        {
          value: "LAPORAN DATA TRANSAKSI PENYEWAAN — SEWA IPHONE",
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

  let totalRevenue = 0;
  let totalDp = 0;
  let totalRemaining = 0;

  rentals.forEach((r, idx) => {
    const isAlt = idx % 2 === 1;
    const cellStyle = isAlt ? "CellAlt" : "Cell";
    const centerStyle = isAlt ? "CellCenterAlt" : "CellCenter";
    const currStyle = isAlt ? "CurrencyAlt" : "Currency";

    const branchObj = branches.find((b) => b.id === r.branch_id);
    const branchName =
      r.branches?.nama_cabang || branchObj?.nama_cabang || "-";
    const totalVal = Number(r.total_bayar) || 0;
    const dpVal = Number(r.dp) || 0;
    const sisaVal =
      r.status_pembayaran === "lunas"
        ? 0
        : r.sisa_bayar !== undefined
        ? Number(r.sisa_bayar) || 0
        : Math.max(0, totalVal - dpVal);

    if (r.status_sewa !== "dibatalkan") {
      totalRevenue += totalVal;
      totalDp += dpVal;
      totalRemaining += sisaVal;
    }

    const ambilStr = `${r.tanggal_pengambilan || "-"} ${
      r.jam_pengambilan ? r.jam_pengambilan.slice(0, 5) : ""
    }`.trim();
    const kembaliStr = `${r.tanggal_pengembalian || "-"} ${
      r.jam_pengembalian ? r.jam_pengembalian.slice(0, 5) : ""
    }`.trim();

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
        { value: r.catatan || "-", styleId: cellStyle },
      ],
    });
  });

  // Total summary row (excluding cancelled)
  txRows.push({
    height: 24,
    cells: [
      {
        value: "TOTAL TRANSAKSI AKTIF (TIDAK TERMASUK DIBATALKAN)",
        styleId: "TotalLabel",
        mergeAcross: 10,
      },
      { value: totalRevenue, type: "Number", styleId: "TotalCurrency" },
      { value: totalDp, type: "Number", styleId: "TotalCurrency" },
      { value: totalRemaining, type: "Number", styleId: "TotalCurrency" },
      { value: "", styleId: "TotalLabel", mergeAcross: 4 },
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
    const income = bRentals
      .filter((r) => r.status_sewa !== "dibatalkan")
      .reduce((sum, r) => sum + (Number(r.total_bayar) || 0), 0);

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

  const xml = buildExcelWorkbookXml([
    {
      name: "Data Transaksi",
      columnWidths: [
        36, 118, 130, 145, 115, 135, 72, 105, 105, 115, 115, 110, 95, 105, 110,
        105, 135, 120, 180,
      ],
      rows: txRows,
    },
    {
      name: "Ringkasan Cabang",
      columnWidths: [155, 120, 95, 95, 90, 85, 90, 135],
      rows: summaryRows,
    },
  ]);

  const safeSlug = filterLabel
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  downloadExcelFile(
    xml,
    `Laporan-Transaksi-Sewa-iPhone-${safeSlug || "Semua"}-${getTodayFilenameStamp()}.xls`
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
          value: "LAPORAN DATA SURVEI PENGUNJUNG — SEWA IPHONE",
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

  const xml = buildExcelWorkbookXml([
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
  downloadExcelFile(
    xml,
    `Laporan-Survei-Sewa-iPhone-${safePeriod || "Semua"}-${getTodayFilenameStamp()}.xls`
  );
}
