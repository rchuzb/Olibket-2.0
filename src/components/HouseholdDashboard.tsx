import { useMemo, useState, type FormEvent } from 'react';
import { Bell, Calendar, CheckCircle2, MessageSquareWarning, PackagePlus, Send } from 'lucide-react';
import type { AppState, SpecialWasteType } from '../shared/types';
import { api, type StateEnvelope } from '../lib/api';
import {
  COMPLAINT_STATUS_LABELS,
  DATA_SOURCE_LABELS,
  REQUEST_STATUS_LABELS,
  SPECIAL_STATUS_LABELS,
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

const QUANTITY_PRESETS = [
  { label: '1–2 qop (35 kg)', kg: 35 },
  { label: '3–4 qop (65 kg)', kg: 65 },
  { label: 'Katta hajm (95 kg)', kg: 95 },
  { label: 'Hovli tozalash (140 kg)', kg: 140 },
];

export function HouseholdDashboard({ state, onSync, onError }: HouseholdDashboardProps) {
  const [selectedStreetId, setSelectedStreetId] = useState<string>(state.streets[0]?.id ?? '');
  const [selectedHouseholdId, setSelectedHouseholdId] = useState<string>(
    'hh-str-bunyodkor-001'
  );
  const [activeTab, setActiveTab] = useState<'requests' | 'special' | 'complaints'>('requests');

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

  const [busyId, setBusyId] = useState<string | null>(null);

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
      onSync(env, `Chiqindi olib ketish so‘rovi (${estimatedKg} kg) yuborildi va AI dispetcherga uzatildi.`);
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
      onSync(env, 'Maxsus chiqindi buyurtmasi yuborildi. Narx taklifi dispetcher tomonidan tayyorlanadi.');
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
      onSync(env, 'Maxsus chiqindi yig‘imi mijoz tomonidan tasdiqlandi va analitikada qayd etildi.');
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
            Xonadon kodi: <span className="font-mono font-medium">{household.code}</span> · Tel: {household.phone}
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
              Xonadon (75 ta)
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
          <div className="text-xs text-[#526B5D] mb-1">Majburiy yig‘im muddati</div>
          <p className="font-mono font-semibold text-base text-[#0F1F17] tabular-nums">
            {formatDateTime(household.mandatoryDeadline)}
          </p>
          <p className="text-xs text-[#42584C] mt-1">
            Holat: {household.requiresPickup ? 'Yig‘im rejalashtirilgan' : 'Tozalangan'}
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
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'requests'
              ? 'bg-white text-[#14532D] shadow-xs'
              : 'text-[#42584C] hover:text-[#0F1F17]'
          }`}
        >
          Chiqindi so‘rovlari va tasdiqlash
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('special')}
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
                  Ushbu xonadon uchun faol so‘rovlar hali yo‘q. Chapdagi forma orqali birinchi so‘rovni yuboring.
                </p>
              ) : (
                <div className="divide-y divide-[#E7F0EA]">
                  {myRequests.map((req) => (
                    <div key={req.id} className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                            {DATA_SOURCE_LABELS[req.source]}
                          </span>
                        </div>
                        <p className="text-xs text-[#42584C]">
                          {req.quantityLabel} {req.notes ? `— ${req.notes}` : ''}
                        </p>
                        <p className="text-xs text-[#526B5D] font-mono tabular-nums">
                          Majburiy muddat: {formatDateTime(req.mandatoryDeadline)}
                          {req.actualCollectedKg ? ` · Haqiqiy o‘lchov: ${formatKg(req.actualCollectedKg)}` : ''}
                        </p>
                      </div>

                      {req.status === 'YigibOlingan' && (
                        <button
                          type="button"
                          onClick={() => void handleConfirmCollection(req.id)}
                          disabled={busyId === req.id}
                          className="px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          {busyId === req.id ? 'Tasdiqlanmoqda...' : 'Olib ketilganini tasdiqlash'}
                        </button>
                      )}
                      {req.status === 'Tasdiqlangan' && (
                        <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
                          Tasdiqlangan · {formatDateTime(req.confirmedByResidentAt)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white border border-[#DCE7E0] rounded-xl p-6">
              <h2 className="font-display text-base font-bold text-[#0F1F17] mb-3">
                Xonadon bildirishnomalari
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

      {activeTab === 'special' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 bg-white border border-[#DCE7E0] rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-[#0F1F17] mb-1">
              Maxsus chiqindi buyurtmasi
            </h2>
            <p className="text-xs text-[#42584C] mb-5">
              Qurilish qoldiqlari yoki yirik gabaritli mebel/texnikalar uchun alohida KamAZ Maxsus texnika chaqiring.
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
                  <option value="YirikGabarit">Yirik gabaritli chiqindi (mebel, shkaflar, texnika)</option>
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
                  <div key={order.id} className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold text-[#0F1F17]">
                          {order.wasteType === 'Qurilish' ? 'Qurilish chiqindisi' : 'Yirik gabaritli'}
                        </span>
                        <span className="text-[#9AB0A3]" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[#374B40]">
                          {formatKg(order.actualKg ?? order.estimatedKg)}
                        </span>
                        <span className="text-[#9AB0A3]" aria-hidden="true">·</span>
                        <span className={statusTone(order.status)}>
                          {SPECIAL_STATUS_LABELS[order.status]}
                        </span>
                      </div>
                      <p className="text-xs text-[#42584C]">{order.description}</p>
                      {order.quotedPriceUzs && (
                        <p className="text-xs font-semibold text-[#14532D] tabular-nums">
                          Narx taklifi: {formatUzs(order.quotedPriceUzs)} {order.quoteNote ? `— ${order.quoteNote}` : ''}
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
                      <span className={statusTone(c.status)}>{COMPLAINT_STATUS_LABELS[c.status]}</span>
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
