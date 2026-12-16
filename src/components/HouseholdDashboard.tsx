import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  Bell,
  Calendar,
  Camera,
  CheckCircle2,
  MessageSquareWarning,
  Mic,
  MicOff,
  PackagePlus,
  QrCode,
  Send,
  Upload,
} from 'lucide-react';
import type {
  AppState,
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
import { api, type StateEnvelope } from '../lib/api';
import {
  COMPLAINT_STATUS_LABELS,
  DATA_SOURCE_LABELS,
  DISPUTE_STATUS_LABELS,
  REQUEST_STATUS_LABELS,
  SPECIAL_STATUS_LABELS,
  WASTE_IMAGE_CATEGORY_LABELS,
  formatDateTime,
  formatKg,
  formatUzs,
  statusTone,
} from '../lib/format';

interface HouseholdDashboardProps {
  state: AppState;
  onSync: (env: StateEnvelope, message?: string) => void;
  onError: (msg: string) => void;
}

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

const QUANTITY_PRESETS = [
  { label: '1–2 qop (35 kg)', kg: 35 },
  { label: '3–4 qop (65 kg)', kg: 65 },
  { label: 'Katta hajm (95 kg)', kg: 95 },
  { label: 'Hovli tozalash (140 kg)', kg: 140 },
];

export function HouseholdDashboard({ state, onSync, onError }: HouseholdDashboardProps) {
  const [selectedStreetId, setSelectedStreetId] = useState<string>(state.streets[0]?.id ?? '');
  const [selectedHouseholdId, setSelectedHouseholdId] = useState<string>('hh-str-bunyodkor-001');
  const [activeTab, setActiveTab] = useState<
    'requests' | 'ai-tools' | 'qr' | 'special' | 'complaints'
  >('requests');

  // Request form
  const [quantityLabel, setQuantityLabel] = useState(QUANTITY_PRESETS[1].label);
  const [estimatedKg, setEstimatedKg] = useState<number>(65);
  const [notes, setNotes] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);

  // Special waste form
  const [specialType, setSpecialType] = useState<SpecialWasteType>('Qurilish');
  const [specialKg, setSpecialKg] = useState<number>(950);
  const [specialDesc, setSpecialDesc] = useState('');
  const [submittingSpecial, setSubmittingSpecial] = useState(false);

  // Complaint form
  const [complaintCategory, setComplaintCategory] = useState('Grafikdan kechikish');
  const [complaintDesc, setComplaintDesc] = useState('');
  const [submittingComplaint, setSubmittingComplaint] = useState(false);

  // QR code data URL
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // AI Waste Image Classification state
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [photoMimeType, setPhotoMimeType] = useState<string>('image/jpeg');
  const [classifyingPhoto, setClassifyingPhoto] = useState(false);
  const [classification, setClassification] = useState<WasteClassificationResult | null>(null);
  const [correctedCategory, setCorrectedCategory] = useState<WasteImageCategory>('Maishiy');

  // Uzbek Voice Assistant state
  const [voiceText, setVoiceText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [parsingVoice, setParsingVoice] = useState(false);
  const [voiceDraft, setVoiceDraft] = useState<VoiceDraft | null>(null);
  const [submittingDraft, setSubmittingDraft] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [disputeTargetReqId, setDisputeTargetReqId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState('');

  // Keep selectedStreetId in sync when switching territory (e.g., Toshkent <-> Jizzax)
  useEffect(() => {
    if (!state.streets.some((s) => s.id === selectedStreetId) && state.streets[0]) {
      setSelectedStreetId(state.streets[0].id);
      const firstHh = state.households.find((h) => h.streetId === state.streets[0].id);
      if (firstHh) setSelectedHouseholdId(firstHh.id);
    }
  }, [state.streets, state.households, selectedStreetId]);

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

  // Generate real scannable QR code for the selected household's non-sensitive token
  useEffect(() => {
    if (!household?.qrToken) {
      setQrDataUrl('');
      return;
    }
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
  }, [household?.qrToken]);

  const legalInfo = useMemo(() => {
    if (!household) return null;
    const category = household.serviceCategory ?? mahalla?.defaultServiceCategory ?? 'shahar_xonadon';
    const localInterval = household.localScheduleIntervalDays ?? mahalla?.localScheduleIntervalDays ?? null;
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
      hoursRemaining,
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

  const handleOpenDispute = async (reqId: string) => {
    if (!household || disputeReason.trim().length < 5) {
      onError('E’tiroz sababini kamida 5 ta belgi bilan kiriting.');
      return;
    }
    setBusyId(reqId);
    try {
      const env = await api.createDispute({
        householdId: household.id,
        requestId: reqId,
        reason: disputeReason.trim(),
      });
      setDisputeTargetReqId(null);
      setDisputeReason('');
      onSync(env, 'Xizmat e’tirozingiz (nizo) dispetcherga yuborildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'E’tiroz yuborishda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const handleStreetChange = (streetId: string) => {
    setSelectedStreetId(streetId);
    const first = state.households.find((h) => h.streetId === streetId);
    if (first) setSelectedHouseholdId(first.id);
  };

  const handleSubmitRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!household) return;
    setSubmittingReq(true);
    try {
      const env = await api.createRequest({
        householdId: household.id,
        estimatedKg,
        quantityLabel,
        notes,
      });
      setNotes('');
      onSync(
        env,
        `Chiqindi olib ketish so‘rovi (${estimatedKg} kg) yuborildi va AI dispetcherga uzatildi.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'So‘rov yuborishda xatolik');
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleConfirmCollection = async (requestId: string) => {
    setBusyId(requestId);
    try {
      const env = await api.confirmRequest(requestId);
      onSync(env, 'Chiqindi olib ketilgani tasdiqlandi. Administrator hisobotlari yangilandi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Tasdiqlashda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitSpecial = async (e: FormEvent) => {
    e.preventDefault();
    if (!household || !mahalla || !street) return;
    setSubmittingSpecial(true);
    try {
      const env = await api.createSpecialOrder({
        requesterType: 'Aholi',
        requesterId: household.id,
        requesterName: household.ownerName,
        address: `${mahalla.name}, ${street.name}, ${household.houseNumber}-uy`,
        mahallaId: mahalla.id,
        wasteType: specialType,
        description: specialDesc,
        estimatedKg: specialKg,
      });
      setSpecialDesc('');
      onSync(
        env,
        'Maxsus chiqindi buyurtmasi yuborildi. Narx taklifi dispetcher tomonidan tayyorlanadi.'
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Buyurtma yuborishda xatolik');
    } finally {
      setSubmittingSpecial(false);
    }
  };

  const handleAcceptSpecialQuote = async (orderId: string) => {
    setBusyId(orderId);
    try {
      const env = await api.acceptSpecialOrder(orderId);
      onSync(env, 'Narx taklifi qabul qilindi. Dispetcher mos maxsus texnikani tayinlaydi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Qabul qilishda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmSpecialOrder = async (orderId: string) => {
    setBusyId(orderId);
    try {
      const env = await api.confirmSpecialOrder(orderId);
      onSync(
        env,
        'Maxsus chiqindi yig‘imi mijoz tomonidan tasdiqlandi va analitikada qayd etildi.'
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Tasdiqlashda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitComplaint = async (e: FormEvent) => {
    e.preventDefault();
    if (!household) return;
    setSubmittingComplaint(true);
    try {
      const env = await api.createComplaint({
        householdId: household.id,
        category: complaintCategory,
        description: complaintDesc,
      });
      setComplaintDesc('');
      onSync(env, 'Shikoyatingiz ro‘yxatga olindi va administratorga yuborildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Shikoyat yuborishda xatolik');
    } finally {
      setSubmittingComplaint(false);
    }
  };

  // AI Photo Upload & Classification
  const handlePhotoFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      onError('Faqat JPEG, PNG yoki WebP formatdagi rasmlarni yuklash mumkin.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      onError('Fotosurat hajmi 4 MB dan oshmasligi kerak.');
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
      onError(err instanceof Error ? err.message : 'Suratni tasniflashda xatolik');
    } finally {
      setClassifyingPhoto(false);
    }
  };

  const handleApplyClassification = () => {
    if (correctedCategory === 'Qurilish' || correctedCategory === 'YirikGabarit') {
      setSpecialType(correctedCategory);
      setSpecialDesc(
        `AI foto tasniflash (${WASTE_IMAGE_CATEGORY_LABELS[correctedCategory]}): ${
          classification?.reasoningUz ?? 'Maxsus texnika talab etiladi.'
        }`
      );
      setActiveTab('special');
    } else {
      setNotes(
        `AI foto tasniflash (${WASTE_IMAGE_CATEGORY_LABELS[correctedCategory]}): ${
          classification?.reasoningUz ?? ''
        }`
      );
      setActiveTab('requests');
    }
  };

  // Uzbek Voice Assistant: Web Speech API + Audio Upload + Text Fallback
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
      onError(
        'Ushbu brauzerda ovozli yozib olish qo‘llab-quvvatlanmaydi. Audio fayl yuklang yoki matn kiriting.'
      );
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
      rec.onerror = () => {
        setIsListening(false);
      };
      rec.onend = () => {
        setIsListening(false);
      };
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
      onError('Mikrofonga kirishda xatolik yuz berdi. Matn yoki audio fayl orqali davom eting.');
    }
  };

  const handleAudioUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      onError('Audio fayl hajmi 4 MB dan oshmasligi kerak.');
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
        onError(err instanceof Error ? err.message : 'Audioni tahlil qilishda xatolik');
      } finally {
        setParsingVoice(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleParseVoiceText = async () => {
    if (voiceText.trim().length < 3) {
      onError('Tahlil qilish uchun kamida 3 ta belgidan iborat o‘zbekcha matn kiriting.');
      return;
    }
    setParsingVoice(true);
    try {
      const res = await api.parseVoiceRequest({ transcriptText: voiceText.trim() });
      setVoiceDraft(res.draft);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Ovozli buyruqni tahlil qilishda xatolik');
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
        onSync(env, 'Ovozli yordamchi orqali maxsus chiqindi buyurtmasi tasdiqlanib yuborildi.');
      } else if (voiceDraft.intent === 'shikoyat') {
        const env = await api.createComplaint({
          householdId: household.id,
          category: voiceDraft.complaintCategory || 'Grafikdan kechikish',
          description: voiceDraft.notesUz || voiceDraft.transcriptUz,
        });
        setVoiceDraft(null);
        setVoiceText('');
        onSync(env, 'Ovozli yordamchi orqali shikoyatingiz tasdiqlanib ro‘yxatga olindi.');
      } else {
        const kg = Math.min(2000, Math.max(10, voiceDraft.estimatedKg || 55));
        const env = await api.createRequest({
          householdId: household.id,
          estimatedKg: kg,
          quantityLabel: `Ovozli so‘rov (${kg} kg)`,
          notes: voiceDraft.notesUz || voiceDraft.transcriptUz,
        });
        setVoiceDraft(null);
        setVoiceText('');
        onSync(env, `Ovozli yordamchi orqali chiqindi so‘rovi (${kg} kg) tasdiqlanib yuborildi.`);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Tasdiqlangan loyihani yuborishda xatolik');
    } finally {
      setSubmittingDraft(false);
    }
  };

  if (!household) return null;

  const waitingConfirmCount = myRequests.filter((r) => r.status === 'YigibOlingan').length;

  return (
    <div className="space-y-6">
      {/* Header + Household Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#DCE7E0]">
        <div>
          <p className="text-xs font-medium text-[#15803D] mb-1">
            Aholi kabineti · {mahalla?.name} · {street?.name}, {household.houseNumber}-uy
          </p>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
            {household.ownerName}
          </h1>
          <p className="text-sm text-[#42584C] mt-1">
            Xonadon kodi: <span className="font-mono font-medium">{household.code}</span> · QR:{' '}
            <span className="font-mono font-medium text-[#14532D]">{household.qrToken}</span> · Tel:{' '}
            {household.phone}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3 max-w-full">
          <div className="w-full sm:w-auto min-w-0">
            <label htmlFor="hh-street-select" className="block text-xs font-medium text-[#42584C] mb-1">
              Ko‘chani tanlash
            </label>
            <select
              id="hh-street-select"
              value={selectedStreetId}
              onChange={(e) => handleStreetChange(e.target.value)}
              className="h-10 w-full sm:w-auto max-w-full px-3 text-sm bg-white border border-[#C9DDD0] rounded-lg focus:outline-none focus:border-[#15803D]"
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

          <div className="w-full sm:w-auto min-w-0">
            <label htmlFor="hh-select" className="block text-xs font-medium text-[#42584C] mb-1">
              Xonadon ({streetHouseholds.length} ta)
            </label>
            <select
              id="hh-select"
              value={household.id}
              onChange={(e) => setSelectedHouseholdId(e.target.value)}
              className="h-10 w-full sm:w-auto max-w-full px-3 text-sm bg-white border border-[#C9DDD0] rounded-lg focus:outline-none focus:border-[#15803D]"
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

      {/* Household KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#526B5D] mb-1">
            <span>Mahalla jadvali</span>
            <Calendar className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
          </div>
          <p className="font-display font-bold text-base text-[#0F1F17]">{mahalla?.scheduleDays}</p>
          <p className="text-xs text-[#42584C] mt-1 tabular-nums">
            Navbatdagi sana: {household.nextScheduledDate}
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <div className="text-xs text-[#526B5D] mb-1">Qonuniy muddat (VMQ 95 / 648)</div>
          <p className="font-mono font-semibold text-base text-[#0F1F17] tabular-nums">
            {formatDateTime(legalInfo?.effectiveDeadlineIso ?? household.mandatoryDeadline)}
          </p>
          <p
            className={`text-xs mt-1 font-medium tabular-nums ${
              legalInfo?.isOverdue ? 'text-red-700' : 'text-[#15803D]'
            }`}
          >
            {legalInfo?.countdownText} · Har {legalInfo?.effectiveIntervalDays} kunda
            {legalInfo?.usesStricterLocalSchedule ? ' (mahalliy tezlashtirilgan)' : ''}
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#526B5D] mb-1">
            <span>Tasdiqlash kutilmoqda</span>
            <CheckCircle2 className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
          </div>
          <p className="font-display font-bold text-2xl text-[#15803D] tabular-nums">
            {waitingConfirmCount}
          </p>
          <p className="text-xs text-[#42584C] mt-1">
            Jami so‘rovlar: {myRequests.length} ta
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#526B5D] mb-1">
            <span>Oxirgi tasdiqlangan yig‘im</span>
            <Bell className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
          </div>
          <p className="font-mono text-sm font-semibold text-[#0F1F17] tabular-nums">
            {formatDateTime(household.lastConfirmedAt ?? household.lastCollectedAt)}
          </p>
          <p className="text-xs text-[#42584C] mt-1">
            Bildirishnomalar: {myNotifications.length} ta
          </p>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EEF5F0] rounded-lg border border-[#DCE7E0] w-fit max-w-full">
        <button
          type="button"
          onClick={() => setActiveTab('requests')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'requests'
              ? 'bg-white text-[#14532D] shadow-xs'
              : 'text-[#42584C] hover:text-[#0F1F17]'
          }`}
        >
          Chiqindi so‘rovlari
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ai-tools')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'ai-tools'
              ? 'bg-white text-[#14532D] shadow-xs'
              : 'text-[#42584C] hover:text-[#0F1F17]'
          }`}
        >
          AI foto va ovozli yordamchi
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('qr')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'qr'
              ? 'bg-white text-[#14532D] shadow-xs'
              : 'text-[#42584C] hover:text-[#0F1F17]'
          }`}
        >
          Xonadon QR kodi
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('special')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'special'
              ? 'bg-white text-[#14532D] shadow-xs'
              : 'text-[#42584C] hover:text-[#0F1F17]'
          }`}
        >
          Maxsus chiqindi ({mySpecialOrders.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('complaints')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'complaints'
              ? 'bg-white text-[#14532D] shadow-xs'
              : 'text-[#42584C] hover:text-[#0F1F17]'
          }`}
        >
          Shikoyatlar ({myComplaints.length})
        </button>
      </div>

      {activeTab === 'requests' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Submit Collection Request Form */}
          <section className="lg:col-span-5 bg-white border border-[#DCE7E0] rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-[#0F1F17] mb-1">
              Yangi chiqindi olib ketish so‘rovi
            </h2>
            <p className="text-xs text-[#42584C] mb-5">
              Taxminiy hajmni tanlang — so‘rov darhol AI dispetcher rejalashtirish navbatiga tushadi.
            </p>

            <form onSubmit={handleSubmitRequest} className="space-y-4">
              <div>
                <span className="block text-xs font-medium text-[#374B40] mb-2">
                  Tezkor hajm tanlovi
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {QUANTITY_PRESETS.map((preset) => {
                    const active = quantityLabel === preset.label;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setQuantityLabel(preset.label);
                          setEstimatedKg(preset.kg);
                        }}
                        className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#ECFDF3] border-[#15803D] text-[#14532D]'
                            : 'bg-white border-[#DCE7E0] text-[#374B40] hover:bg-[#F7FAF8]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="req-kg" className="block text-xs font-medium text-[#374B40] mb-1">
                  Taxminiy vazn (kg)
                </label>
                <input
                  id="req-kg"
                  type="number"
                  min={5}
                  max={2000}
                  required
                  value={estimatedKg}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setEstimatedKg(v);
                    setQuantityLabel(`Maxsus hajm (${v} kg)`);
                  }}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums border border-[#C9DDD0] rounded-lg focus:outline-none focus:border-[#15803D]"
                />
              </div>

              <div>
                <label htmlFor="req-notes" className="block text-xs font-medium text-[#374B40] mb-1">
                  Izoh (darvoza, qoplar soni yoki qulay vaqt)
                </label>
                <textarea
                  id="req-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Masalan: Darvoza oldida 4 ta yopiq qopda tayyor..."
                  className="w-full p-3 text-sm border border-[#C9DDD0] rounded-lg focus:outline-none focus:border-[#15803D]"
                />
              </div>

              <button
                type="submit"
                disabled={submittingReq}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>{submittingReq ? 'Yuborilmoqda...' : 'So‘rov yuborish'}</span>
              </button>
            </form>
          </section>

          {/* My Requests + Notifications */}
          <div className="lg:col-span-7 space-y-6">
            <section className="bg-white border border-[#DCE7E0] rounded-xl p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-lg font-bold text-[#0F1F17]">
                  Mening so‘rovlarim
                </h2>
                <span className="text-xs text-[#526B5D] tabular-nums">
                  Jami {myRequests.length} ta
                </span>
              </div>

              {myRequests.length === 0 ? (
                <p className="text-sm text-[#526B5D] py-6 text-center border border-dashed border-[#DCE7E0] rounded-lg">
                  Ushbu xonadon uchun faol so‘rovlar hali yo‘q. Chapdagi forma orqali birinchi
                  so‘rovni yuboring.
                </p>
              ) : (
                <div className="divide-y divide-[#E7F0EA]">
                  {myRequests.map((req) => {
                    const assignedRoute = req.assignedRouteId
                      ? state.routes.find((r) => r.id === req.assignedRouteId)
                      : undefined;
                    const stageIndex =
                      req.status === 'Tasdiqlangan'
                        ? 6
                        : req.status === 'YigibOlingan'
                          ? 4
                          : assignedRoute?.status === 'Jarayonda'
                            ? 3
                            : req.status === 'Rejalashtirilgan'
                              ? 2
                              : 1;
                    const lifecycleSteps = [
                      'So‘rov',
                      'AI tahlil',
                      'Tasdiq',
                      'Haydovchi',
                      'Yig‘im',
                      'Aholi tasdig‘i',
                      'Hisobot',
                    ];
                    const linkedDispute = myDisputes.find((d) => d.requestId === req.id);

                    return (
                      <div key={req.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                              <span className="font-semibold text-[#0F1F17] tabular-nums">
                                {formatKg(req.actualCollectedKg ?? req.estimatedKg)}
                              </span>
                              <span className="text-[#9AB0A3]" aria-hidden="true">·</span>
                              <span className={statusTone(req.status)}>
                                {REQUEST_STATUS_LABELS[req.status]}
                              </span>
                              <span className="text-[#9AB0A3]" aria-hidden="true">·</span>
                              <span className="text-xs text-[#526B5D]">
                                {DATA_SOURCE_LABELS[req.measurementSource ?? req.source]}
                              </span>
                            </div>
                            <p className="text-xs text-[#42584C]">
                              {req.quantityLabel} {req.notes ? `— ${req.notes}` : ''}
                            </p>
                            <p className="text-xs text-[#526B5D] font-mono tabular-nums">
                              Majburiy muddat: {formatDateTime(req.mandatoryDeadline)}
                              {req.actualCollectedKg
                                ? ` · Kiritilgan vazn: ${formatKg(req.actualCollectedKg)}`
                                : ''}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {req.status === 'YigibOlingan' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleConfirmCollection(req.id)}
                                  disabled={busyId === req.id}
                                  className="px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                                >
                                  {busyId === req.id ? 'Tasdiqlanmoqda...' : 'Olib ketilganini tasdiqlash'}
                                </button>
                                {!linkedDispute && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDisputeTargetReqId((prev) => (prev === req.id ? null : req.id))
                                    }
                                    className="px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg whitespace-nowrap cursor-pointer"
                                  >
                                    E’tiroz bildirish
                                  </button>
                                )}
                              </>
                            )}
                            {req.status === 'Tasdiqlangan' && (
                              <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
                                Tasdiqlangan · {formatDateTime(req.confirmedByResidentAt)}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* 7-step service lifecycle bar */}
                        <div className="flex flex-wrap items-center gap-1 text-[10px]">
                          {lifecycleSteps.map((stepName, idx) => (
                            <span
                              key={stepName}
                              className={`px-2 py-0.5 rounded border ${
                                idx <= stageIndex
                                  ? 'bg-[#ECFDF3] text-[#14532D] border-[#BBF7D0] font-semibold'
                                  : 'bg-[#F7FAF8] text-[#7A9184] border-[#E7F0EA]'
                              }`}
                            >
                              {idx + 1}. {stepName}
                            </span>
                          ))}
                        </div>

                        {linkedDispute && (
                          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950">
                            <strong>E’tiroz ({DISPUTE_STATUS_LABELS[linkedDispute.status]}):</strong>{' '}
                            {linkedDispute.reason}
                            {linkedDispute.dispatcherResolutionNote
                              ? ` — Dispetcher: ${linkedDispute.dispatcherResolutionNote}`
                              : ''}
                          </div>
                        )}

                        {disputeTargetReqId === req.id && (
                          <div className="p-3 rounded-lg bg-red-50/70 border border-red-200 flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              placeholder="Nima sababdan haydovchi tasdig‘iga qo‘shilmaysiz? (masalan, chiqindi olib ketilmagan)"
                              value={disputeReason}
                              onChange={(e) => setDisputeReason(e.target.value)}
                              className="flex-1 h-9 px-3 text-xs bg-white border border-red-200 rounded-lg"
                            />
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => void handleOpenDispute(req.id)}
                              className="px-3.5 h-9 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer whitespace-nowrap"
                            >
                              E’tirozni yuborish
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="bg-white border border-[#DCE7E0] rounded-xl p-6">
              <h2 className="font-display text-base font-bold text-[#0F1F17] mb-3">
                Xonadon bildirishnomalari (yaqinlashuv va yig‘im)
              </h2>
              {myNotifications.length === 0 ? (
                <p className="text-xs text-[#526B5D]">Yangi bildirishnomalar yo‘q.</p>
              ) : (
                <div className="divide-y divide-[#E7F0EA]">
                  {myNotifications.slice(0, 6).map((n) => (
                    <div key={n.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-[#0F1F17]">{n.title}</p>
                        <span className="text-[11px] font-mono text-[#526B5D] tabular-nums">
                          {formatDateTime(n.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-[#42584C] mt-0.5">{n.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {activeTab === 'ai-tools' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* AI Waste Image Classification */}
          <section className="lg:col-span-6 bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Camera className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-[#0F1F17]">
                AI chiqindi foto tasniflash
              </h2>
            </div>
            <p className="text-xs text-[#42584C]">
              Chiqindi suratini yuklang — Gemini uni maishiy, qurilish, yirik gabaritli yoki qayta
              ishlanadigan turga ajratadi. Qurilish va yirik gabaritli chiqindilar maxsus texnika
              buyurtmasiga yo‘naltiriladi.
            </p>

            <div className="space-y-3">
              <label className="flex items-center justify-center gap-2 px-4 py-3 border border-dashed border-[#9FC4AD] bg-[#F7FAF8] hover:bg-[#ECFDF3] rounded-lg text-xs font-semibold text-[#14532D] cursor-pointer">
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>Chiqindi suratini tanlash (JPEG, PNG, WebP · maks. 4 MB)</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoFileChange}
                  className="sr-only"
                />
              </label>

              {photoPreviewUrl && (
                <div className="space-y-3">
                  <img
                    src={photoPreviewUrl}
                    alt="Yuklangan chiqindi fotosurati"
                    className="w-full max-h-56 object-cover rounded-lg border border-[#DCE7E0]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleClassifyPhoto()}
                    disabled={classifyingPhoto}
                    className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {classifyingPhoto ? 'Gemini suratni tahlil qilmoqda...' : 'AI bilan tasniflash'}
                  </button>
                </div>
              )}

              {classification && (
                <div className="p-4 bg-[#F7FAF8] border border-[#DCE7E0] rounded-lg space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#14532D]">
                      {WASTE_IMAGE_CATEGORY_LABELS[classification.category]}
                    </span>
                    <span className="font-mono font-semibold text-[#374B40] tabular-nums">
                      Ishonch darajasi: {classification.confidencePercent}%
                    </span>
                  </div>
                  <p className="text-xs text-[#374B40]">{classification.reasoningUz}</p>
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2.5">
                    {classification.weightDisclaimerUz}
                  </p>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="corr-cat"
                      className="block text-xs font-medium text-[#374B40]"
                    >
                      Inson nazorati (toifani tuzatish mumkin):
                    </label>
                    <select
                      id="corr-cat"
                      value={correctedCategory}
                      onChange={(e) => setCorrectedCategory(e.target.value as WasteImageCategory)}
                      className="w-full h-9 px-3 text-xs bg-white border border-[#C9DDD0] rounded-lg"
                    >
                      {(Object.keys(WASTE_IMAGE_CATEGORY_LABELS) as WasteImageCategory[]).map(
                        (cat) => (
                          <option key={cat} value={cat}>
                            {WASTE_IMAGE_CATEGORY_LABELS[cat]}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={handleApplyClassification}
                    className="w-full py-2 px-3 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                  >
                    {correctedCategory === 'Qurilish' || correctedCategory === 'YirikGabarit'
                      ? 'Maxsus chiqindi buyurtmasiga yo‘naltirish'
                      : 'Maishiy chiqindi so‘roviga qo‘shish'}
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Uzbek Voice Assistant */}
          <section className="lg:col-span-6 bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Mic className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-[#0F1F17]">
                Ovozli yordamchi (O‘zbekcha)
              </h2>
            </div>
            <p className="text-xs text-[#42584C]">
              O‘zbek tilida ovozli gapiring, audio yuklang yoki matn yozing. Tizim so‘rov loyihasini
              tuzadi va faqat sizning aniq tasdig‘ingizdan so‘ng yuboradi.
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleSpeechRecognition}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                  isListening
                    ? 'bg-red-50 text-red-700 border-red-300'
                    : 'bg-[#ECFDF3] text-[#14532D] border-[#BBF7D0]'
                }`}
              >
                {isListening ? (
                  <>
                    <MicOff className="w-4 h-4" aria-hidden="true" />
                    <span>Yozib olishni to‘xtatish</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" aria-hidden="true" />
                    <span>O‘zbekcha gapirish</span>
                  </>
                )}
              </button>

              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#374B40] bg-[#F7FAF8] hover:bg-[#EEF5F0] border border-[#DCE7E0] rounded-lg cursor-pointer">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Audio fayl yuklash</span>
                <input
                  type="file"
                  accept="audio/*"
                  onChange={(e) => void handleAudioUpload(e)}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="space-y-2">
              <label htmlFor="voice-text-input" className="block text-xs font-medium text-[#374B40]">
                Ovozli matn (yoki matnli muqobil)
              </label>
              <textarea
                id="voice-text-input"
                rows={3}
                value={voiceText}
                onChange={(e) => setVoiceText(e.target.value)}
                placeholder="Masalan: Darvoza oldida 4 ta qop maishiy chiqindi tayyor, taxminan 70 kg, bugun olib ketishsin..."
                className="w-full p-3 text-sm border border-[#C9DDD0] rounded-lg focus:outline-none focus:border-[#15803D]"
              />
              <button
                type="button"
                onClick={() => void handleParseVoiceText()}
                disabled={parsingVoice}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
              >
                {parsingVoice ? 'Tahlil qilinmoqda...' : 'So‘rov loyihasini tayyorlash'}
              </button>
            </div>

            {voiceDraft && (
              <div className="p-4 bg-[#ECFDF3] border border-[#BBF7D0] rounded-lg space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#14532D]">
                    Tasdiqlash uchun tayyorlangan loyiha
                  </span>
                  <span className="font-mono text-[#374B40]">
                    Tahlilchi: {voiceDraft.provider}
                  </span>
                </div>
                <div className="text-xs text-[#374B40] space-y-1">
                  <p>
                    Yo‘nalish:{' '}
                    <strong>
                      {voiceDraft.intent === 'maxsus'
                        ? `Maxsus chiqindi (${voiceDraft.wasteType})`
                        : voiceDraft.intent === 'shikoyat'
                          ? `Shikoyat (${voiceDraft.complaintCategory})`
                          : 'Maishiy chiqindi so‘rovi'}
                    </strong>
                  </p>
                  <p className="font-mono tabular-nums">
                    Taxminiy vazn: <strong>{voiceDraft.estimatedKg} kg</strong>
                  </p>
                  <p>Matn: {voiceDraft.notesUz || voiceDraft.transcriptUz}</p>
                  {voiceDraft.warningUz && (
                    <p className="text-[11px] text-amber-800">{voiceDraft.warningUz}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleConfirmVoiceDraft()}
                    disabled={submittingDraft}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {submittingDraft ? 'Yuborilmoqda...' : 'Tasdiqlab yuborish'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setVoiceDraft(null)}
                    className="px-3.5 py-2 text-xs font-semibold text-[#374B40] bg-white border border-[#DCE7E0] rounded-lg cursor-pointer"
                  >
                    Bekor qilish
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'qr' && (
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-4 flex flex-col items-center justify-center p-4 bg-[#F7FAF8] border border-[#DCE7E0] rounded-xl space-y-2">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Xonadon QR kodi ${household.qrToken}`}
                className="w-44 h-44 rounded-lg bg-white p-2 border border-[#DCE7E0]"
              />
            ) : (
              <div className="w-44 h-44 flex items-center justify-center bg-white border border-[#DCE7E0] rounded-lg">
                <QrCode className="w-12 h-12 text-[#526B5D]" />
              </div>
            )}
            <span className="font-mono text-sm font-bold text-[#14532D] tracking-wide">
              {household.qrToken}
            </span>
          </div>

          <div className="md:col-span-8 space-y-3">
            <h2 className="font-display text-xl font-bold text-[#0F1F17]">
              Xonadon QR identifikatori
            </h2>
            <p className="text-sm text-[#42584C]">
              Ushbu QR kod darvoza yoki chiqindi qutisi oldiga yopishtirish uchun mo‘ljallangan.
              Vakolatli haydovchi QR kodni skanerlaganda yig‘im vaqti va reys raqami tizimda qayd
              etiladi.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-[#F7FAF8] rounded-lg border border-[#DCE7E0]">
                <span className="text-[#526B5D]">Toifa (VMQ 95 / 648)</span>
                <p className="font-semibold text-[#0F1F17] mt-0.5">
                  {SERVICE_CATEGORY_LABELS[household.serviceCategory ?? 'shahar_xonadon']}
                </p>
              </div>
              <div className="p-3 bg-[#F7FAF8] rounded-lg border border-[#DCE7E0]">
                <span className="text-[#526B5D]">Oxirgi QR skanerlash</span>
                <p className="font-mono font-semibold text-[#0F1F17] mt-0.5 tabular-nums">
                  {household.lastQrScannedAt
                    ? formatDateTime(household.lastQrScannedAt)
                    : 'Hali skanerlanmagan'}
                </p>
              </div>
            </div>
            <p className="text-xs text-[#374B40] bg-[#ECFDF3] border border-[#BBF7D0] rounded-lg p-3">
              Maxfiylik va nazorat kafolati: QR kod ichida shaxsiy ma’lumotlar (F.I.Sh., telefon
              raqami) saqlanmaydi. QR skanerlash faqat yig‘im faktini to‘ldiradi va hech qachon
              aholining yakuniy tasdig‘ini almashtirmaydi. QR kodsiz xonadonlar uchun qo‘lda qayd
              etish saqlanib qoladi.
            </p>
          </div>
        </section>
      )}

      {activeTab === 'special' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 bg-white border border-[#DCE7E0] rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-[#0F1F17] mb-1">
              Maxsus chiqindi buyurtmasi
            </h2>
            <p className="text-xs text-[#42584C] mb-5">
              Qurilish qoldiqlari yoki yirik gabaritli mebel/texnikalar uchun alohida KamAZ Maxsus
              texnika chaqiring.
            </p>
            <form onSubmit={handleSubmitSpecial} className="space-y-4">
              <div>
                <label htmlFor="ah-sp-type" className="block text-xs font-medium text-[#374B40] mb-1">
                  Chiqindi turi
                </label>
                <select
                  id="ah-sp-type"
                  value={specialType}
                  onChange={(e) => setSpecialType(e.target.value as SpecialWasteType)}
                  className="w-full h-10 px-3 text-sm bg-white border border-[#C9DDD0] rounded-lg"
                >
                  <option value="Qurilish">Qurilish chiqindisi (g‘isht, beton, suvoq)</option>
                  <option value="YirikGabarit">
                    Yirik gabaritli chiqindi (mebel, shkaflar, texnika)
                  </option>
                </select>
              </div>
              <div>
                <label htmlFor="ah-sp-kg" className="block text-xs font-medium text-[#374B40] mb-1">
                  Taxminiy vazn (kg)
                </label>
                <input
                  id="ah-sp-kg"
                  type="number"
                  min={100}
                  max={6500}
                  required
                  value={specialKg}
                  onChange={(e) => setSpecialKg(Number(e.target.value))}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="ah-sp-desc" className="block text-xs font-medium text-[#374B40] mb-1">
                  Tavsif
                </label>
                <textarea
                  id="ah-sp-desc"
                  rows={3}
                  required
                  value={specialDesc}
                  onChange={(e) => setSpecialDesc(e.target.value)}
                  placeholder="Masalan: Ta’mirdan chiqqan 20 qop beton bo‘laklari va eski eshiklar..."
                  className="w-full p-3 text-sm border border-[#C9DDD0] rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={submittingSpecial}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
              >
                <PackagePlus className="w-4 h-4" aria-hidden="true" />
                <span>{submittingSpecial ? 'Yuborilmoqda...' : 'Maxsus buyurtma yuborish'}</span>
              </button>
            </form>
          </section>

          <section className="lg:col-span-7 bg-white border border-[#DCE7E0] rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-[#0F1F17] mb-4">
              Maxsus buyurtmalarim va narx takliflari
            </h2>
            {mySpecialOrders.length === 0 ? (
              <p className="text-sm text-[#526B5D] py-6 text-center border border-dashed border-[#DCE7E0] rounded-lg">
                Hozircha maxsus chiqindi buyurtmalari yo‘q.
              </p>
            ) : (
              <div className="divide-y divide-[#E7F0EA]">
                {mySpecialOrders.map((order) => (
                  <div
                    key={order.id}
                    className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold text-[#0F1F17]">
                          {order.wasteType === 'Qurilish'
                            ? 'Qurilish chiqindisi'
                            : 'Yirik gabaritli'}
                        </span>
                        <span className="text-[#9AB0A3]" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-[#374B40]">
                          {formatKg(order.actualKg ?? order.estimatedKg)}
                        </span>
                        <span className="text-[#9AB0A3]" aria-hidden="true">
                          ·
                        </span>
                        <span className={statusTone(order.status)}>
                          {SPECIAL_STATUS_LABELS[order.status]}
                        </span>
                      </div>
                      <p className="text-xs text-[#42584C]">{order.description}</p>
                      {order.quotedPriceUzs && (
                        <p className="text-xs font-semibold text-[#14532D] tabular-nums">
                          Narx taklifi: {formatUzs(order.quotedPriceUzs)}{' '}
                          {order.quoteNote ? `— ${order.quoteNote}` : ''}
                        </p>
                      )}
                    </div>

                    {order.status === 'NarxTaklifQilindi' && (
                      <button
                        type="button"
                        onClick={() => void handleAcceptSpecialQuote(order.id)}
                        disabled={busyId === order.id}
                        className="px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {busyId === order.id ? 'Tasdiqlanmoqda...' : 'Narx taklifini qabul qilish'}
                      </button>
                    )}
                    {order.status === 'Yakunlandi' && (
                      <button
                        type="button"
                        onClick={() => void handleConfirmSpecialOrder(order.id)}
                        disabled={busyId === order.id}
                        className="px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {busyId === order.id ? 'Tasdiqlanmoqda...' : 'Maxsus yig‘imni tasdiqlash'}
                      </button>
                    )}
                    {order.status === 'Tasdiqlangan' && (
                      <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
                        Tasdiqlangan · {formatDateTime(order.confirmedByCustomerAt)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'complaints' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 bg-white border border-[#DCE7E0] rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-[#0F1F17] mb-1">
              Shikoyat yoki murojaat yuborish
            </h2>
            <p className="text-xs text-[#42584C] mb-5">
              Xizmat sifati yoki grafik bo‘yicha muammo bo‘lsa, administratorga xabar bering.
            </p>
            <form onSubmit={handleSubmitComplaint} className="space-y-4">
              <div>
                <label htmlFor="cmp-cat" className="block text-xs font-medium text-[#374B40] mb-1">
                  Yo‘nalish
                </label>
                <select
                  id="cmp-cat"
                  value={complaintCategory}
                  onChange={(e) => setComplaintCategory(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-[#C9DDD0] rounded-lg"
                >
                  <option value="Grafikdan kechikish">Grafikdan kechikish</option>
                  <option value="Chiqindi to‘liq olinmagan">Chiqindi to‘liq olinmagan</option>
                  <option value="Xizmat madaniyati">Xizmat madaniyati</option>
                  <option value="Hisob-kitob va tarif">Hisob-kitob va tarif</option>
                </select>
              </div>
              <div>
                <label htmlFor="cmp-desc" className="block text-xs font-medium text-[#374B40] mb-1">
                  Murojaat tafsiloti
                </label>
                <textarea
                  id="cmp-desc"
                  rows={4}
                  required
                  value={complaintDesc}
                  onChange={(e) => setComplaintDesc(e.target.value)}
                  placeholder="Muammoni qisqa va aniq yozing..."
                  className="w-full p-3 text-sm border border-[#C9DDD0] rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={submittingComplaint}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
              >
                <MessageSquareWarning className="w-4 h-4" aria-hidden="true" />
                <span>{submittingComplaint ? 'Yuborilmoqda...' : 'Shikoyat yuborish'}</span>
              </button>
            </form>
          </section>

          <section className="lg:col-span-7 bg-white border border-[#DCE7E0] rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-[#0F1F17] mb-4">
              Yuborilgan shikoyatlar
            </h2>
            {myComplaints.length === 0 ? (
              <p className="text-sm text-[#526B5D] py-6 text-center border border-dashed border-[#DCE7E0] rounded-lg">
                Ushbu xonadondan shikoyatlar yuborilmagan.
              </p>
            ) : (
              <div className="divide-y divide-[#E7F0EA]">
                {myComplaints.map((c) => (
                  <div key={c.id} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-semibold text-[#0F1F17]">{c.category}</span>
                      <span className={statusTone(c.status)}>
                        {COMPLAINT_STATUS_LABELS[c.status]}
                      </span>
                    </div>
                    <p className="text-xs text-[#42584C] mt-1">{c.description}</p>
                    {c.resolutionNote && (
                      <p className="text-xs text-emerald-800 mt-1.5 font-medium">
                        Javob: {c.resolutionNote}
                      </p>
                    )}
                    <p className="text-[11px] font-mono text-[#526B5D] mt-1">
                      {formatDateTime(c.createdAt)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
