// ======================================================
// iRent Live Chat — Auto Reply (FAQ Bot) & WhatsApp CTA helpers
// ------------------------------------------------------
// Jawaban otomatis diturunkan secara deterministik dari isi pesan
// pengunjung, sehingga tampil identik di sisi pengunjung maupun admin
// tanpa perlu menyimpan baris pesan tambahan di database.
// ======================================================

export type AutoReplyIntent =
  | "beda_cabang"
  | "jaminan"
  | "skema"
  | "telat"
  | "dp"
  | "ketersediaan"
  | "lokasi"
  | "greeting"
  | "thanks";

export interface AutoReplyBlock {
  intent: AutoReplyIntent;
  title: string;
  body: string;
}

export interface AutoReplyLink {
  label: string;
  href: string;
}

export interface AutoReplyResult {
  intents: AutoReplyIntent[];
  blocks: AutoReplyBlock[];
  showWaCta: boolean;
  links: AutoReplyLink[];
  showAdminFollowUp: boolean;
}

const CATALOG_PREFIX = "[KATALOG_PRODUK]";
const WA_CTA_PREFIX = "[WA_CTA]";

function normalize(raw: string): string {
  return ` ${raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()} `;
}

const INTENT_PATTERNS: Array<{ intent: AutoReplyIntent; patterns: RegExp[] }> = [
  {
    intent: "beda_cabang",
    patterns: [
      /cabang (yang )?(lain|beda|berbeda|lainnya)/,
      /(beda|lain|antar) cabang/,
      /\b(ambil|sewa|pinjam)\w*\b.*\b(balik|kembali|pulang)\w*\b.*\bcabang\b/,
      /\b(ambil|sewa|pinjam)\w*\b.*\b(balik|kembali|pulang)\w*\b.*\b(beda|lain|berbeda)\b/,
      /\b(balik|kembali)\w*\b.*\b(tempat|kota|lokasi|cabang) (yang )?(lain|beda|berbeda)\b/,
    ],
  },
  {
    intent: "jaminan",
    patterns: [
      /\b(jaminan|jaminannya|jaminanya|agunan|dijaminkan|menjaminkan)\b/,
      /\b(ktp|ktm|identitas|deposit)\b/,
      /\b(syarat|syaratnya|persyaratan|ketentuan)\b/,
    ],
  },
  {
    intent: "telat",
    patterns: [
      /\b(telat|terlambat|keterlambatan|lambat|denda|dendanya|overtime|molor)\b/,
      /lewat (dari )?(waktu|jam|batas|jadwal)/,
    ],
  },
  {
    intent: "skema",
    patterns: [
      /\b(skema|skemanya|prosedur|prosedurnya|alur|alurnya|mekanisme|mekanismenya|tahapan|langkah|langkahnya)\b/,
      /\b(cara|caranya|gimana|gmn|bagaimana|bgmn|gmana)\b.*\b(sewa|nyewa|menyewa|rental|booking|pesan|order|pinjam)\w*\b/,
      /\b(sewa|nyewa|menyewa|rental|booking|order|pinjam)\w*\b.*\b(cara|caranya|gimana|gmn|bagaimana|bgmn|gmana)\b/,
      /\b(sistem|sistemnya|proses|prosesnya)\b.*\b(sewa|nyewa|rental|booking|nya)\w*\b/,
      /\b(mau|ingin|pengen|pingin|kepengen)\b.*\b(sewa|nyewa|menyewa|rental|booking)\w*\b/,
      /\bcara (booking|pesan|order|sewa)\w*\b/,
    ],
  },
  {
    intent: "dp",
    patterns: [
      /\b(dp|uang muka|down payment|pembayaran|pembayarannya|transfer|lunas|pelunasan)\b/,
      /\b(bayar|bayarnya|membayar)\b/,
    ],
  },
  {
    intent: "ketersediaan",
    patterns: [
      /\b(tersedia|ready|redy|stok|stock|available|kosong)\b/,
      /\b(harga|harganya|tarif|tarifnya|pricelist|price list)\b/,
      /\bbiaya sewa\b/,
      /\b(unit|tipe|seri) (apa|apa aja|apa saja)\b/,
      /\b(katalog|katalognya)\b/,
    ],
  },
  {
    intent: "lokasi",
    patterns: [
      /\b(alamat|alamatnya|lokasi|lokasinya|letak|maps|gmaps)\b/,
      /\b(dimana|di mana)\b/,
      /\bcabang (mana|apa|apa aja|apa saja|ada di)\b/,
      /\bada cabang\b/,
    ],
  },
];

const GREETING_REGEX =
  /^\s*((halo|hallo|helo|hai|hay|hi|hello|hey|p|permisi|assalamualaikum|assalamu alaikum|asalamualaikum|salam|selamat (pagi|siang|sore|malam)|pagi|siang|sore|malam|min|mimin|admin|kak|ka|bang|gan|sis|bro)\s*)+$/;

const THANKS_REGEX =
  /^\s*((oke|ok|okay|okey|siap|baik)\s*)?(terima kasih|terimakasih|makasih|makasi|trimakasih|thanks|thank you|thx|tq|ty)(\s+(ya|yaa|kak|ka|min|admin|banyak|bang|sis))*\s*$/;

const REPLY_BLOCKS: Record<AutoReplyIntent, Omit<AutoReplyBlock, "intent">> = {
  beda_cabang: {
    title: "Pengambilan & Pengembalian Beda Cabang",
    body:
      "Mohon maaf, unit tidak bisa diambil di satu cabang lalu dikembalikan di cabang lain. Pengambilan dan pengembalian wajib dilakukan di cabang yang sama.\n\nContoh: jika unit diambil di cabang A, maka pengembaliannya juga di cabang A.",
  },
  jaminan: {
    title: "Jaminan Sewa",
    body:
      "Jaminan sewa cukup menggunakan KTP asli yang masih berlaku. KTP diserahkan saat pengambilan unit di cabang, dan akan dikembalikan utuh saat unit dikembalikan.",
  },
  skema: {
    title: "Skema / Alur Sewa di Sewa iPhone",
    body:
      "1. /, ketersediaan unit ditampilkan per cabang.\n2. Jika sudah fix, hubungi Admin melalui tombol WhatsApp.\n3. Bayar DP untuk mengunci jadwal sewa.\n4. Ambil unit di cabang yang dipilih dan serahkan jaminan (KTP asli).\n5. Saat masa sewa selesai, kembalikan unit ke cabang yang sama, lalu jaminan dikembalikan.\n\nSelesai! 🎉\n\nCatatan: pengambilan & pengembalian wajib di cabang yang sama, dan keterlambatan pengembalian dikenakan biaya tambahan.",
  },
  telat: {
    title: "Keterlambatan Pengembalian",
    body:
      "Jika pengembalian unit melewati jadwal yang telah disepakati, akan dikenakan biaya tambahan sesuai lamanya keterlambatan. Jika butuh tambahan waktu, sebaiknya kabari Admin lebih awal ya.",
  },
  dp: {
    title: "Pembayaran & DP",
    body:
      "Setelah pesanan fix melalui WhatsApp Admin, kamu cukup membayar DP terlebih dahulu untuk mengunci jadwal sewa. Nominal DP dan metode pembayarannya akan diinformasikan langsung oleh Admin.",
  },
  ketersediaan: {
    title: "Ketersediaan & Harga Unit",
    body:
      "Unit yang tersedia beserta harga sewanya bisa kamu lihat langsung di halaman Katalog, lengkap untuk masing-masing cabang. Buka detail unit untuk melihat kalender ketersediaan tanggalnya.",
  },
  lokasi: {
    title: "Lokasi Cabang",
    body:
      "Daftar cabang Sewa iPhone beserta alamat lengkapnya bisa kamu lihat di bagian Cabang pada halaman utama. Lokasi cabang juga tercantum di setiap halaman detail unit.",
  },
  greeting: {
    title: "Halo! 👋",
    body:
      "Saya Asisten Otomatis Sewa iPhone. Kamu bisa langsung bertanya hal umum seperti jaminan, skema sewa, pengembalian beda cabang, atau biaya keterlambatan. Untuk pertanyaan lainnya, Admin akan segera membalas di sini.",
  },
  thanks: {
    title: "Sama-sama! 😊",
    body: "Jika masih ada pertanyaan, tulis saja di sini ya.",
  },
};

/**
 * Menghasilkan jawaban otomatis untuk pertanyaan umum pengunjung.
 * Mengembalikan `null` bila pertanyaan tidak dikenali (akan dijawab Admin).
 */
export function getAutoReply(rawMessage: string): AutoReplyResult | null {
  if (!rawMessage) return null;
  const trimmed = rawMessage.trim();
  if (
    !trimmed ||
    trimmed.startsWith(CATALOG_PREFIX) ||
    trimmed.startsWith(WA_CTA_PREFIX)
  ) {
    return null;
  }

  const text = normalize(trimmed);

  if (THANKS_REGEX.test(text.trim())) {
    return {
      intents: ["thanks"],
      blocks: [{ intent: "thanks", ...REPLY_BLOCKS.thanks }],
      showWaCta: false,
      links: [],
      showAdminFollowUp: false,
    };
  }

  const matched: AutoReplyIntent[] = [];
  INTENT_PATTERNS.forEach(({ intent, patterns }) => {
    if (patterns.some((re) => re.test(text))) {
      matched.push(intent);
    }
  });

  // Deteksi "ambil di X ... balikin di Y" dengan lokasi berbeda
  if (!matched.includes("beda_cabang")) {
    const crossBranch = text.match(
      /\b(ambil|sewa|pinjam)\w* (di|dari) (cabang )?([a-z]+)\b.*\b(balik|kembali|pulang)\w* (di|ke) (cabang )?([a-z]+)\b/
    );
    if (
      crossBranch &&
      crossBranch[4] !== crossBranch[8] &&
      !["sana", "situ", "sini", "yang", "tempat", "cabang"].includes(crossBranch[8])
    ) {
      matched.unshift("beda_cabang");
    }
  }

  // "skema" sudah memuat info beda cabang & keterlambatan secara ringkas,
  // namun bila ditanya spesifik tetap tampilkan blok khususnya.
  if (matched.length === 0) {
    if (GREETING_REGEX.test(text.trim())) {
      return {
        intents: ["greeting"],
        blocks: [{ intent: "greeting", ...REPLY_BLOCKS.greeting }],
        showWaCta: false,
        links: [],
        showAdminFollowUp: false,
      };
    }
    return null;
  }

  // "dp" terlalu umum bila muncul bersama skema — skema sudah mencakup DP.
  let intents = matched;
  if (intents.includes("skema")) {
    intents = intents.filter((i) => i !== "dp");
  }
  intents = intents.slice(0, 3);

  const links: AutoReplyLink[] = [];
  if (intents.includes("skema") || intents.includes("ketersediaan")) {
    links.push({ label: "Lihat Katalog Unit", href: "/katalog" });
  }
  if (intents.includes("lokasi")) {
    links.push({ label: "Lihat Daftar Cabang", href: "/#cabang" });
  }

  return {
    intents,
    blocks: intents.map((intent) => ({ intent, ...REPLY_BLOCKS[intent] })),
    showWaCta: intents.includes("skema") || intents.includes("dp"),
    links,
    showAdminFollowUp: true,
  };
}

export const AUTO_REPLY_SUGGESTIONS: string[] = [
  "Jaminannya apa?",
  "Bagaimana skema sewanya?",
  "Bisa ambil & kembalikan di cabang berbeda?",
  "Kalau telat mengembalikan bagaimana?",
  "Unit apa saja yang tersedia?",
];

// ======================================================
// WhatsApp CTA message (dikirim Admin ke pengunjung)
// ======================================================
export interface WaCtaPayload {
  phone: string;
  text?: string;
  label?: string;
}

const WA_CTA_REGEX = /^\[WA_CTA\]([\s\S]*?)\[\/WA_CTA\]\n?([\s\S]*)$/;

export const DEFAULT_WA_CTA_NOTE =
  "Silakan lanjutkan pemesanan langsung dengan Admin melalui WhatsApp dengan menekan tombol di bawah ini.";

export function buildWaCtaMessage(payload: WaCtaPayload, note?: string): string {
  const cleanNote = (note || "").trim() || DEFAULT_WA_CTA_NOTE;
  return `${WA_CTA_PREFIX}${JSON.stringify(payload)}[/WA_CTA]\n${cleanNote}`;
}

export function parseWaCtaMessage(raw: string): {
  cta: WaCtaPayload | null;
  text: string;
} {
  const match = (raw || "").match(WA_CTA_REGEX);
  if (!match) return { cta: null, text: raw };
  try {
    const parsed = JSON.parse(match[1]) as WaCtaPayload;
    if (!parsed || typeof parsed.phone !== "string") {
      return { cta: null, text: raw };
    }
    return { cta: parsed, text: (match[2] || "").trim() };
  } catch {
    return { cta: null, text: raw };
  }
}

export function buildWaLink(phoneDigits: string, text?: string): string {
  const digits = (phoneDigits || "").replace(/\D/g, "");
  const normalized = digits.startsWith("0")
    ? `62${digits.slice(1)}`
    : digits.startsWith("62")
    ? digits
    : digits
    ? `62${digits}`
    : "6282162734684";
  return text
    ? `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`
    : `https://wa.me/${normalized}`;
}

export function formatPhoneDisplay(phoneDigits: string): string {
  const digits = (phoneDigits || "").replace(/\D/g, "");
  if (!digits) return "";
  const local = digits.startsWith("62") ? digits.slice(2) : digits.replace(/^0/, "");
  const parts = [local.slice(0, 3), local.slice(3, 7), local.slice(7)].filter(Boolean);
  return `+62 ${parts.join("-")}`;
}
