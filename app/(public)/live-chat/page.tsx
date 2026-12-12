"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { IphoneVisual } from "@/components/public/IphoneVisual";
import { BackButton } from "@/components/public/BackButton";
import {
  ConfirmActionModal,
  NotificationPopup,
} from "@/components/ui/ConfirmModal";
import {
  LockIcon,
  MapPinIcon,
  SmartphoneIcon,
  WhatsAppIcon,
} from "@/components/ui/Icons";
import { getColorHex } from "@/lib/public-data";
import { useContactPhone } from "@/lib/use-contact-phone";
import { useLockedChatViewport } from "@/lib/use-mobile-chat-viewport";
import {
  AUTO_REPLY_SUGGESTIONS,
  getAutoReply,
  parseWaCtaMessage,
} from "@/lib/chat-autoreply";
import {
  AutoReplyBubble,
  BotTypingBubble,
  WaCtaCard,
} from "@/components/chat/ChatRichBlocks";
import {
  formatChatDateDivider,
  formatChatDateKey,
  formatChatDateTime,
  playChatNotificationSound,
} from "@/lib/chat-sound";

interface ChatConversation {
  id: string;
  visitor_auth_id: string;
  status: "open" | "closed";
  created_at: string;
  updated_at?: string;
  last_message_at?: string | null;
}

interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_type: "visitor" | "admin";
  admin_id: string | null;
  message: string;
  is_read: boolean;
  created_at: string;
}

interface SurveyData {
  id?: string;
  conversation_id: string;
  rentang_usia: string;
  jenis_kelamin: string;
  pekerjaan: string;
  domisili: string;
  pengalaman_sewa: string;
  tujuan_penyewaan: string;
  tujuan_lainnya: string | null;
}

interface ProductCatalogPayload {
  unitId?: string;
  unit: string;
  tipe?: string;
  storage?: string;
  warna?: string;
  baterai?: string;
  durasi?: string;
  harga?: string;
  cabang?: string;
  jadwal?: string;
  image?: string;
}

const USIA_OPTIONS = [
  "< 18 Tahun",
  "18 - 24 Tahun",
  "25 - 34 Tahun",
  "35 - 44 Tahun",
  "45+ Tahun",
];

const GENDER_OPTIONS = ["Laki-laki", "Perempuan"];

const PEKERJAAN_OPTIONS = [
  "Mahasiswa / Pelajar",
  "Kreator Konten / Fotografer",
  "Karyawan Swasta",
  "ASN / BUMN",
  "Wiraswasta / Bisnis",
  "Lainnya",
];

const DOMISILI_OPTIONS = [
  "Banda Aceh",
  "Aceh Besar",
  "Bireuen",
  "Lhokseumawe",
  "Meulaboh / Aceh Barat",
  "Luar Aceh (Wisatawan / Dinas)",
];

const PENGALAMAN_OPTIONS = [
  "Baru Pertama Kali",
  "Pernah Sewa di Sewa iPhone (1–3x)",
  "Pelanggan Setia Sewa iPhone (>3x)",
  "Pernah Sewa di Tempat Lain",
];

const TUJUAN_OPTIONS = [
  "Konten Kreator & Sosial Media",
  "Wisata & Liburan (Sabang / Aceh)",
  "Acara Wisuda / Pernikahan",
  "Produksi Event & Korporasi",
  "Uji Coba Sebelum Membeli",
  "Lainnya",
];

const CATALOG_TAG_REGEX =
  /^\[KATALOG_PRODUK\]([\s\S]*?)\[\/KATALOG_PRODUK\]\n?([\s\S]*)$/;

function parseCatalogMessage(raw: string): {
  catalog: ProductCatalogPayload | null;
  text: string;
} {
  const match = raw.match(CATALOG_TAG_REGEX);
  if (!match) {
    return { catalog: null, text: raw };
  }
  try {
    const parsed = JSON.parse(match[1]) as ProductCatalogPayload;
    return {
      catalog: parsed,
      text: (match[2] || "").trim(),
    };
  } catch {
    return { catalog: null, text: raw };
  }
}

function LiveChatContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { waLink } = useContactPhone();
  const unitIdParam = searchParams.get("unitId");
  const unitParam = searchParams.get("unit");
  const tipeParam = searchParams.get("tipe");
  const storageParam = searchParams.get("storage");
  const warnaParam = searchParams.get("warna");
  const bateraiParam = searchParams.get("baterai");
  const durasiParam = searchParams.get("durasi");
  const hargaParam = searchParams.get("harga");
  const cabangParam = searchParams.get("cabang");
  const jadwalParam = searchParams.get("jadwal");
  const imageParam = searchParams.get("image");

  // Session & Conversation States
  const [initializing, setInitializing] = useState(true);
  const [conversation, setConversation] = useState<ChatConversation | null>(
    null
  );
  const [isBlocked, setIsBlocked] = useState(false);
  const [nonAnonConflict, setNonAnonConflict] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Survey States
  const [surveyCompleted, setSurveyCompleted] = useState(false);
  const [submittingSurvey, setSubmittingSurvey] = useState(false);
  const [confirmSwitchAnonOpen, setConfirmSwitchAnonOpen] = useState(false);
  const [switchingAnon, setSwitchingAnon] = useState(false);

  const [rentangUsia, setRentangUsia] = useState("");
  const [jenisKelamin, setJenisKelamin] = useState("");
  const [pekerjaan, setPekerjaan] = useState("");
  const [domisili, setDomisili] = useState(
    cabangParam?.toLowerCase().includes("bireuen")
      ? "Bireuen"
      : cabangParam?.toLowerCase().includes("lhokseumawe")
      ? "Lhokseumawe"
      : cabangParam?.toLowerCase().includes("meulaboh")
      ? "Meulaboh / Aceh Barat"
      : ""
  );
  const [pengalamanSewa, setPengalamanSewa] = useState("");
  const [tujuanPenyewaan, setTujuanPenyewaan] = useState("");
  const [tujuanLainnya, setTujuanLainnya] = useState(
    unitParam
      ? `Tertarik menyewa ${unitParam}${durasiParam ? ` (${durasiParam})` : ""}`
      : ""
  );

  // Chat Messages States
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoaded, setMessagesLoaded] = useState(false);
  const [inputMessage, setInputMessage] = useState("");
  const [sendingMessage, setSendingMessage] = useState(false);
  const [adminIsTyping, setAdminIsTyping] = useState(false);
  const [incomingNotif, setIncomingNotif] = useState<string | null>(null);
  const [botPendingIds, setBotPendingIds] = useState<Set<string>>(new Set());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const autoSentSignatureRef = useRef<string | null>(null);
  const seenAdminMsgIdsRef = useRef<Set<string>>(new Set());
  const initialMessagesSyncedRef = useRef<boolean>(false);
  const typingChannelRef = useRef<ReturnType<
    ReturnType<typeof createClient>["channel"]
  > | null>(null);
  const visitorTypingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const adminTypingClearRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  const fetchMessages = useCallback(async (convId: string) => {
    try {
      const res = await fetch(
        `/api/chat-messages?conversation_id=${encodeURIComponent(convId)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        const sorted: ChatMessage[] = [...json.data].sort(
          (a, b) =>
            new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        );

        // Detect new incoming admin messages for sound & toast notification
        const adminMsgs = sorted.filter((m) => m.sender_type === "admin");
        if (!initialMessagesSyncedRef.current) {
          adminMsgs.forEach((m) => seenAdminMsgIdsRef.current.add(m.id));
          initialMessagesSyncedRef.current = true;
        } else {
          const newlyArrived = adminMsgs.filter(
            (m) => !seenAdminMsgIdsRef.current.has(m.id)
          );
          if (newlyArrived.length > 0) {
            newlyArrived.forEach((m) => seenAdminMsgIdsRef.current.add(m.id));
            playChatNotificationSound();
            setAdminIsTyping(false);
            setIncomingNotif("Pesan baru masuk dari Admin Sewa iPhone");
            setTimeout(() => {
              setIncomingNotif((prev) =>
                prev === "Pesan baru masuk dari Admin Sewa iPhone" ? null : prev
              );
            }, 3500);
          }
        }

        setMessages(sorted);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setMessagesLoaded(true);
    }
  }, []);

  const runInitAnonymousChat = async () => {
    setInitializing(true);
    setErrorMsg(null);
    setNonAnonConflict(false);

    try {
      // 1. Create or verify anonymous Supabase session
      const anonRes = await fetch("/api/auth/anonymous", {
        method: "POST",
      });
      const anonJson = await anonRes.json();

      if (anonRes.status === 409) {
        setNonAnonConflict(true);
        setInitializing(false);
        return;
      }

      if (!anonRes.ok || !anonJson.success) {
        setErrorMsg(
          anonJson.message || "Gagal menginisialisasi sesi pengunjung anonim."
        );
        setInitializing(false);
        return;
      }

      // 2. Create or fetch open conversation for this anonymous visitor
      const convRes = await fetch("/api/chat-conversations", {
        method: "POST",
      });
      const convJson = await convRes.json();

      if (convRes.status === 403 && convJson.is_blocked) {
        setIsBlocked(true);
        setInitializing(false);
        return;
      }

      if (!convRes.ok || !convJson.success || !convJson.data) {
        setErrorMsg(convJson.message || "Gagal memuat ruang percakapan.");
        setInitializing(false);
        return;
      }

      const activeConv: ChatConversation = convJson.data;
      setConversation(activeConv);

      // 3. Check if survey already exists for this conversation_id
      const supabase = createClient();
      const { data: existingSurvey } = await supabase
        .from("customer_surveys")
        .select("*")
        .eq("conversation_id", activeConv.id)
        .maybeSingle();

      const localCached =
        typeof window !== "undefined"
          ? localStorage.getItem(`irent_survey_${activeConv.id}`)
          : null;

      if (existingSurvey || localCached) {
        setSurveyCompleted(true);
        await fetchMessages(activeConv.id);
      }
    } catch {
      setErrorMsg(
        "Tidak dapat terhubung ke layanan Live Chat. Pastikan koneksi internet dan konfigurasi Supabase aktif."
      );
    } finally {
      setInitializing(false);
    }
  };

  const initChatRef = useRef(runInitAnonymousChat);
  useEffect(() => {
    initChatRef.current = runInitAnonymousChat;
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      void initChatRef.current();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const activeConversationId = conversation?.id ?? null;

  // Send message helper
  const sendMessageToServer = async (
    textToSend: string,
    isAutoCatalog = false
  ) => {
    const trimmed = textToSend.trim();
    if (!trimmed || !activeConversationId) return;

    if (!isAutoCatalog) {
      setSendingMessage(true);
      setErrorMsg(null);
      setInputMessage("");
    }

    try {
      const res = await fetch("/api/chat-messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: activeConversationId,
          message: trimmed,
        }),
      });

      const json = await res.json();

      if (res.ok && json.success && json.data) {
        // Tampilkan animasi "asisten mengetik" sejenak sebelum jawaban otomatis muncul
        if (!isAutoCatalog && getAutoReply(trimmed)) {
          const newId: string = json.data.id;
          setBotPendingIds((prev) => {
            const next = new Set(prev);
            next.add(newId);
            return next;
          });
          setTimeout(() => {
            setBotPendingIds((prev) => {
              const next = new Set(prev);
              next.delete(newId);
              return next;
            });
          }, 1200);
        }
        setMessages((prev) => {
          const exists = prev.some((m) => m.id === json.data.id);
          return exists ? prev : [...prev, json.data];
        });
      } else if (!isAutoCatalog) {
        setErrorMsg(json.message || "Gagal mengirim pesan.");
        setInputMessage(trimmed);
      }
    } catch {
      if (!isAutoCatalog) {
        setErrorMsg("Gagal mengirim pesan. Periksa koneksi Anda.");
        setInputMessage(trimmed);
      }
    } finally {
      if (!isAutoCatalog) {
        setSendingMessage(false);
      }
    }
  };

  const sendMessageRef = useRef(sendMessageToServer);
  useEffect(() => {
    sendMessageRef.current = sendMessageToServer;
  });

  // Automatic Shopee-style Product Catalog Message when entering from a Product Page
  useEffect(() => {
    if (
      !surveyCompleted ||
      !conversation?.id ||
      conversation.status === "closed" ||
      !messagesLoaded ||
      !unitParam
    ) {
      return;
    }

    // Unique signature for the current product + variant selection
    const currentSignature = `${unitIdParam || unitParam}__${
      warnaParam || ""
    }__${durasiParam || ""}__${hargaParam || ""}`;

    if (autoSentSignatureRef.current === currentSignature) {
      return;
    }

    const storageKey = `irent_last_sent_product_${conversation.id}`;
    const lastSentInStorage =
      typeof window !== "undefined" ? localStorage.getItem(storageKey) : null;

    // Also inspect existing messages to check if the latest product catalog sent in this chat is already this exact product
    const catalogMessages = messages
      .map((m) => parseCatalogMessage(m.message).catalog)
      .filter((c): c is ProductCatalogPayload => c !== null);
    const latestCatalog =
      catalogMessages.length > 0
        ? catalogMessages[catalogMessages.length - 1]
        : null;
    const latestCatalogSignature = latestCatalog
      ? `${latestCatalog.unitId || latestCatalog.unit}__${
          latestCatalog.warna || ""
        }__${latestCatalog.durasi || ""}__${latestCatalog.harga || ""}`
      : null;

    if (
      lastSentInStorage === currentSignature ||
      latestCatalogSignature === currentSignature
    ) {
      autoSentSignatureRef.current = currentSignature;
      return;
    }

    // Mark as sent immediately so it only sends ONCE for this product
    autoSentSignatureRef.current = currentSignature;
    if (typeof window !== "undefined") {
      localStorage.setItem(storageKey, currentSignature);
    }

    const catalogPayload: ProductCatalogPayload = {
      unitId: unitIdParam || undefined,
      unit: unitParam,
      tipe: tipeParam || unitParam,
      storage: storageParam || undefined,
      warna: warnaParam || undefined,
      baterai: bateraiParam || undefined,
      durasi: durasiParam || "Harian",
      harga: hargaParam || undefined,
      cabang: cabangParam || undefined,
      jadwal: jadwalParam || undefined,
      image: imageParam || undefined,
    };

    const autoMessage = `[KATALOG_PRODUK]${JSON.stringify(
      catalogPayload
    )}[/KATALOG_PRODUK]\nHalo Admin, saya tertarik menyewa unit ${unitParam}${
      durasiParam ? ` untuk durasi ${durasiParam}` : ""
    }${hargaParam ? ` (${hargaParam})` : ""}${
      jadwalParam ? ` pada jadwal ${jadwalParam}` : ""
    }. Apakah unit ini tersedia?`;

    const timer = setTimeout(() => {
      void sendMessageRef.current(autoMessage, true);
    }, 0);
    return () => clearTimeout(timer);
  }, [
    surveyCompleted,
    conversation?.id,
    conversation?.status,
    messagesLoaded,
    messages,
    unitIdParam,
    unitParam,
    tipeParam,
    storageParam,
    warnaParam,
    bateraiParam,
    durasiParam,
    hargaParam,
    cabangParam,
    jadwalParam,
    imageParam,
  ]);

  // Broadcast visitor typing state via Supabase Realtime
  const emitVisitorTyping = useCallback((isTyping: boolean) => {
    if (!typingChannelRef.current) return;
    typingChannelRef.current
      .send({
        type: "broadcast",
        event: "typing",
        payload: { role: "visitor", isTyping },
      })
      .catch(() => {});
  }, []);

  function handleVisitorInputChange(val: string) {
    setInputMessage(val);
    emitVisitorTyping(val.trim().length > 0);
    if (visitorTypingTimeoutRef.current) {
      clearTimeout(visitorTypingTimeoutRef.current);
    }
    if (val.trim().length > 0) {
      visitorTypingTimeoutRef.current = setTimeout(() => {
        emitVisitorTyping(false);
      }, 2200);
    }
  }

  // Realtime subscription + typing broadcast + polling when surveyCompleted and conversation is open
  useEffect(() => {
    if (!surveyCompleted || !conversation?.id) return;

    const convId = conversation.id;
    const supabase = createClient();

    const channel = supabase
      .channel(`visitor-chat-${convId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "chat_messages",
          filter: `conversation_id=eq.${convId}`,
        },
        () => {
          fetchMessages(convId);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "chat_conversations",
          filter: `id=eq.${convId}`,
        },
        (payload) => {
          if (
            payload.new &&
            (payload.new as ChatConversation).status === "closed"
          ) {
            setConversation((prev) =>
              prev ? { ...prev, status: "closed" } : prev
            );
          }
        }
      )
      .subscribe();

    const typingChannel = supabase
      .channel(`typing-room-${convId}`, {
        config: { broadcast: { self: false } },
      })
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (payload?.role === "admin") {
          const active = Boolean(payload?.isTyping);
          setAdminIsTyping(active);
          if (adminTypingClearRef.current) {
            clearTimeout(adminTypingClearRef.current);
          }
          if (active) {
            adminTypingClearRef.current = setTimeout(() => {
              setAdminIsTyping(false);
            }, 3200);
          }
        }
      })
      .subscribe();

    typingChannelRef.current = typingChannel;

    const interval = setInterval(() => {
      fetchMessages(convId);
    }, 4000);

    return () => {
      clearInterval(interval);
      if (visitorTypingTimeoutRef.current) {
        clearTimeout(visitorTypingTimeoutRef.current);
      }
      if (adminTypingClearRef.current) {
        clearTimeout(adminTypingClearRef.current);
      }
      typingChannelRef.current = null;
      supabase.removeChannel(channel);
      supabase.removeChannel(typingChannel);
    };
  }, [surveyCompleted, conversation?.id, fetchMessages]);

  useEffect(() => {
    if (surveyCompleted) {
      scrollToBottom();
    }
  }, [
    messages.length,
    adminIsTyping,
    botPendingIds,
    surveyCompleted,
    scrollToBottom,
  ]);

  // Handle logout if admin session conflicted with anonymous visitor
  function handleSwitchToAnonymous() {
    setConfirmSwitchAnonOpen(true);
  }

  async function executeSwitchToAnonymous() {
    setSwitchingAnon(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      await runInitAnonymousChat();
    } catch {
      setErrorMsg("Gagal beralih ke sesi pengunjung anonim.");
    } finally {
      setSwitchingAnon(false);
      setConfirmSwitchAnonOpen(false);
    }
  }

  // Handle Survey Submission directly without extra confirmation modal
  async function handleSurveySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!conversation?.id) return;

    if (
      !rentangUsia ||
      !jenisKelamin ||
      !pekerjaan ||
      !domisili ||
      !pengalamanSewa ||
      !tujuanPenyewaan
    ) {
      setErrorMsg("Mohon lengkapi seluruh 6 pertanyaan survei wajib di bawah.");
      return;
    }

    setSubmittingSurvey(true);
    setErrorMsg(null);

    const payload: SurveyData = {
      conversation_id: conversation.id,
      rentang_usia: rentangUsia,
      jenis_kelamin: jenisKelamin,
      pekerjaan,
      domisili,
      pengalaman_sewa: pengalamanSewa,
      tujuan_penyewaan: tujuanPenyewaan,
      tujuan_lainnya: tujuanLainnya.trim() || null,
    };

    try {
      const res = await fetch("/api/customer-surveys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();

      // 201 Created or 409 Already Submitted both unlock Live Chat
      if (res.ok || res.status === 409) {
        const surveyRecord: SurveyData = json.data || payload;
        if (typeof window !== "undefined") {
          localStorage.setItem(
            `irent_survey_${conversation.id}`,
            JSON.stringify(surveyRecord)
          );
        }
        await fetchMessages(conversation.id);
        setSurveyCompleted(true);
      } else {
        setErrorMsg(json.message || "Gagal menyimpan survei pengunjung.");
      }
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan saat mengirim survei.");
    } finally {
      setSubmittingSurvey(false);
    }
  }

  const completedCount = [
    rentangUsia,
    jenisKelamin,
    pekerjaan,
    domisili,
    pengalamanSewa,
    tujuanPenyewaan,
  ].filter(Boolean).length;

  const isChatView =
    !initializing && !nonAnonConflict && !isBlocked && surveyCompleted;

  const handleChatViewportResize = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "auto" });
  }, []);

  const chatViewportStyle = useLockedChatViewport(isChatView, 56, {
    onViewportResize: handleChatViewportResize,
  });

  return (
    <div
      style={isChatView ? chatViewportStyle : undefined}
      className={
        isChatView
          ? "fixed inset-x-0 top-14 bottom-0 z-30 overflow-hidden overscroll-none bg-[#F5F5F7] sm:py-4 flex flex-col"
          : "min-h-screen bg-[#F5F5F7] py-6 sm:py-10"
      }
    >
      <div
        className={
          isChatView
            ? "mx-auto max-w-5xl w-full flex-1 min-h-0 px-0 sm:px-6 flex flex-col"
            : "mx-auto max-w-6xl px-4 sm:px-6 lg:px-8"
        }
      >
        {/* Back Button (Only outside chat box when not in active chat view) */}
        {!isChatView && (
          <div className="mb-5 flex items-center justify-between">
            <BackButton fallbackHref="/katalog" />
          </div>
        )}

        {/* TOP PAGE HEADER & STEP PROGRESS BAR (ONLY SHOWN DURING SURVEY) */}
        {!surveyCompleted && (
          <>
            <div className="mb-8 text-center space-y-2.5">
              <div className="inline-flex items-center gap-2 rounded-full bg-white border border-[#D2D2D7]/80 px-3.5 py-1 shadow-2xs">
                <span className="h-2 w-2 rounded-full bg-[#0071E3]"></span>
                <span className="text-[10.5px] font-bold uppercase tracking-widest text-[#0071E3]">
                  LIVE CHAT
                </span>
              </div>

              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1D1D1F]">
                Ada yang Ingin Kamu Tanyakan?
              </h1>

              <p className="mx-auto max-w-2xl text-[14px] text-[#6E6E73]">
                Sebelum memulai percakapan, isi survei singkat berikut terlebih dahulu.
                Kamu tidak perlu membuat akun atau login. Setelah selesai, kamu bisa langsung menghubungi admin Sewa iPhone melalui fitur Live Chat.
              </p>
            </div>

            <div className="mx-auto mb-8 max-w-md">
              <div className="grid grid-cols-2 gap-3 rounded-2xl bg-white p-2 border border-[#D2D2D7]/60 shadow-2xs">
                <div className="flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-[12px] font-semibold bg-[#0071E3] text-white shadow-xs">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold bg-white text-[#0071E3]">
                    1
                  </span>
                  <span>Isi Survei Pengunjung</span>
                </div>

                <div className="flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-[12px] font-semibold bg-[#F5F5F7] text-[#86868B]">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold bg-[#D2D2D7]/70 text-[#6E6E73]">
                    2
                  </span>
                  <span>Mulai Live Chat</span>
                </div>
              </div>
            </div>
          </>
        )}

        {/* FLOATING NOTIFICATION / ERROR POPUP */}
        <NotificationPopup
          message={errorMsg}
          type="error"
          onClose={() => setErrorMsg(null)}
        />
        <NotificationPopup
          message={incomingNotif}
          type="info"
          onClose={() => setIncomingNotif(null)}
        />

        {/* LOADING STATE */}
        {initializing ? (
          <div className="apple-card rounded-[32px] bg-white p-12 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3] animate-pulse">
              <svg
                className="h-6 w-6"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </div>
            <p className="text-[15px] font-bold text-[#1D1D1F]">
              Menyiapkan Survey...
            </p>
          </div>
        ) : nonAnonConflict ? (
          /* ADMIN SESSION CONFLICT NOTICE */
          <div className="apple-card rounded-[32px] bg-white p-10 text-center max-w-lg mx-auto space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3]">
              <LockIcon className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-bold text-[#1D1D1F]">
              Sesi Akun Admin Terdeteksi
            </h2>
            <p className="text-[13px] text-[#6E6E73] leading-relaxed">
              Browser ini sedang login menggunakan akun biasa/admin. Untuk
              menggunakan fitur Live Chat sebagai pengunjung anonim, silakan
              beralih ke sesi pengunjung terlebih dahulu.
            </p>
            <button
              type="button"
              onClick={handleSwitchToAnonymous}
              className="inline-flex items-center justify-center rounded-full bg-[#0071E3] hover:bg-[#0077ED] px-6 py-3 text-[13px] font-semibold text-white transition-all"
            >
              Beralih ke Sesi Pengunjung Anonim
            </button>
          </div>
        ) : isBlocked ? (
          /* BLOCKED / CLOSED CONVERSATION */
          <div className="apple-card rounded-[32px] bg-white p-10 text-center max-w-lg mx-auto space-y-4">
            <h2 className="text-lg font-bold text-[#1D1D1F]">
              Sesi Percakapan Telah Ditutup
            </h2>
            <p className="text-[13px] text-[#6E6E73]">
              Sesi percakapan Anda sebelumnya telah diselesaikan atau dibatasi
              oleh Admin. Anda tetap dapat menghubungi kami melalui WhatsApp.
            </p>
            <a
              href={waLink()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0071E3] px-6 py-3 text-[13px] font-semibold text-white"
            >
              <WhatsAppIcon className="h-4 w-4 shrink-0" />
              Hubungi via WhatsApp
            </a>
          </div>
        ) : !surveyCompleted ? (
          /* ==========================================
             PHASE 1: PRE-CHAT CUSTOMER SURVEY FORM
             ========================================== */
          <div className="apple-card rounded-[32px] bg-white p-6 sm:p-10">
            {/* Selected Unit Context Banner (if navigated from Detail page) */}
            {unitParam && (
              <div className="mb-8 rounded-2xl bg-[#E8F2FF] border border-[#0071E3]/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0071E3] text-white">
                    <SmartphoneIcon className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#0071E3]">
                      PRODUK YANG AKAN DITANYAKAN OTOMATIS
                    </p>
                    <p className="text-[13.5px] font-bold text-[#1D1D1F]">
                      {unitParam} {durasiParam ? `• Paket ${durasiParam}` : ""}{" "}
                      {hargaParam ? `• ${hargaParam}` : ""}
                    </p>
                  </div>
                </div>
                {cabangParam && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-[#0071E3]">
                    <MapPinIcon className="h-3.5 w-3.5" />
                    {cabangParam}
                  </span>
                )}
              </div>
            )}

            {/* Header inside Survey Card */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-6 border-b border-[#F5F5F7]">
              <div>
                <h2 className="text-xl font-bold text-[#1D1D1F]">
                  Data Profil Singkat Pengunjung
                </h2>
              </div>
              <div className="inline-flex items-center gap-2 rounded-full bg-[#F5F5F7] px-3.5 py-1.5 text-[12px] font-semibold text-[#1D1D1F]">
                <span className="text-[#0071E3]">{completedCount}/6</span>{" "}
                Terisi
              </div>
            </div>

            <form onSubmit={handleSurveySubmit} className="mt-7 space-y-7">
              {/* 1. Rentang Usia */}
              <div>
                <label className="block text-[13.5px] font-bold text-[#1D1D1F] mb-2.5">
                  1. Rentang Usia Anda <span className="text-[#0071E3]">*</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {USIA_OPTIONS.map((opt) => {
                    const active = rentangUsia === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setRentangUsia(opt)}
                        className={`rounded-full px-4 py-2 text-[12.5px] font-semibold transition-all ${
                          active
                            ? "bg-[#0071E3] text-white shadow-xs"
                            : "bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8F2FF] hover:text-[#0071E3]"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Jenis Kelamin */}
              <div>
                <label className="block text-[13.5px] font-bold text-[#1D1D1F] mb-2.5">
                  2. Jenis Kelamin <span className="text-[#0071E3]">*</span>
                </label>
                <div className="flex flex-wrap gap-2.5">
                  {GENDER_OPTIONS.map((opt) => {
                    const active = jenisKelamin === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setJenisKelamin(opt)}
                        className={`rounded-full px-5 py-2 text-[12.5px] font-semibold transition-all ${
                          active
                            ? "bg-[#0071E3] text-white shadow-xs"
                            : "bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8F2FF] hover:text-[#0071E3]"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Pekerjaan */}
              <div>
                <label className="block text-[13.5px] font-bold text-[#1D1D1F] mb-2.5">
                  3. Pekerjaan / Aktivitas Saat Ini{" "}
                  <span className="text-[#0071E3]">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {PEKERJAAN_OPTIONS.map((opt) => {
                    const active = pekerjaan === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setPekerjaan(opt)}
                        className={`rounded-2xl px-4 py-3 text-left text-[12.5px] font-semibold transition-all border ${
                          active
                            ? "bg-[#0071E3] text-white border-[#0071E3] shadow-xs"
                            : "bg-[#F5F5F7]/70 text-[#1D1D1F] border-transparent hover:border-[#0071E3]/30 hover:bg-[#E8F2FF]"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4. Domisili */}
              <div>
                <label className="block text-[13.5px] font-bold text-[#1D1D1F] mb-2.5">
                  4. Domisili / Area Cabang Terdekat{" "}
                  <span className="text-[#0071E3]">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {DOMISILI_OPTIONS.map((opt) => {
                    const active = domisili === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setDomisili(opt)}
                        className={`rounded-2xl px-4 py-3 text-left text-[12.5px] font-semibold transition-all border ${
                          active
                            ? "bg-[#0071E3] text-white border-[#0071E3] shadow-xs"
                            : "bg-[#F5F5F7]/70 text-[#1D1D1F] border-transparent hover:border-[#0071E3]/30 hover:bg-[#E8F2FF]"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 5. Pengalaman Sewa */}
              <div>
                <label className="block text-[13.5px] font-bold text-[#1D1D1F] mb-2.5">
                  5. Pengalaman Menyewa iPhone{" "}
                  <span className="text-[#0071E3]">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PENGALAMAN_OPTIONS.map((opt) => {
                    const active = pengalamanSewa === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setPengalamanSewa(opt)}
                        className={`rounded-2xl px-4 py-3 text-left text-[12.5px] font-semibold transition-all border ${
                          active
                            ? "bg-[#0071E3] text-white border-[#0071E3] shadow-xs"
                            : "bg-[#F5F5F7]/70 text-[#1D1D1F] border-transparent hover:border-[#0071E3]/30 hover:bg-[#E8F2FF]"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 6. Tujuan Penyewaan */}
              <div>
                <label className="block text-[13.5px] font-bold text-[#1D1D1F] mb-2.5">
                  6. Tujuan Utama Penyewaan{" "}
                  <span className="text-[#0071E3]">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {TUJUAN_OPTIONS.map((opt) => {
                    const active = tujuanPenyewaan === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setTujuanPenyewaan(opt)}
                        className={`rounded-2xl px-4 py-3 text-left text-[12.5px] font-semibold transition-all border ${
                          active
                            ? "bg-[#0071E3] text-white border-[#0071E3] shadow-xs"
                            : "bg-[#F5F5F7]/70 text-[#1D1D1F] border-transparent hover:border-[#0071E3]/30 hover:bg-[#E8F2FF]"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 7. Tujuan Lainnya / Catatan Tambahan */}
              <div>
                <label className="block text-[13px] font-semibold text-[#1D1D1F] mb-2">
                  Catatan Tambahan / Tipe iPhone yang Diminati{" "}
                  <span className="text-[#86868B] font-normal">(Opsional)</span>
                </label>
                <input
                  type="text"
                  value={tujuanLainnya}
                  onChange={(e) => setTujuanLainnya(e.target.value)}
                  placeholder="Contoh: Ingin sewa iPhone 16 Pro warna Natural Titanium untuk akhir pekan..."
                  className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-3 text-[13px] text-[#1D1D1F] placeholder:text-[#86868B] border border-[#D2D2D7]/70 focus:bg-white focus:border-[#0071E3] focus:outline-none focus:ring-2 focus:ring-[#0071E3]/15 transition-all"
                />
              </div>

              {/* Submit Button */}
              <div className="pt-3 border-t border-[#F5F5F7] flex flex-col sm:flex-row items-center justify-between gap-4">
                <p className="text-[11.5px] text-[#86868B]">
                  Survei ini hanya diisi 1 kali untuk membuka sesi Live Chat
                  Anda.
                </p>

                <button
                  type="submit"
                  disabled={submittingSurvey || completedCount < 6}
                  className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full px-8 py-3.5 text-[13.5px] font-semibold text-white transition-all ${
                    completedCount < 6 || submittingSurvey
                      ? "bg-[#0071E3]/45 cursor-not-allowed"
                      : "bg-[#0071E3] hover:bg-[#0077ED] shadow-md shadow-[#0071E3]/25 hover:scale-[1.01]"
                  }`}
                >
                  {submittingSurvey
                    ? "Menyimpan Survei..."
                    : "Kirim Survei & Mulai Live Chat →"}
                </button>
              </div>
            </form>
          </div>
        ) : (
          /* ==========================================
             PHASE 2: SINGLE UNIFIED REAL-TIME LIVE CHAT WINDOW (ZERO PAGE SCROLL)
             ========================================== */
          <div className="apple-card flex flex-col flex-1 min-h-0 rounded-none sm:rounded-[28px] bg-white overflow-hidden border-0 sm:border sm:border-[#D2D2D7]/70 sm:shadow-sm">
            {/* Chat Window Top Bar (with Back Button inside!) */}
            <div className="shrink-0 apple-glass px-3.5 sm:px-5 py-2.5 sm:py-3.5 border-b border-[#D2D2D7]/60 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (
                      typeof window !== "undefined" &&
                      window.history.length > 1
                    ) {
                      router.back();
                    } else {
                      router.push("/katalog");
                    }
                  }}
                  aria-label="Kembali"
                  title="Kembali"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F5F5F7] hover:bg-[#E8F2FF] text-[#1D1D1F] hover:text-[#0071E3] transition-colors cursor-pointer"
                >
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M19 12H5" />
                    <path d="m12 19-7-7 7-7" />
                  </svg>
                </button>

                <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F5F5F7] p-1 border border-[#D2D2D7]/60">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/logo.png"
                    alt="Sewa iPhone"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div>
                  <p className="text-[14px] font-bold text-[#1D1D1F] leading-tight">
                    Admin Sewa iPhone
                  </p>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#34D399] opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-[#10B981]" />
                    </span>
                    <span className="text-[11px] font-medium text-[#6E6E73]">
                      {adminIsTyping ? "Sedang mengetik..." : "Online"}
                    </span>
                  </div>
                </div>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F2FF] px-3 py-1 text-[10.5px] font-semibold text-[#0071E3]">
                Live Chat
              </span>
            </div>

            {/* Chat Messages Scroll Container */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar p-3.5 sm:p-5 space-y-3.5 bg-[#FFFFFF]">
              {/* Welcome Automated Concierge Bubble */}
              <div className="flex items-start gap-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F5F5F7] p-1 border border-[#D2D2D7]/50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/logo.png"
                    alt="Sewa iPhone"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="max-w-[82%] rounded-2xl rounded-tl-xs bg-[#F5F5F7] px-4 py-3 text-[13px] leading-relaxed text-[#1D1D1F]">
                  <p className="font-semibold text-[#0071E3] text-[11px] mb-1">
                    Admin Sewa iPhone
                  </p>
                  <p>
                    Halo! Sesi Live Chat Anda sudah aktif. Pertanyaan umum
                    seperti jaminan, skema sewa, atau pengembalian akan langsung
                    dijawab otomatis. Untuk pertanyaan lainnya, tim admin kami
                    akan segera membalas pesan Anda di sini.
                  </p>
                </div>
              </div>

              {messages.map((msg, idx) => {
                const isVisitor = msg.sender_type === "visitor";
                const { cta: waCta, text: afterCtaText } = parseWaCtaMessage(
                  msg.message
                );
                const { catalog, text } = waCta
                  ? { catalog: null, text: afterCtaText }
                  : parseCatalogMessage(msg.message);
                const autoReply = isVisitor ? getAutoReply(msg.message) : null;
                const botPending = autoReply ? botPendingIds.has(msg.id) : false;
                const msgDateKey = formatChatDateKey(msg.created_at);
                const prevDateKey =
                  idx > 0
                    ? formatChatDateKey(messages[idx - 1].created_at)
                    : "";
                const showDateDivider = msgDateKey && msgDateKey !== prevDateKey;

                return (
                  <React.Fragment key={msg.id}>
                    {showDateDivider && (
                      <div className="flex justify-center py-1.5">
                        <span className="rounded-full bg-[#F5F5F7] border border-[#D2D2D7]/60 px-3 py-0.5 text-[10.5px] font-semibold text-[#6E6E73]">
                          {formatChatDateDivider(msg.created_at)}
                        </span>
                      </div>
                    )}

                    <div
                      className={`flex flex-col ${
                        isVisitor ? "items-end" : "items-start"
                      }`}
                    >
                      <div
                        className={`max-w-[85%] sm:max-w-[65%] rounded-2xl px-4 py-3 text-[13.5px] leading-relaxed ${
                          isVisitor
                            ? "rounded-br-xs bg-[#0071E3] text-white shadow-xs"
                            : "rounded-bl-xs bg-[#F5F5F7] text-[#1D1D1F] border border-[#D2D2D7]/50"
                        }`}
                      >
                        {!isVisitor && (
                          <p className="text-[10.5px] font-bold text-[#0071E3] mb-1">
                            Admin Sewa iPhone
                          </p>
                        )}

                        {/* Attached Product Catalog Card */}
                        {catalog && (
                          <div className="mb-2.5 rounded-xl bg-white text-[#1D1D1F] p-3 shadow-xs border border-black/5">
                            <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-[#F5F5F7]">
                              <span className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-[#0071E3]">
                                KATALOG PRODUK PILIHAN
                              </span>
                              {catalog.unitId && (
                                <Link
                                  href={`/katalog/${catalog.unitId}`}
                                  className="text-[10px] font-semibold text-[#0071E3] hover:underline"
                                >
                                  Lihat Produk →
                                </Link>
                              )}
                            </div>

                            <div className="flex items-center gap-3">
                              <div className="h-16 w-16 shrink-0 rounded-xl bg-[#F5F5F7] p-1.5 flex items-center justify-center overflow-hidden">
                                <IphoneVisual
                                  model={catalog.tipe || catalog.unit}
                                  colorName={catalog.warna || "Titanium"}
                                  colorHex={getColorHex(catalog.warna || "")}
                                  imageUrl={catalog.image || null}
                                  variant="card"
                                  className="h-full w-full"
                                />
                              </div>

                              <div className="min-w-0 flex-1">
                                <p className="text-[13px] font-bold text-[#1D1D1F] truncate">
                                  {catalog.unit}
                                </p>

                                <div className="mt-1 flex flex-wrap items-center gap-1">
                                  {catalog.storage && (
                                    <span className="rounded bg-[#F5F5F7] px-1.5 py-0.5 text-[10px] font-semibold text-[#1D1D1F]">
                                      {catalog.storage}
                                    </span>
                                  )}
                                  {catalog.warna && (
                                    <span className="rounded bg-[#F5F5F7] px-1.5 py-0.5 text-[10px] font-medium text-[#6E6E73]">
                                      {catalog.warna}
                                    </span>
                                  )}
                                  {catalog.durasi && (
                                    <span className="rounded bg-[#E8F2FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#0071E3]">
                                      Paket {catalog.durasi}
                                    </span>
                                  )}
                                </div>

                                {catalog.harga && (
                                  <p className="mt-1.5 text-[13.5px] font-bold text-[#0071E3]">
                                    {catalog.harga}
                                  </p>
                                )}
                              </div>
                            </div>

                            {(catalog.cabang || catalog.jadwal) && (
                              <div className="mt-2.5 pt-2 border-t border-[#F5F5F7] flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#6E6E73]">
                                {catalog.cabang && (
                                  <span>{catalog.cabang}</span>
                                )}
                                {catalog.jadwal && (
                                  <span>{catalog.jadwal}</span>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* WhatsApp CTA Card sent by Admin */}
                        {waCta && (
                          <div className="mb-2.5">
                            <WaCtaCard cta={waCta} variant="visitor" />
                          </div>
                        )}

                        {text && (
                          <p className="whitespace-pre-wrap break-words">
                            {text}
                          </p>
                        )}
                      </div>

                      <div className="mt-1 flex items-center gap-1.5 px-1 text-[10px] text-[#86868B]">
                        <span>{formatChatDateTime(msg.created_at)}</span>
                        {isVisitor && (
                          <span>• {msg.is_read ? "Dibaca" : "Terkirim"}</span>
                        )}
                      </div>
                    </div>

                    {/* Automatic FAQ Reply (or brief typing animation) */}
                    {autoReply &&
                      (botPending ? (
                        <BotTypingBubble />
                      ) : (
                        <AutoReplyBubble
                          reply={autoReply}
                          waHref={waLink(
                            "Halo Admin Sewa iPhone, saya ingin melanjutkan pemesanan sewa iPhone."
                          )}
                          variant="visitor"
                          timeLabel={formatChatDateTime(msg.created_at)}
                        />
                      ))}
                  </React.Fragment>
                );
              })}

              {/* Animated Admin Typing Bubble */}
              {adminIsTyping && (
                <div className="flex items-start gap-2">
                  <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-bl-xs bg-[#F5F5F7] border border-[#D2D2D7]/50 px-4 py-3">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#0071E3] animate-bounce [animation-delay:-0.3s]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#0071E3] animate-bounce [animation-delay:-0.15s]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#0071E3] animate-bounce" />
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Quick FAQ Suggestion Chips (Always accessible while chat is open) */}
            {conversation?.status !== "closed" && (
              <div className="shrink-0 px-4 sm:px-5 py-2 bg-[#F5F5F7]/70 border-t border-[#D2D2D7]/40 flex items-center gap-2 overflow-x-auto no-scrollbar">
                <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-[#86868B]">
                  Tanya Cepat:
                </span>
                {AUTO_REPLY_SUGGESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={sendingMessage}
                    onClick={() => sendMessageToServer(q)}
                    className="shrink-0 rounded-full bg-white hover:bg-[#E8F2FF] disabled:opacity-50 border border-[#D2D2D7]/70 hover:border-[#0071E3]/40 px-3 py-1 text-[11px] font-medium text-[#1D1D1F] hover:text-[#0071E3] transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {/* Bottom Message Input Bar */}
            {conversation?.status === "closed" ? (
              <div className="shrink-0 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-[#F5F5F7] text-center text-[12.5px] text-[#6E6E73] border-t border-[#D2D2D7]/60">
                Percakapan ini telah ditutup oleh Admin.
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  emitVisitorTyping(false);
                  sendMessageToServer(inputMessage);
                }}
                className="shrink-0 px-3 pt-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] sm:p-3.5 bg-[#F5F5F7] border-t border-[#D2D2D7]/60 flex items-center gap-2.5"
              >
                <input
                  type="text"
                  value={inputMessage}
                  onChange={(e) => handleVisitorInputChange(e.target.value)}
                  onFocus={() => {
                    setTimeout(() => {
                      messagesEndRef.current?.scrollIntoView({
                        behavior: "smooth",
                      });
                    }, 180);
                  }}
                  placeholder="Ketik pesan ke Admin Sewa iPhone..."
                  maxLength={5000}
                  className="flex-1 min-w-0 rounded-full bg-white px-4 py-2.5 text-[16px] sm:text-[13px] text-[#1D1D1F] placeholder:text-[#86868B] border border-[#D2D2D7]/80 focus:border-[#0071E3] focus:outline-none focus:ring-2 focus:ring-[#0071E3]/15 transition-all"
                />
                <button
                  type="submit"
                  disabled={!inputMessage.trim() || sendingMessage}
                  className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white transition-all ${
                    !inputMessage.trim() || sendingMessage
                      ? "bg-[#0071E3]/40 cursor-not-allowed"
                      : "bg-[#0071E3] hover:bg-[#0077ED] shadow-sm shadow-[#0071E3]/25 hover:scale-105"
                  }`}
                  aria-label="Kirim Pesan"
                >
                  <svg
                    className="h-4.5 w-4.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <line x1="22" y1="2" x2="11" y2="13" />
                    <polygon points="22 2 15 22 11 13 2 9 22 2" />
                  </svg>
                </button>
              </form>
            )}
          </div>
        )}

        <ConfirmActionModal
          open={confirmSwitchAnonOpen}
          variant="logout"
          title="Konfirmasi Beralih ke Sesi Pengunjung"
          description="Sesi akun Admin di browser ini akan dikeluarkan agar Anda dapat menggunakan fitur Live Chat sebagai pengunjung anonim. Lanjutkan?"
          confirmText="Ya, Beralih Sesi"
          loading={switchingAnon}
          onConfirm={executeSwitchToAnonymous}
          onCancel={() => setConfirmSwitchAnonOpen(false)}
        />
      </div>
    </div>
  );
}

export default function LiveChatPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F5F5F7] py-16 text-center text-sm text-[#6E6E73]">
          Memuat layanan Live Chat Sewa iPhone...
        </div>
      }
    >
      <LiveChatContent />
    </Suspense>
  );
}
