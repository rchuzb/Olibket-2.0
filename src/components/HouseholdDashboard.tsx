import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  History,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  PackagePlus,
  QrCode,
  Send,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import type {
  AppState,
  CollectionRequest,
  SpecialWasteType,
  WasteClassificationResult,
  WasteImageCategory,
} from '../shared/types';
import {
  computeHouseholdEffectiveDeadlineIso,
  formatDeadlineCountdownUz,
  getEffectiveIntervalDays,
  SERVICE_CATEGORY_LABELS,
} from '../shared/compliance';
import {
  HOUSEHOLD_QUANTITY_OPTIONS,
  computeHouseholdOperationalStatus,
  inferQuantityCategoryFromKg,
  type WasteQuantityCategory,
} from '../shared/householdVolume';
import { api, type StateEnvelope } from '../lib/api';
import {
  COMPLAINT_STATUS_LABELS,
  DISPUTE_STATUS_LABELS,
  SPECIAL_STATUS_LABELS,
  WASTE_IMAGE_CATEGORY_LABELS,
  formatDateTime,
  formatUzs,
} from '../lib/format';

interface HouseholdDashboardProps {
  state: AppState;
  onSync: (env: StateEnvelope, message?: string) => void;
  onError: (msg: string) => void;
}

type SecondaryScreen = 'home' | 'truck' | 'special' | 'history' | 'appeal';

interface VoiceDraft {
  transcriptUz: string;
  intent: 'sorov' | 'maxsus' | 'shikoyat' | 'noma_lum';
  wasteType: 'Maishiy' | 'Qurilish' | 'YirikGabarit';
  estimatedKg: number;
  complaintCategory: string;
  notesUz: string;
  requiresConfirmation: true;
  provider: 'Gemini' | 'Deterministik';
  warningUz?: string;
}

const SPECIAL_SIZE_PRESETS = [
  { id: 'kichik', label: 'Kichik yuk', hint: 'Bir necha qop yoki mayda buyum', kg: 350 },
  { id: 'ortacha', label: 'O‘rtacha yuk', hint: 'Eski mebel yoki ta’mir qoldiqlari', kg: 900 },
  { id: 'katta', label: 'Katta yuk', hint: 'Katta ta’mir yoki to‘liq yuk mashinasi', kg: 1800 },
];

const APPEAL_QUICK_REASONS = [
  'Mashina kelmadi',
  'Grafikdan kechikdi',
  'To‘liq olib ketilmadi',
  'Boshqa savol',
];

const UZ_MONTHS = [
  'yanvar',
  'fevral',
  'mart',
  'aprel',
  'may',
  'iyun',
  'iyul',
  'avgust',
  'sentabr',
  'oktabr',
  'noyabr',
  'dekabr',
];

function formatFriendlyScheduleDate(isoDate?: string): string {
  if (!isoDate) return 'Jadval bo‘yicha';
  const parsed = new Date(isoDate.length === 10 ? `${isoDate}T12:00:00` : isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const tomorrow = new Date(now.getTime() + 24 * 3600 * 1000);
  const tomorrowStr = tomorrow.toISOString().slice(0, 10);
  const targetStr = parsed.toISOString().slice(0, 10);

  if (targetStr === todayStr) return 'Bugun';
  if (targetStr === tomorrowStr) return 'Ertaga';
  return `${parsed.getDate()}-${UZ_MONTHS[parsed.getMonth()]}`;
}

function getSimpleRequestStatusUz(
  req: CollectionRequest,
  state: AppState
): { label: string; toneClass: string } {
  if (req.status === 'Tasdiqlangan') {
    return { label: 'Chiqindi olib ketildi', toneClass: 'text-[#15803D]' };
  }
  if (req.status === 'YigibOlingan') {
    return { label: 'Tasdiqlashingiz kutilmoqda', toneClass: 'text-amber-700' };
  }
  if (req.status === 'BekorQilingan') {
    return { label: 'Bekor qilingan', toneClass: 'text-[#526B5D]' };
  }
  const onLiveRoute =
    req.assignedRouteId &&
    state.routes.some(
      (rt) => rt.id === req.assignedRouteId && rt.status === 'Jarayonda'
    );
  if (onLiveRoute) {
    return { label: 'Mashina yo‘lda', toneClass: 'text-[#15803D]' };
  }
  return { label: 'So‘rov qabul qilindi', toneClass: 'text-[#14532D]' };
}

function pickDefaultHousehold(state: AppState) {
  const activeHhIds = new Set(
    state.requests
      .filter(
        (r) =>
          r.status === 'Kutilmoqda' ||
          r.status === 'Rejalashtirilgan' ||
          r.status === 'YigibOlingan'
      )
      .map((r) => r.householdId)
  );
  return state.households.find((h) => !activeHhIds.has(h.id)) ?? state.households[0];
}

export function HouseholdDashboard({ state, onSync, onError }: HouseholdDashboardProps) {
  const initialHh = pickDefaultHousehold(state);
  const [selectedStreetId, setSelectedStreetId] = useState<string>(
    initialHh?.streetId ?? state.streets[0]?.id ?? ''
  );
  const [selectedHouseholdId, setSelectedHouseholdId] = useState<string>(
    initialHh?.id ?? state.households[0]?.id ?? 'hh-str-bunyodkor-001'
  );
  const [screen, setScreen] = useState<SecondaryScreen>('home');
  const [advancedOpen, setAdvancedOpen] = useState(false);

  // One-click request & optional quantity category selection
  const [submittingReady, setSubmittingReady] = useState(false);
  const [updatingQty, setUpdatingQty] = useState(false);
  const [confirmBusyId, setConfirmBusyId] = useState<string | null>(null);

  // Simple "Yo‘q, olib ketilmadi" follow-up
  const [showNotCollectedBox, setShowNotCollectedBox] = useState(false);
  const [notCollectedReason, setNotCollectedReason] = useState(
    'Chiqindi darvoza oldida qolgan, olib ketilmadi'
  );

  // Secondary: Maxsus chiqindi
  const [specialType, setSpecialType] = useState<SpecialWasteType>('Qurilish');
  const [specialSizeId, setSpecialSizeId] = useState<string>('ortacha');
  const [specialDesc, setSpecialDesc] = useState('');
  const [submittingSpecial, setSubmittingSpecial] = useState(false);

  // Secondary: Murojaat yuborish
  const [appealCategory, setAppealCategory] = useState(APPEAL_QUICK_REASONS[0]);
  const [appealText, setAppealText] = useState('');
  const [submittingAppeal, setSubmittingAppeal] = useState(false);

  // Advanced expandable: QR, AI photo, Voice assistant
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [photoMimeType, setPhotoMimeType] = useState<string>('image/jpeg');
  const [classifyingPhoto, setClassifyingPhoto] = useState(false);
  const [classification, setClassification] = useState<WasteClassificationResult | null>(null);
  const [correctedCategory, setCorrectedCategory] = useState<WasteImageCategory>('Maishiy');

  const [voiceText, setVoiceText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [parsingVoice, setParsingVoice] = useState(false);
  const [voiceDraft, setVoiceDraft] = useState<VoiceDraft | null>(null);
  const [submittingDraft, setSubmittingDraft] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  // Keep selectedStreetId / selectedHouseholdId in sync when switching territory
  useEffect(() => {
    if (!state.streets.some((s) => s.id === selectedStreetId) && state.streets[0]) {
      const nextHh = pickDefaultHousehold(state);
      if (nextHh) {
        setSelectedStreetId(nextHh.streetId);
        setSelectedHouseholdId(nextHh.id);
      } else {
        setSelectedStreetId(state.streets[0].id);
      }
    }
  }, [state, selectedStreetId]);

  const streetHouseholds = useMemo(
    () => state.households.filter((h) => h.streetId === selectedStreetId),
    [state.households, selectedStreetId]
  );

  const household = useMemo(
    () => state.households.find((h) => h.id === selectedHouseholdId) ?? state.households[0],
    [state.households, selectedHouseholdId]
  );

  const mahalla = state.mahallas.find((m) => m.id === household?.mahallaId);
  const street = state.streets.find((s) => s.id === household?.streetId);

  const opStatus = useMemo(() => {
    if (!household) return null;
    return computeHouseholdOperationalStatus(state, household);
  }, [state, household]);

  // Generate QR code only when advanced drawer is expanded (saves unnecessary work on initial citizen render)
  useEffect(() => {
    if (!advancedOpen || !household?.qrToken) return;
    let cancelled = false;
    QRCode.toDataURL(household.qrToken, {
      width: 180,
      margin: 1,
      color: { dark: '#14532D', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [advancedOpen, household?.qrToken]);

  const legalInfo = useMemo(() => {
    if (!household) return null;
    const category =
      household.serviceCategory ?? mahalla?.defaultServiceCategory ?? 'shahar_xonadon';
    const localInterval =
      household.localScheduleIntervalDays ?? mahalla?.localScheduleIntervalDays ?? null;
    const intervalInfo = getEffectiveIntervalDays(
      category,
      localInterval,
      state.legalComplianceConfig
    );
    const effectiveDeadlineIso = computeHouseholdEffectiveDeadlineIso(
      { ...household, serviceCategory: category, localScheduleIntervalDays: localInterval },
      state.legalComplianceConfig
    );
    const hoursRemaining = Number(
      ((Date.parse(effectiveDeadlineIso) - Date.now()) / 3600000).toFixed(1)
    );
    return {
      category,
      ...intervalInfo,
      effectiveDeadlineIso,
      countdownText: formatDeadlineCountdownUz(hoursRemaining),
      isOverdue: hoursRemaining < 0,
    };
  }, [household, mahalla, state.legalComplianceConfig]);

  const myRequests = useMemo(
    () => state.requests.filter((r) => r.householdId === household?.id),
    [state.requests, household?.id]
  );

  const myNotifications = useMemo(
    () =>
      state.notifications.filter(
        (n) =>
          (n.targetRole === 'aholi' || n.targetRole === 'all') &&
          (!n.householdId || n.householdId === household?.id)
      ),
    [state.notifications, household?.id]
  );

  const mySpecialOrders = useMemo(
    () =>
      state.specialOrders.filter(
        (o) => o.requesterType === 'Aholi' && o.requesterId === household?.id
      ),
    [state.specialOrders, household?.id]
  );

  const myComplaints = useMemo(
    () => state.complaints.filter((c) => c.householdId === household?.id),
    [state.complaints, household?.id]
  );

  const myDisputes = useMemo(
    () => (state.disputes ?? []).filter((d) => d.householdId === household?.id),
    [state.disputes, household?.id]
  );

  // One-click "Chiqindim tayyor" handler
  const handleOneClickReady = async () => {
    if (!household || submittingReady || opStatus?.hasActiveRequest) return;
    setSubmittingReady(true);
    try {
      const env = await api.createRequest({
        householdId: household.id,
        quantityCategory: 'Ortacha',
        notes: '',
        preventDuplicate: true,
      });
      onSync(env, 'So‘rovingiz qabul qilindi! Xohlasangiz, chiqindi hajmini tanlang.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'So‘rov yuborishda xatolik yuz berdi.');
    } finally {
      setSubmittingReady(false);
    }
  };

  // Optional 1-tap quantity category update ("Kam", "O‘rtacha", "Ko‘p")
  const handleSelectQuantityCategory = async (category: WasteQuantityCategory) => {
    const activeReq = opStatus?.activeRequest;
    if (!activeReq || activeReq.status !== 'Kutilmoqda' || updatingQty) return;
    setUpdatingQty(true);
    try {
      const env = await api.updateRequestQuantity(activeReq.id, category);
      const chosen = HOUSEHOLD_QUANTITY_OPTIONS.find((o) => o.id === category);
      onSync(env, `Chiqindi hajmi «${chosen?.labelUz ?? category}» deb saqlandi.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Hajmni saqlashda xatolik yuz berdi.');
    } finally {
      setUpdatingQty(false);
    }
  };

  // "Ha, olib ketildi"
  const handleConfirmYes = async (requestId: string) => {
    setConfirmBusyId(requestId);
    try {
      const env = await api.confirmRequest(requestId);
      setShowNotCollectedBox(false);
      onSync(env, 'Rahmat! Chiqindi olib ketilgani tasdiqlandi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Tasdiqlashda xatolik yuz berdi.');
    } finally {
      setConfirmBusyId(null);
    }
  };

  // "Yo‘q, olib ketilmadi"
  const handleConfirmNoSubmit = async (requestId: string) => {
    if (!household) return;
    const reason = notCollectedReason.trim();
    if (reason.length < 5) {
      onError('Iltimos, qisqacha sababni yozing.');
      return;
    }
    setConfirmBusyId(requestId);
    try {
      const env = await api.createDispute({
        householdId: household.id,
        requestId,
        reason,
      });
      setShowNotCollectedBox(false);
      onSync(env, 'Xabaringiz dispetcherga yuborildi. Tez orada tekshirilib qayta xizmat ko‘rsatiladi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Xabar yuborishda xatolik yuz berdi.');
    } finally {
      setConfirmBusyId(null);
    }
  };

  // Secondary: Special waste
  const handleSubmitSpecial = async (e: FormEvent) => {
    e.preventDefault();
    if (!household || !mahalla || !street) return;
    const preset =
      SPECIAL_SIZE_PRESETS.find((p) => p.id === specialSizeId) ?? SPECIAL_SIZE_PRESETS[1];
    setSubmittingSpecial(true);
    try {
      const env = await api.createSpecialOrder({
        requesterType: 'Aholi',
        requesterId: household.id,
        requesterName: household.ownerName,
        address: `${mahalla.name}, ${street.name}, ${household.houseNumber}-uy`,
        mahallaId: mahalla.id,
        wasteType: specialType,
        description:
          specialDesc.trim() || `${preset.label} (${preset.hint})`,
        estimatedKg: preset.kg,
      });
      setSpecialDesc('');
      onSync(env, 'Maxsus chiqindi so‘rovingiz yuborildi. Narx taklifi tez orada ko‘rinadi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Buyurtma yuborishda xatolik yuz berdi.');
    } finally {
      setSubmittingSpecial(false);
    }
  };

  const handleAcceptSpecialQuote = async (orderId: string) => {
    setConfirmBusyId(orderId);
    try {
      const env = await api.acceptSpecialOrder(orderId);
      onSync(env, 'Narx qabul qilindi. Maxsus mashina biriktiriladi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Qabul qilishda xatolik.');
    } finally {
      setConfirmBusyId(null);
    }
  };

  const handleConfirmSpecialOrder = async (orderId: string) => {
    setConfirmBusyId(orderId);
    try {
      const env = await api.confirmSpecialOrder(orderId);
      onSync(env, 'Rahmat! Maxsus chiqindi olib ketilgani tasdiqlandi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Tasdiqlashda xatolik.');
    } finally {
      setConfirmBusyId(null);
    }
  };

  // Secondary: Appeal / complaint
  const handleSubmitAppeal = async (e: FormEvent) => {
    e.preventDefault();
    if (!household) return;
    const desc = appealText.trim() || appealCategory;
    setSubmittingAppeal(true);
    try {
      const env = await api.createComplaint({
        householdId: household.id,
        category: appealCategory,
        description: desc,
      });
      setAppealText('');
      onSync(env, 'Murojaatingiz qabul qilindi va mas’ullarga yuborildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Murojaat yuborishda xatolik.');
    } finally {
      setSubmittingAppeal(false);
    }
  };

  // Advanced: AI Photo Classification
  const handlePhotoFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      onError('Faqat JPEG, PNG yoki WebP rasm yuklang.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      onError('Rasm hajmi 4 MB dan oshmasligi kerak.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      setPhotoPreviewUrl(dataUrl);
      setPhotoBase64(dataUrl);
      setPhotoMimeType(file.type);
      setClassification(null);
    };
    reader.readAsDataURL(file);
  };

  const handleClassifyPhoto = async () => {
    if (!photoBase64) return;
    setClassifyingPhoto(true);
    try {
      const res = await api.classifyWastePhoto({
        imageBase64: photoBase64,
        mimeType: photoMimeType,
      });
      setClassification(res.classification);
      setCorrectedCategory(res.classification.category);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Suratni tahlil qilishda xatolik.');
    } finally {
      setClassifyingPhoto(false);
    }
  };

  const handleApplyClassification = () => {
    if (correctedCategory === 'Qurilish' || correctedCategory === 'YirikGabarit') {
      setSpecialType(correctedCategory);
      setSpecialDesc(
        `${WASTE_IMAGE_CATEGORY_LABELS[correctedCategory]}: ${
          classification?.reasoningUz ?? 'Maxsus mashina kerak.'
        }`
      );
      setScreen('special');
    } else {
      setScreen('home');
      void handleOneClickReady();
    }
  };

  // Advanced: Voice Assistant
  const toggleSpeechRecognition = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      onError('Brauzer mikrofonni qo‘llab-quvvatlamaydi. Matn yozing yoki ovoz fayli yuklang.');
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'uz-UZ';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript ?? '';
        if (transcript) {
          setVoiceText((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => setIsListening(false);
      rec.onend = () => setIsListening(false);
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
      onError('Mikrofonga ulanib bo‘lmadi.');
    }
  };

  const handleAudioUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      onError('Ovoz fayli 4 MB dan kichik bo‘lishi kerak.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result ?? '');
      setParsingVoice(true);
      try {
        const res = await api.parseVoiceRequest({
          audioBase64: dataUrl,
          audioMimeType: file.type || 'audio/webm',
        });
        setVoiceText(res.draft.transcriptUz);
        setVoiceDraft(res.draft);
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Ovozni tahlil qilishda xatolik.');
      } finally {
        setParsingVoice(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleParseVoiceText = async () => {
    if (voiceText.trim().length < 3) {
      onError('Kamida 3 ta harfdan iborat matn kiriting.');
      return;
    }
    setParsingVoice(true);
    try {
      const res = await api.parseVoiceRequest({ transcriptText: voiceText.trim() });
      setVoiceDraft(res.draft);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Matnni tahlil qilishda xatolik.');
    } finally {
      setParsingVoice(false);
    }
  };

  const handleConfirmVoiceDraft = async () => {
    if (!voiceDraft || !household || !mahalla || !street) return;
    setSubmittingDraft(true);
    try {
      if (voiceDraft.intent === 'maxsus') {
        const env = await api.createSpecialOrder({
          requesterType: 'Aholi',
          requesterId: household.id,
          requesterName: household.ownerName,
          address: `${mahalla.name}, ${street.name}, ${household.houseNumber}-uy`,
          mahallaId: mahalla.id,
          wasteType: voiceDraft.wasteType === 'YirikGabarit' ? 'YirikGabarit' : 'Qurilish',
          description: voiceDraft.notesUz || voiceDraft.transcriptUz,
          estimatedKg: Math.max(100, voiceDraft.estimatedKg || 600),
        });
        setVoiceDraft(null);
        setVoiceText('');
        onSync(env, 'Maxsus chiqindi so‘rovingiz yuborildi.');
      } else if (voiceDraft.intent === 'shikoyat') {
        const env = await api.createComplaint({
          householdId: household.id,
          category: voiceDraft.complaintCategory || 'Grafikdan kechikdi',
          description: voiceDraft.notesUz || voiceDraft.transcriptUz,
        });
        setVoiceDraft(null);
        setVoiceText('');
        onSync(env, 'Murojaatingiz qabul qilindi.');
      } else {
        const cat = inferQuantityCategoryFromKg(voiceDraft.estimatedKg || 55);
        const env = await api.createRequest({
          householdId: household.id,
          quantityCategory: cat,
          notes: voiceDraft.notesUz || voiceDraft.transcriptUz,
          preventDuplicate: true,
        });
        setVoiceDraft(null);
        setVoiceText('');
        onSync(env, 'So‘rovingiz qabul qilindi.');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Yuborishda xatolik yuz berdi.');
    } finally {
      setSubmittingDraft(false);
    }
  };

  const handleStreetChange = (streetId: string) => {
    setSelectedStreetId(streetId);
    const first = state.households.find((h) => h.streetId === streetId);
    if (first) setSelectedHouseholdId(first.id);
  };

  if (!household || !opStatus) return null;

  const fullAddress = `${mahalla?.name ?? ''}, ${street?.name ?? ''}, ${household.houseNumber}-uy`;
  const friendlyScheduleDate = formatFriendlyScheduleDate(household.nextScheduledDate);
  const currentSelectedCategory: WasteQuantityCategory | null = opStatus.activeRequest
    ? inferQuantityCategoryFromKg(opStatus.activeRequest.estimatedKg)
    : null;

  const activeRouteVehicle = opStatus.activeRoute
    ? state.vehicles.find((v) => v.id === opStatus.activeRoute?.vehicleId)
    : opStatus.assignedScheduledRoute
      ? state.vehicles.find((v) => v.id === opStatus.assignedScheduledRoute?.vehicleId)
      : null;

  const activeRouteDriver = opStatus.activeRoute?.driverId
    ? state.drivers.find((d) => d.id === opStatus.activeRoute?.driverId)
    : opStatus.assignedScheduledRoute?.driverId
      ? state.drivers.find((d) => d.id === opStatus.assignedScheduledRoute?.driverId)
      : null;

  // Back header for the 4 secondary screens
  const renderBackHeader = (title: string, subtitle: string) => (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => setScreen('home')}
        className="inline-flex items-center gap-2 px-4 min-h-[48px] text-base font-semibold text-[#14532D] bg-white hover:bg-[#ECFDF3] border border-[#C9DDD0] rounded-2xl cursor-pointer transition-colors"
      >
        <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        <span>Orqaga</span>
      </button>
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0F1F17]">{title}</h1>
        <p className="text-base text-[#42584C] mt-1">{subtitle}</p>
      </div>
    </div>
  );

  // =========================================================================
  // SECONDARY SCREEN 1: MASHINA QAYERDA?
  // =========================================================================
  if (screen === 'truck') {
    return (
      <div className="space-y-6">
        {renderBackHeader(
          'Mashina qayerda?',
          `${fullAddress} uchun hozirgi real xizmat holati`
        )}

        <section className="bg-white border border-[#DCE7E0] rounded-3xl p-6 sm:p-8 space-y-5">
          {opStatus.activeRoute ? (
            <>
              <div className="flex items-start gap-4">
                <div className="w-14 h-14 rounded-2xl bg-[#ECFDF3] text-[#15803D] flex items-center justify-center shrink-0">
                  <Truck className="w-7 h-7" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-2xl font-bold text-[#14532D]">
                    Mashina yo‘lda
                  </h2>
                  <p className="text-base text-[#374B40] leading-relaxed">
                    {opStatus.stopsAheadCount === 0
                      ? 'Mashina keyingi manzil sifatida sizning uyingizga kelmoqda.'
                      : `Mashina hozir ko‘changizda ishlamoqda. Sizdan oldin ${opStatus.stopsAheadCount} ta uy qoldi.`}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#E7F0EA]">
                <div className="p-4 rounded-2xl bg-[#F7FAF8]">
                  <p className="text-sm text-[#526B5D]">Chiqindi mashinasi</p>
                  <p className="text-lg font-bold text-[#0F1F17] mt-1">
                    {activeRouteVehicle?.plateNumber ?? 'Biriktirilgan mashina'}
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-[#F7FAF8]">
                  <p className="text-sm text-[#526B5D]">Haydovchi</p>
                  <p className="text-lg font-bold text-[#0F1F17] mt-1">
                    {activeRouteDriver?.fullName ?? 'Mas’ul haydovchi'}
                  </p>
                </div>
              </div>

              {opStatus.realGps ? (
                <div className="p-4 rounded-2xl bg-[#ECFDF3] border border-[#BBF7D0] text-base text-[#14532D] space-y-1">
                  <p className="font-semibold">Haydovchi qurilmasining jonli GPS signali faol</p>
                  <p className="text-sm text-[#374B40]">
                    Oxirgi yangilanish: {formatDateTime(opStatus.realGps.timestamp)} · Aniqlik: ±
                    {opStatus.realGps.accuracyMeters} metr
                  </p>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-[#F7FAF8] text-base text-[#42584C]">
                  Haydovchi telefoni jonli GPS ulashmagan. Shuning uchun taxminiy yetib kelish
                  vaqti ko‘rsatilmaydi — mashina yetib kelishi bilan status yangilanadi.
                </div>
              )}
            </>
          ) : opStatus.assignedScheduledRoute ? (
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-[#F2F7F4] text-[#14532D] flex items-center justify-center shrink-0">
                <Clock className="w-7 h-7" aria-hidden="true" />
              </div>
              <div className="space-y-2">
                <h2 className="font-display text-2xl font-bold text-[#0F1F17]">
                  Mashina biriktirilgan, hali yo‘lga chiqmagan
                </h2>
                <p className="text-base text-[#42584C] leading-relaxed">
                  {activeRouteVehicle
                    ? `${activeRouteVehicle.plateNumber} mashinasi reysga tayinlangan. `
                    : ''}
                  Haydovchi reysni boshlagan zahoti bu yerda «Mashina yo‘lda» deb ko‘rinadi.
                </p>
              </div>
            </div>
          ) : opStatus.needsConfirmation ? (
            <div className="space-y-4">
              <div className="flex items-start gap-4">
                <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-7 h-7" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-2xl font-bold text-[#0F1F17]">
                    Tasdiqlashingiz kutilmoqda
                  </h2>
                  <p className="text-base text-[#42584C]">
                    Haydovchi uyingizdan chiqindini olib ketganini belgiladi. Asosiy ekranda
                    tasdiqlang.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setScreen('home')}
                className="w-full sm:w-auto px-6 min-h-[56px] text-base font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-2xl cursor-pointer"
              >
                Tasdiqlash ekraniga o‘tish
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start gap-4">
                <div className="w-14 h-14 rounded-2xl bg-[#F2F7F4] text-[#526B5D] flex items-center justify-center shrink-0">
                  <Truck className="w-7 h-7" aria-hidden="true" />
                </div>
                <div className="space-y-2">
                  <h2 className="font-display text-2xl font-bold text-[#0F1F17]">
                    Hozircha ko‘changizda faol mashina yo‘q
                  </h2>
                  <p className="text-base text-[#42584C] leading-relaxed">
                    Keyingi rejali yig‘im: <strong>{friendlyScheduleDate}</strong>
                    {mahalla?.scheduleDays ? ` (${mahalla.scheduleDays})` : ''}. Agar chiqindingiz
                    hozir tayyor bo‘lsa, asosiy ekranda «Chiqindim tayyor» tugmasini bosing.
                  </p>
                </div>
              </div>
              {!opStatus.hasActiveRequest && (
                <button
                  type="button"
                  disabled={submittingReady}
                  onClick={() => void handleOneClickReady()}
                  className="w-full sm:w-auto px-7 min-h-[56px] text-lg font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-2xl cursor-pointer disabled:opacity-50"
                >
                  {submittingReady ? 'Yuborilmoqda...' : 'Chiqindim tayyor'}
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    );
  }

  // =========================================================================
  // SECONDARY SCREEN 2: MAXSUS CHIQINDI
  // =========================================================================
  if (screen === 'special') {
    return (
      <div className="space-y-6">
        {renderBackHeader(
          'Maxsus chiqindi',
          'Qurilish qoldiqlari, eski mebel yoki katta buyumlarni olib ketish'
        )}

        <form
          onSubmit={handleSubmitSpecial}
          className="bg-white border border-[#DCE7E0] rounded-3xl p-6 sm:p-8 space-y-6"
        >
          <div className="space-y-3">
            <p className="text-base font-bold text-[#0F1F17]">1. Chiqindi turini tanlang</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(
                [
                  { id: 'Qurilish', title: 'Qurilish chiqindisi', sub: 'G‘isht, suvoq, taxta, qum' },
                  { id: 'YirikGabarit', title: 'Katta buyumlar', sub: 'Eski mebel, shox-shabba, jihoz' },
                ] as const
              ).map((item) => {
                const active = specialType === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSpecialType(item.id)}
                    className={`p-4 min-h-[72px] rounded-2xl border-2 text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#ECFDF3] border-[#15803D] text-[#14532D]'
                        : 'bg-white border-[#DCE7E0] text-[#0F1F17] hover:bg-[#F7FAF8]'
                    }`}
                  >
                    <p className="text-lg font-bold">{item.title}</p>
                    <p className="text-sm text-[#42584C] mt-0.5">{item.sub}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-base font-bold text-[#0F1F17]">2. Taxminiy hajmi qancha?</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {SPECIAL_SIZE_PRESETS.map((preset) => {
                const active = specialSizeId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSpecialSizeId(preset.id)}
                    className={`p-4 min-h-[72px] rounded-2xl border-2 text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#ECFDF3] border-[#15803D] text-[#14532D]'
                        : 'bg-white border-[#DCE7E0] text-[#0F1F17] hover:bg-[#F7FAF8]'
                    }`}
                  >
                    <p className="text-base font-bold">{preset.label}</p>
                    <p className="text-sm text-[#42584C] mt-0.5">{preset.hint}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="simple-special-desc" className="block text-base font-bold text-[#0F1F17]">
              3. Qisqacha izoh (ixtiyoriy)
            </label>
            <textarea
              id="simple-special-desc"
              rows={2}
              value={specialDesc}
              onChange={(e) => setSpecialDesc(e.target.value)}
              placeholder="Masalan: darvoza yonida eski shkaf va 5 qop qum bor"
              className="w-full p-4 text-base bg-white border border-[#C9DDD0] rounded-2xl focus:outline-none focus:border-[#15803D]"
            />
          </div>

          <button
            type="submit"
            disabled={submittingSpecial}
            className="w-full min-h-[60px] text-lg font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-2xl cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            <Send className="w-5 h-5" aria-hidden="true" />
            <span>{submittingSpecial ? 'Yuborilmoqda...' : 'Maxsus mashina so‘rash'}</span>
          </button>
        </form>

        {mySpecialOrders.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-display text-xl font-bold text-[#0F1F17]">
              Mening maxsus buyurtmalarim
            </h2>
            <div className="space-y-3">
              {mySpecialOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="bg-white border border-[#DCE7E0] rounded-2xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-lg font-bold text-[#0F1F17]">
                      {ord.wasteType === 'Qurilish' ? 'Qurilish chiqindisi' : 'Katta buyumlar'}
                    </p>
                    <span className="text-sm font-semibold text-[#15803D]">
                      {SPECIAL_STATUS_LABELS[ord.status]}
                    </span>
                  </div>
                  <p className="text-base text-[#42584C]">{ord.description}</p>
                  {ord.quotedPriceUzs && (
                    <p className="text-lg font-bold text-[#14532D]">
                      Taklif qilingan narx: {formatUzs(ord.quotedPriceUzs)}
                    </p>
                  )}
                  {ord.status === 'NarxTaklifQilindi' && (
                    <button
                      type="button"
                      disabled={confirmBusyId === ord.id}
                      onClick={() => void handleAcceptSpecialQuote(ord.id)}
                      className="w-full sm:w-auto px-6 min-h-[52px] text-base font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-xl cursor-pointer disabled:opacity-50"
                    >
                      Narxni qabul qilish
                    </button>
                  )}
                  {ord.status === 'Yakunlandi' && (
                    <button
                      type="button"
                      disabled={confirmBusyId === ord.id}
                      onClick={() => void handleConfirmSpecialOrder(ord.id)}
                      className="w-full sm:w-auto px-6 min-h-[52px] text-base font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-xl cursor-pointer disabled:opacity-50"
                    >
                      Ha, olib ketildi
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  // =========================================================================
  // SECONDARY SCREEN 3: XIZMATLAR TARIXI
  // =========================================================================
  if (screen === 'history') {
    return (
      <div className="space-y-6">
        {renderBackHeader('Xizmatlar tarixi', 'Yuborilgan so‘rovlar va bildirishnomalar')}

        <section className="space-y-3">
          <h2 className="font-display text-xl font-bold text-[#0F1F17]">So‘rovlarim</h2>
          {myRequests.length === 0 ? (
            <div className="bg-white border border-[#DCE7E0] rounded-2xl p-6 text-base text-[#42584C]">
              Hozircha yuborilgan so‘rovlar yo‘q.
            </div>
          ) : (
            <div className="space-y-3">
              {myRequests.slice(0, 12).map((req) => {
                const simple = getSimpleRequestStatusUz(req, state);
                return (
                  <div
                    key={req.id}
                    className="bg-white border border-[#DCE7E0] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <p className={`text-lg font-bold ${simple.toneClass}`}>{simple.label}</p>
                      <p className="text-base text-[#42584C]">
                        {req.quantityLabel} · {formatDateTime(req.createdAt)}
                      </p>
                    </div>
                    {req.status === 'YigibOlingan' && (
                      <button
                        type="button"
                        disabled={confirmBusyId === req.id}
                        onClick={() => void handleConfirmYes(req.id)}
                        className="px-5 min-h-[48px] text-base font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-xl cursor-pointer shrink-0"
                      >
                        Ha, olib ketildi
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {myNotifications.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-display text-xl font-bold text-[#0F1F17]">Xabarlar</h2>
            <div className="bg-white border border-[#DCE7E0] rounded-2xl divide-y divide-[#E7F0EA]">
              {myNotifications.slice(0, 8).map((n) => (
                <div key={n.id} className="p-4 sm:p-5 space-y-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-base font-bold text-[#0F1F17]">{n.title}</p>
                    <span className="text-xs text-[#526B5D] shrink-0">
                      {formatDateTime(n.createdAt)}
                    </span>
                  </div>
                  <p className="text-base text-[#42584C]">{n.message}</p>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  // =========================================================================
  // SECONDARY SCREEN 4: MUROJAAT YUBORISH
  // =========================================================================
  if (screen === 'appeal') {
    return (
      <div className="space-y-6">
        {renderBackHeader(
          'Murojaat yuborish',
          'Muammo yoki taklifingiz bo‘lsa, qisqacha yozib qoldiring'
        )}

        <form
          onSubmit={handleSubmitAppeal}
          className="bg-white border border-[#DCE7E0] rounded-3xl p-6 sm:p-8 space-y-5"
        >
          <div className="space-y-3">
            <p className="text-base font-bold text-[#0F1F17]">Mavzuni tanlang</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {APPEAL_QUICK_REASONS.map((reason) => {
                const active = appealCategory === reason;
                return (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setAppealCategory(reason)}
                    className={`px-4 min-h-[54px] rounded-2xl border-2 text-base font-semibold text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#ECFDF3] border-[#15803D] text-[#14532D]'
                        : 'bg-white border-[#DCE7E0] text-[#0F1F17] hover:bg-[#F7FAF8]'
                    }`}
                  >
                    {reason}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="simple-appeal-text" className="block text-base font-bold text-[#0F1F17]">
              Tafsilot (ixtiyoriy)
            </label>
            <textarea
              id="simple-appeal-text"
              rows={3}
              value={appealText}
              onChange={(e) => setAppealText(e.target.value)}
              placeholder="Masalan: bugun ertalab mashina ko‘chamizga kirmadi"
              className="w-full p-4 text-base bg-white border border-[#C9DDD0] rounded-2xl focus:outline-none focus:border-[#15803D]"
            />
          </div>

          <button
            type="submit"
            disabled={submittingAppeal}
            className="w-full min-h-[60px] text-lg font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-2xl cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            <Send className="w-5 h-5" aria-hidden="true" />
            <span>{submittingAppeal ? 'Yuborilmoqda...' : 'Murojaatni yuborish'}</span>
          </button>
        </form>

        {(myComplaints.length > 0 || myDisputes.length > 0) && (
          <section className="space-y-3">
            <h2 className="font-display text-xl font-bold text-[#0F1F17]">
              Yuborilgan murojaatlarim
            </h2>
            <div className="space-y-3">
              {myDisputes.map((dsp) => (
                <div
                  key={dsp.id}
                  className="bg-white border border-[#DCE7E0] rounded-2xl p-5 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-base font-bold text-[#0F1F17]">Xizmat bo‘yicha e’tiroz</p>
                    <span className="text-sm font-semibold text-amber-700">
                      {DISPUTE_STATUS_LABELS[dsp.status]}
                    </span>
                  </div>
                  <p className="text-base text-[#42584C]">{dsp.reason}</p>
                  {dsp.dispatcherResolutionNote && (
                    <p className="text-sm font-medium text-[#14532D] pt-1">
                      Javob: {dsp.dispatcherResolutionNote}
                    </p>
                  )}
                </div>
              ))}
              {myComplaints.map((cmp) => (
                <div
                  key={cmp.id}
                  className="bg-white border border-[#DCE7E0] rounded-2xl p-5 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-base font-bold text-[#0F1F17]">{cmp.category}</p>
                    <span className="text-sm font-semibold text-[#15803D]">
                      {COMPLAINT_STATUS_LABELS[cmp.status]}
                    </span>
                  </div>
                  <p className="text-base text-[#42584C]">{cmp.description}</p>
                  {cmp.resolutionNote && (
                    <p className="text-sm font-medium text-[#14532D] pt-1">
                      Javob: {cmp.resolutionNote}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  // =========================================================================
  // MAIN CITIZEN HOME SCREEN (3-SECOND FLOW)
  // =========================================================================
  return (
    <div className="space-y-6 sm:space-y-8">
      {/* 1. Primary Citizen Card: Name + Address + Next Date + Simple Status + Giant Action */}
      <section className="bg-white border border-[#DCE7E0] rounded-3xl p-6 sm:p-8 lg:p-10 shadow-xs">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
          {/* Left: Resident Name, Simple Address, Next Date, Simple Status */}
          <div className="lg:col-span-6 space-y-5">
            <div className="space-y-1.5">
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0F1F17] leading-tight">
                {household.ownerName}
              </h1>
              <p className="text-lg text-[#42584C] flex items-start gap-2">
                <MapPin className="w-5 h-5 text-[#15803D] shrink-0 mt-1" aria-hidden="true" />
                <span>{fullAddress}</span>
              </p>
            </div>

            <div className="pt-4 border-t border-[#E7F0EA] grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <p className="text-sm font-medium text-[#526B5D] flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
                  <span>Keyingi yig‘im kuni</span>
                </p>
                <p className="text-xl font-bold text-[#0F1F17]">{friendlyScheduleDate}</p>
                {mahalla?.scheduleDays && (
                  <p className="text-sm text-[#526B5D]">{mahalla.scheduleDays}</p>
                )}
              </div>

              <div className="space-y-1">
                <p className="text-sm font-medium text-[#526B5D]">Joriy holat</p>
                <p
                  className={`text-xl font-bold ${
                    opStatus.status === 'TasdiqlashKutilmoqda'
                      ? 'text-amber-700'
                      : opStatus.status === 'MashinaYolda' ||
                          opStatus.status === 'ChiqindiOlibKetildi' ||
                          opStatus.status === 'SorovQabulQilindi'
                        ? 'text-[#15803D]'
                        : 'text-[#0F1F17]'
                  }`}
                >
                  {opStatus.labelUz}
                </p>
                <p className="text-sm text-[#42584C] leading-snug">{opStatus.helperUz}</p>
              </div>
            </div>
          </div>

          {/* Right: Dominant One-Click Primary Action Zone */}
          <div className="lg:col-span-6 space-y-4">
            {/* Case A: Driver completed pickup -> Resident confirms with 2 big buttons */}
            {opStatus.needsConfirmation && opStatus.activeRequest ? (
              <div className="p-5 sm:p-6 rounded-2xl bg-[#FFFBEB] border border-amber-200 space-y-4">
                <div className="space-y-1">
                  <p className="text-xl font-bold text-[#0F1F17]">
                    Chiqindi olib ketildimi?
                  </p>
                  <p className="text-base text-[#42584C]">
                    Haydovchi yig‘imni yakunlaganini belgiladi. Iltimos, tasdiqlang.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={confirmBusyId === opStatus.activeRequest.id}
                    onClick={() => void handleConfirmYes(opStatus.activeRequest!.id)}
                    className="min-h-[64px] px-5 text-lg font-bold text-white bg-[#15803D] hover:bg-[#166534] active:scale-[0.99] rounded-2xl cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-transform"
                  >
                    <Check className="w-6 h-6" aria-hidden="true" />
                    <span>Ha, olib ketildi</span>
                  </button>

                  <button
                    type="button"
                    disabled={confirmBusyId === opStatus.activeRequest.id}
                    onClick={() => setShowNotCollectedBox((v) => !v)}
                    className="min-h-[64px] px-5 text-lg font-bold text-red-800 bg-white hover:bg-red-50 border-2 border-red-300 active:scale-[0.99] rounded-2xl cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-transform"
                  >
                    <X className="w-6 h-6" aria-hidden="true" />
                    <span>Yo‘q, olib ketilmadi</span>
                  </button>
                </div>

                {showNotCollectedBox && (
                  <div className="pt-3 border-t border-amber-200 space-y-3">
                    <label
                      htmlFor="not-collected-reason"
                      className="block text-sm font-semibold text-[#0F1F17]"
                    >
                      Qisqacha izoh (dispetcherga yuboriladi):
                    </label>
                    <input
                      id="not-collected-reason"
                      type="text"
                      value={notCollectedReason}
                      onChange={(e) => setNotCollectedReason(e.target.value)}
                      className="w-full min-h-[48px] px-4 text-base bg-white border border-amber-300 rounded-xl focus:outline-none focus:border-red-600"
                    />
                    <button
                      type="button"
                      disabled={confirmBusyId === opStatus.activeRequest.id}
                      onClick={() => void handleConfirmNoSubmit(opStatus.activeRequest!.id)}
                      className="w-full min-h-[52px] text-base font-bold text-white bg-red-700 hover:bg-red-800 rounded-xl cursor-pointer disabled:opacity-50"
                    >
                      Dispetcherga xabar berish
                    </button>
                  </div>
                )}
              </div>
            ) : opStatus.status === 'MashinaYolda' ? (
              /* Case B: Truck is genuinely on an active Jarayonda route for this household */
              <div className="p-6 rounded-2xl bg-[#ECFDF3] border border-[#BBF7D0] space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#15803D] text-white flex items-center justify-center shrink-0">
                    <Truck className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xl font-bold text-[#14532D]">Mashina yo‘lda</p>
                    <p className="text-base text-[#374B40]">
                      {activeRouteVehicle?.plateNumber ?? 'Chiqindi mashinasi'}
                      {activeRouteDriver ? ` · ${activeRouteDriver.fullName}` : ''}
                    </p>
                  </div>
                </div>
                <p className="text-base text-[#14532D]">{opStatus.helperUz}</p>
                <button
                  type="button"
                  onClick={() => setScreen('truck')}
                  className="w-full min-h-[52px] text-base font-bold text-[#14532D] bg-white hover:bg-[#F7FAF8] border border-[#BBF7D0] rounded-xl cursor-pointer"
                >
                  Batafsil ko‘rish
                </button>
              </div>
            ) : opStatus.status === 'SorovQabulQilindi' && opStatus.activeRequest ? (
              /* Case C: Request sent -> Prevent duplicate, show optional simple 3-button quantity picker */
              <div className="p-5 sm:p-6 rounded-2xl bg-[#ECFDF3] border border-[#BBF7D0] space-y-4">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="w-8 h-8 text-[#15803D] shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xl font-bold text-[#14532D]">So‘rov qabul qilindi</p>
                    <p className="text-sm sm:text-base text-[#374B40]">
                      Dispetcher xabardor qilindi. Qayta bosish shart emas.
                    </p>
                  </div>
                </div>

                {opStatus.activeRequest.status === 'Kutilmoqda' && (
                  <div className="pt-3 border-t border-[#BBF7D0] space-y-2.5">
                    <p className="text-sm sm:text-base font-semibold text-[#14532D]">
                      Chiqindi hajmi qancha? (ixtiyoriy)
                    </p>
                    <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
                      {HOUSEHOLD_QUANTITY_OPTIONS.map((opt) => {
                        const selected = currentSelectedCategory === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={updatingQty}
                            onClick={() => void handleSelectQuantityCategory(opt.id)}
                            className={`min-h-[68px] px-1.5 sm:px-2.5 py-2.5 rounded-xl border-2 text-center transition-colors cursor-pointer disabled:opacity-60 ${
                              selected
                                ? 'bg-[#15803D] border-[#15803D] text-white'
                                : 'bg-white border-[#C9DDD0] text-[#0F1F17] hover:border-[#15803D]'
                            }`}
                          >
                            <span className="block text-[15px] sm:text-lg font-bold leading-tight">
                              {opt.labelUz}
                            </span>
                            <span
                              className={`block text-[11px] sm:text-xs leading-snug mt-1 ${
                                selected ? 'text-emerald-100' : 'text-[#526B5D]'
                              }`}
                            >
                              {opt.hintUz}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Case D: Ready to notify with ONE large green button */
              <div className="space-y-3">
                <button
                  type="button"
                  disabled={submittingReady}
                  onClick={() => void handleOneClickReady()}
                  className="w-full min-h-[76px] px-6 py-4 text-xl sm:text-2xl font-extrabold text-white bg-[#15803D] hover:bg-[#166534] active:scale-[0.99] rounded-2xl shadow-sm cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-3 transition-transform"
                >
                  <CheckCircle2 className="w-7 h-7 shrink-0" aria-hidden="true" />
                  <span>{submittingReady ? 'Yuborilmoqda...' : 'Chiqindim tayyor'}</span>
                </button>
                <p className="text-sm sm:text-base text-center text-[#42584C]">
                  Bir marta bosing — dispetcherga darhol xabar boradi.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. Four Simple Secondary Feature Cards */}
      <section aria-label="Qo‘shimcha xizmatlar" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => setScreen('truck')}
          className="bg-white hover:bg-[#F3FAF6] border border-[#DCE7E0] rounded-2xl p-5 sm:p-6 min-h-[112px] flex items-center justify-between gap-4 text-left cursor-pointer transition-colors"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-[#ECFDF3] text-[#15803D] flex items-center justify-center shrink-0">
              <Truck className="w-7 h-7" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold text-[#0F1F17]">Mashina qayerda?</h2>
              <p className="text-sm sm:text-base text-[#42584C] mt-0.5 truncate">
                {opStatus.activeRoute
                  ? 'Mashina hozir ko‘changizda'
                  : 'Hozirgi xizmat holatini ko‘rish'}
              </p>
            </div>
          </div>
          <ChevronRight className="w-6 h-6 text-[#526B5D] shrink-0" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setScreen('special')}
          className="bg-white hover:bg-[#F3FAF6] border border-[#DCE7E0] rounded-2xl p-5 sm:p-6 min-h-[112px] flex items-center justify-between gap-4 text-left cursor-pointer transition-colors"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-[#ECFDF3] text-[#15803D] flex items-center justify-center shrink-0">
              <PackagePlus className="w-7 h-7" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold text-[#0F1F17]">Maxsus chiqindi</h2>
              <p className="text-sm sm:text-base text-[#42584C] mt-0.5 truncate">
                Qurilish qoldig‘i va eski mebel
              </p>
            </div>
          </div>
          <ChevronRight className="w-6 h-6 text-[#526B5D] shrink-0" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setScreen('history')}
          className="bg-white hover:bg-[#F3FAF6] border border-[#DCE7E0] rounded-2xl p-5 sm:p-6 min-h-[112px] flex items-center justify-between gap-4 text-left cursor-pointer transition-colors"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-[#ECFDF3] text-[#15803D] flex items-center justify-center shrink-0">
              <History className="w-7 h-7" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold text-[#0F1F17]">Xizmatlar tarixi</h2>
              <p className="text-sm sm:text-base text-[#42584C] mt-0.5 truncate">
                {myRequests.length > 0
                  ? `${myRequests.length} ta so‘rov va xabarlar`
                  : 'So‘rovlar va xabarlar ro‘yxati'}
              </p>
            </div>
          </div>
          <ChevronRight className="w-6 h-6 text-[#526B5D] shrink-0" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setScreen('appeal')}
          className="bg-white hover:bg-[#F3FAF6] border border-[#DCE7E0] rounded-2xl p-5 sm:p-6 min-h-[112px] flex items-center justify-between gap-4 text-left cursor-pointer transition-colors"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-[#ECFDF3] text-[#15803D] flex items-center justify-center shrink-0">
              <MessageSquare className="w-7 h-7" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold text-[#0F1F17]">Murojaat yuborish</h2>
              <p className="text-sm sm:text-base text-[#42584C] mt-0.5 truncate">
                Savol, taklif yoki e’tiroz bildirish
              </p>
            </div>
          </div>
          <ChevronRight className="w-6 h-6 text-[#526B5D] shrink-0" aria-hidden="true" />
        </button>
      </section>

      {/* 3. Expandable Secondary Section: QR, Household ID, Legal Compliance, AI Photo, Voice, Demo Switcher */}
      <section className="bg-white border border-[#DCE7E0] rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setAdvancedOpen((v) => !v)}
          aria-expanded={advancedOpen}
          className="w-full px-5 sm:px-6 min-h-[60px] flex items-center justify-between gap-4 text-left hover:bg-[#F7FAF8] cursor-pointer transition-colors"
        >
          <span className="text-base font-semibold text-[#374B40]">
            Qo‘shimcha imkoniyatlar va sozlamalar (QR kod, ovozli yordamchi, rasm tahlili)
          </span>
          {advancedOpen ? (
            <ChevronUp className="w-5 h-5 text-[#526B5D] shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-5 h-5 text-[#526B5D] shrink-0" aria-hidden="true" />
          )}
        </button>

        {advancedOpen && (
          <div className="px-5 sm:px-6 pb-6 pt-4 border-t border-[#E7F0EA] space-y-6">
            {/* Demo Household Switcher */}
            <div className="space-y-3">
              <h3 className="font-display text-base font-bold text-[#0F1F17]">
                Boshqa xonadonni tanlash (DEMO)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="adv-street-select" className="block text-sm text-[#42584C] mb-1">
                    Ko‘cha
                  </label>
                  <select
                    id="adv-street-select"
                    value={selectedStreetId}
                    onChange={(e) => handleStreetChange(e.target.value)}
                    className="w-full min-h-[46px] px-3 text-base bg-white border border-[#C9DDD0] rounded-xl"
                  >
                    {state.streets.map((s) => {
                      const m = state.mahallas.find((mm) => mm.id === s.mahallaId);
                      return (
                        <option key={s.id} value={s.id}>
                          {s.name} ({m?.name})
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div>
                  <label htmlFor="adv-hh-select" className="block text-sm text-[#42584C] mb-1">
                    Xonadon ({streetHouseholds.length} ta)
                  </label>
                  <select
                    id="adv-hh-select"
                    value={household.id}
                    onChange={(e) => setSelectedHouseholdId(e.target.value)}
                    className="w-full min-h-[46px] px-3 text-base bg-white border border-[#C9DDD0] rounded-xl"
                  >
                    {streetHouseholds.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.houseNumber}-uy — {h.ownerName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Household QR Code & Legal Compliance Info */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-5 border-t border-[#E7F0EA]">
              <div className="space-y-3">
                <h3 className="font-display text-base font-bold text-[#0F1F17] flex items-center gap-2">
                  <QrCode className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
                  <span>Xonadon QR kodi va ma’lumotlari</span>
                </h3>
                <div className="flex items-center gap-4">
                  {qrDataUrl && (
                    <img
                      src={qrDataUrl}
                      alt="Xonadon QR kodi"
                      className="w-28 h-28 rounded-xl border border-[#DCE7E0] bg-white p-1.5 shrink-0"
                    />
                  )}
                  <div className="text-sm text-[#374B40] space-y-1">
                    <p>
                      Xonadon kodi: <span className="font-mono font-semibold">{household.code}</span>
                    </p>
                    <p>
                      QR belgisi:{' '}
                      <span className="font-mono font-semibold text-[#14532D]">
                        {household.qrToken}
                      </span>
                    </p>
                    <p>Telefon: {household.phone}</p>
                  </div>
                </div>
              </div>

              {legalInfo && (
                <div className="space-y-2">
                  <h3 className="font-display text-base font-bold text-[#0F1F17]">
                    Qonuniy xizmat muddati (VMQ 95 / 648)
                  </h3>
                  <p className="text-sm text-[#42584C]">
                    Toifa: <strong>{SERVICE_CATEGORY_LABELS[legalInfo.category]}</strong> · Majburiy
                    davriylik: har <strong>{legalInfo.effectiveIntervalDays} kunda</strong>
                  </p>
                  <p
                    className={`text-sm font-semibold ${
                      legalInfo.isOverdue ? 'text-red-700' : 'text-[#15803D]'
                    }`}
                  >
                    {legalInfo.countdownText}
                  </p>
                </div>
              )}
            </div>

            {/* AI Photo Recognition + Uzbek Voice Assistant */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-5 border-t border-[#E7F0EA]">
              {/* Photo AI */}
              <div className="space-y-3">
                <h3 className="font-display text-base font-bold text-[#0F1F17] flex items-center gap-2">
                  <Camera className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
                  <span>Surat orqali chiqindi turini aniqlash</span>
                </h3>
                <label className="inline-flex items-center gap-2 px-4 min-h-[46px] text-sm font-semibold text-[#14532D] bg-[#ECFDF3] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-xl cursor-pointer">
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>Surat yuklash</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhotoFileChange}
                    className="sr-only"
                  />
                </label>

                {photoPreviewUrl && (
                  <div className="space-y-2.5">
                    <img
                      src={photoPreviewUrl}
                      alt="Yuklangan chiqindi surati"
                      className="w-full max-h-44 object-cover rounded-xl border border-[#DCE7E0]"
                    />
                    <button
                      type="button"
                      disabled={classifyingPhoto}
                      onClick={() => void handleClassifyPhoto()}
                      className="px-4 min-h-[44px] text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-xl cursor-pointer disabled:opacity-50"
                    >
                      {classifyingPhoto ? 'Tahlil qilinmoqda...' : 'Turini aniqlash'}
                    </button>
                  </div>
                )}

                {classification && (
                  <div className="p-3.5 rounded-xl bg-[#F7FAF8] border border-[#DCE7E0] space-y-2 text-sm">
                    <p className="font-semibold text-[#0F1F17]">
                      Aniqlangan tur: {WASTE_IMAGE_CATEGORY_LABELS[correctedCategory]}
                    </p>
                    <p className="text-[#42584C]">{classification.reasoningUz}</p>
                    <button
                      type="button"
                      onClick={handleApplyClassification}
                      className="px-4 min-h-[44px] text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-xl cursor-pointer"
                    >
                      Shu tur bo‘yicha so‘rov yuborish
                    </button>
                  </div>
                )}
              </div>

              {/* Voice Assistant */}
              <div className="space-y-3">
                <h3 className="font-display text-base font-bold text-[#0F1F17] flex items-center gap-2">
                  <Mic className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
                  <span>Ovozli yordamchi</span>
                </h3>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={toggleSpeechRecognition}
                    className={`inline-flex items-center gap-2 px-4 min-h-[46px] text-sm font-semibold rounded-xl cursor-pointer ${
                      isListening
                        ? 'bg-red-600 text-white'
                        : 'bg-[#ECFDF3] text-[#14532D] border border-[#BBF7D0]'
                    }`}
                  >
                    {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    <span>{isListening ? 'To‘xtatish' : 'Gapirish'}</span>
                  </button>
                  <label className="inline-flex items-center gap-2 px-4 min-h-[46px] text-sm font-semibold text-[#374B40] bg-[#F7FAF8] border border-[#DCE7E0] rounded-xl cursor-pointer">
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    <span>Ovoz fayli</span>
                    <input
                      type="file"
                      accept="audio/*"
                      onChange={handleAudioUpload}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={voiceText}
                    onChange={(e) => setVoiceText(e.target.value)}
                    placeholder="Masalan: chiqindim tayyor, olib keting"
                    className="flex-1 min-h-[46px] px-3.5 text-sm bg-white border border-[#C9DDD0] rounded-xl"
                  />
                  <button
                    type="button"
                    disabled={parsingVoice}
                    onClick={() => void handleParseVoiceText()}
                    className="px-4 min-h-[46px] text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    {parsingVoice ? '...' : 'Tahlil'}
                  </button>
                </div>

                {voiceDraft && (
                  <div className="p-3.5 rounded-xl bg-[#ECFDF3] border border-[#BBF7D0] space-y-2 text-sm">
                    <p className="font-semibold text-[#14532D]">{voiceDraft.notesUz}</p>
                    <button
                      type="button"
                      disabled={submittingDraft}
                      onClick={() => void handleConfirmVoiceDraft()}
                      className="px-4 min-h-[44px] text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-xl cursor-pointer disabled:opacity-50"
                    >
                      {submittingDraft ? 'Yuborilmoqda...' : 'Tasdiqlash va yuborish'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
