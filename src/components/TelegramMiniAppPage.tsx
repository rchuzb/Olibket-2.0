import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bell,
  CheckCircle2,
  MessageSquareWarning,
  PackagePlus,
  Send,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type { AppState, SpecialWasteType } from '../shared/types';
import {
  computeHouseholdEffectiveDeadlineIso,
  formatDeadlineCountdownUz,
} from '../shared/compliance';
import { api, type StateEnvelope } from '../lib/api';
import { REQUEST_STATUS_LABELS, formatDateTime, formatKg, statusTone } from '../lib/format';

interface TelegramMiniAppPageProps {
  state: AppState;
  onSync: (env: StateEnvelope, message?: string) => void;
  onError: (msg: string) => void;
}

export function TelegramMiniAppPage({ state, onSync, onError }: TelegramMiniAppPageProps) {
  const [householdId, setHouseholdId] = useState<string>(state.households[0]?.id ?? '');
  const [tgStatus, setTgStatus] = useState<{
    configured: boolean;
    botTokenPresent: boolean;
    statusMessageUz: string;
  } | null>(null);
  const [miniTab, setMiniTab] = useState<'home' | 'special' | 'complaint'>('home');
  const [busy, setBusy] = useState(false);

  // Special order quick fields
  const [spType, setSpType] = useState<SpecialWasteType>('Qurilish');
  const [spKg, setSpKg] = useState(600);
  const [spDesc, setSpDesc] = useState('');

  // Complaint quick fields
  const [cmpText, setCmpText] = useState('');

  // Server-side initData check tester
  const [initDataInput, setInitDataInput] = useState('');
  const [authResultMsg, setAuthResultMsg] = useState<string | null>(null);

  useEffect(() => {
    void api
      .getTelegramStatus()
      .then(setTgStatus)
      .catch(() =>
        setTgStatus({
          configured: false,
          botTokenPresent: false,
          statusMessageUz: 'Telegram statusini yuklab bo‘lmadi.',
        })
      );
  }, []);

  const household = useMemo(
    () => state.households.find((h) => h.id === householdId) ?? state.households[0],
    [state.households, householdId]
  );
  const mahalla = state.mahallas.find((m) => m.id === household?.mahallaId);
  const street = state.streets.find((s) => s.id === household?.streetId);

  const deadlineIso = household
    ? computeHouseholdEffectiveDeadlineIso(household, state.legalComplianceConfig)
    : null;
  const hoursLeft = deadlineIso
    ? Number(((Date.parse(deadlineIso) - Date.now()) / 3600000).toFixed(1))
    : 0;

  const myRequests = state.requests.filter((r) => r.householdId === household?.id);
  const myNotifications = state.notifications.filter(
    (n) =>
      (n.targetRole === 'aholi' || n.targetRole === 'all') &&
      (!n.householdId || n.householdId === household?.id)
  );

  const handleReadySignal = async () => {
    if (!household) return;
    setBusy(true);
    try {
      const env = await api.createRequest({
        householdId: household.id,
        estimatedKg: household.avgWasteKg || 55,
        quantityLabel: `Telegram Mini App (${household.avgWasteKg || 55} kg)`,
        notes: 'Telegram Mini App orqali chiqindi tayyorligi bildirildi.',
      });
      onSync(env, 'Telegram Mini App orqali chiqindi tayyorligi yuborildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async (reqId: string) => {
    setBusy(true);
    try {
      const env = await api.confirmRequest(reqId);
      onSync(env, 'Chiqindi olib ketilgani Telegram Mini App orqali tasdiqlandi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Tasdiqlashda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickSpecial = async (e: FormEvent) => {
    e.preventDefault();
    if (!household || !mahalla || !street) return;
    setBusy(true);
    try {
      const env = await api.createSpecialOrder({
        requesterType: 'Aholi',
        requesterId: household.id,
        requesterName: household.ownerName,
        address: `${mahalla.name}, ${street.name}, ${household.houseNumber}-uy`,
        mahallaId: mahalla.id,
        wasteType: spType,
        description: spDesc,
        estimatedKg: spKg,
      });
      setSpDesc('');
      setMiniTab('home');
      onSync(env, 'Maxsus chiqindi buyurtmasi Telegram Mini App orqali yuborildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Buyurtmada xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickComplaint = async (e: FormEvent) => {
    e.preventDefault();
    if (!household) return;
    setBusy(true);
    try {
      const env = await api.createComplaint({
        householdId: household.id,
        category: 'Grafikdan kechikish',
        description: cmpText,
      });
      setCmpText('');
      setMiniTab('home');
      onSync(env, 'Shikoyat Telegram Mini App orqali ro‘yxatga olindi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Shikoyat yuborishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyInitData = async () => {
    setAuthResultMsg(null);
    try {
      const res = await api.validateTelegramAuth(initDataInput);
      setAuthResultMsg(
        res.valid
          ? `Tasdiqlandi: ${res.user?.first_name ?? 'Foydalanuvchi'} (${res.authDateIso})`
          : res.errorUz ?? 'Tekshiruv muvaffaqiyatsiz.'
      );
    } catch (err) {
      setAuthResultMsg(err instanceof Error ? err.message : 'Telegram autentifikatsiyasi sozlanmagan.');
    }
  };

  if (!household) return null;

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#DCE7E0]">
        <p className="text-xs font-medium text-[#15803D] mb-1">
          Mobil aholi interfeysi · Telegram WebApp tayyorligi va oddiy brauzer kirishi
        </p>
        <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
          Telegram Mini App
        </h1>
        <p className="text-sm text-[#42584C] mt-1">
          Aholi uchun tezkor mobil interfeys (?mode=telegram orqali ham ochiladi). Oddiy veb-brauzer
          orqali to‘liq foydalanish imkoniyati saqlanib qoladi.
        </p>
      </div>

      {/* Honest Server Integration Status */}
      <div
        className={`p-4 rounded-xl border text-xs flex items-start gap-2.5 ${
          tgStatus?.configured
            ? 'bg-[#ECFDF3] border-[#BBF7D0] text-[#14532D]'
            : 'bg-amber-50 border-amber-200 text-amber-950'
        }`}
      >
        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold">
            Telegram Bot server integratsiyasi:{' '}
            {tgStatus ? (tgStatus.configured ? 'Faol (Sozlangan)' : 'Sozlanmagan') : 'Tekshirilmoqda...'}
          </p>
          <p>{tgStatus?.statusMessageUz}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Lightweight Mobile Resident Mini App Surface */}
        <section className="lg:col-span-6 max-w-md w-full mx-auto bg-white border border-[#C9DDD0] rounded-2xl overflow-hidden shadow-xs">
          <div className="bg-[#14532D] text-white px-4 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4" aria-hidden="true" />
              <span className="font-display font-bold text-sm">OlibKet · Telegram Mini App</span>
            </div>
            <span className="text-[11px] font-mono text-emerald-200">{household.code}</span>
          </div>

          <div className="p-4 space-y-4">
            <div>
              <label htmlFor="tg-hh" className="block text-[11px] text-[#526B5D] mb-1">
                Xonadonni tanlash
              </label>
              <select
                id="tg-hh"
                value={household.id}
                onChange={(e) => setHouseholdId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-[#F7FAF8] border border-[#C9DDD0] rounded-lg"
              >
                {state.households.slice(0, 30).map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.houseNumber}-uy — {h.ownerName}
                  </option>
                ))}
              </select>
            </div>

            {/* Schedule & VMQ 95/648 Countdown */}
            <div className="p-3 bg-[#F7FAF8] border border-[#DCE7E0] rounded-xl space-y-1 text-xs">
              <p className="font-semibold text-[#0F1F17]">
                {mahalla?.name} · {street?.name}, {household.houseNumber}-uy
              </p>
              <p className="text-[#42584C]">Jadval: {mahalla?.scheduleDays}</p>
              <p className={`font-mono font-semibold ${hoursLeft < 0 ? 'text-red-700' : 'text-[#15803D]'}`}>
                Qonuniy muddat: {formatDeadlineCountdownUz(hoursLeft)}
              </p>
            </div>

            {/* Mini App Navigation */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#EEF5F0] rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setMiniTab('home')}
                className={`py-1.5 rounded-md font-semibold cursor-pointer ${
                  miniTab === 'home' ? 'bg-white text-[#14532D]' : 'text-[#42584C]'
                }`}
              >
                Asosiy
              </button>
              <button
                type="button"
                onClick={() => setMiniTab('special')}
                className={`py-1.5 rounded-md font-semibold cursor-pointer ${
                  miniTab === 'special' ? 'bg-white text-[#14532D]' : 'text-[#42584C]'
                }`}
              >
                Maxsus
              </button>
              <button
                type="button"
                onClick={() => setMiniTab('complaint')}
                className={`py-1.5 rounded-md font-semibold cursor-pointer ${
                  miniTab === 'complaint' ? 'bg-white text-[#14532D]' : 'text-[#42584C]'
                }`}
              >
                Shikoyat
              </button>
            </div>

            {miniTab === 'home' && (
              <div className="space-y-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleReadySignal()}
                  className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>{busy ? 'Yuborilmoqda...' : 'Chiqindi tayyor (xabar berish)'}</span>
                </button>

                {/* Pending Confirmations */}
                {myRequests
                  .filter((r) => r.status === 'YigibOlingan')
                  .map((r) => (
                    <div
                      key={r.id}
                      className="p-3 bg-[#ECFDF3] border border-[#BBF7D0] rounded-xl flex items-center justify-between gap-2"
                    >
                      <div className="text-xs">
                        <p className="font-semibold text-[#14532D]">Chiqindi olib ketildi</p>
                        <p className="text-[#42584C]">{formatKg(r.actualCollectedKg ?? r.estimatedKg)}</p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleConfirm(r.id)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Tasdiqlash</span>
                      </button>
                    </div>
                  ))}

                {/* Recent Requests & Arrival Notifications */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#0F1F17] flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5 text-[#15803D]" aria-hidden="true" />
                    <span>Bildirishnomalar va so‘rovlar</span>
                  </p>
                  {myNotifications.slice(0, 3).map((n) => (
                    <div key={n.id} className="p-2.5 bg-[#F7FAF8] rounded-lg text-xs">
                      <p className="font-semibold text-[#0F1F17]">{n.title}</p>
                      <p className="text-[#42584C] mt-0.5">{n.message}</p>
                    </div>
                  ))}
                  {myRequests.slice(0, 2).map((r) => (
                    <div
                      key={r.id}
                      className="p-2.5 border border-[#E7F0EA] rounded-lg flex items-center justify-between text-xs"
                    >
                      <span className="font-mono">{formatKg(r.actualCollectedKg ?? r.estimatedKg)}</span>
                      <span className={statusTone(r.status)}>{REQUEST_STATUS_LABELS[r.status]}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {miniTab === 'special' && (
              <form onSubmit={handleQuickSpecial} className="space-y-2.5">
                <select
                  value={spType}
                  onChange={(e) => setSpType(e.target.value as SpecialWasteType)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#C9DDD0] rounded-lg"
                >
                  <option value="Qurilish">Qurilish chiqindisi</option>
                  <option value="YirikGabarit">Yirik gabaritli chiqindi</option>
                </select>
                <input
                  type="number"
                  min={100}
                  max={6500}
                  value={spKg}
                  onChange={(e) => setSpKg(Number(e.target.value))}
                  className="w-full h-9 px-2.5 text-xs font-mono border border-[#C9DDD0] rounded-lg"
                />
                <textarea
                  rows={2}
                  required
                  value={spDesc}
                  onChange={(e) => setSpDesc(e.target.value)}
                  placeholder="Chiqindi tavsifini yozing..."
                  className="w-full p-2.5 text-xs border border-[#C9DDD0] rounded-lg"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2 text-xs font-semibold text-white bg-[#15803D] rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <PackagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Maxsus buyurtma yuborish</span>
                </button>
              </form>
            )}

            {miniTab === 'complaint' && (
              <form onSubmit={handleQuickComplaint} className="space-y-2.5">
                <textarea
                  rows={3}
                  required
                  value={cmpText}
                  onChange={(e) => setCmpText(e.target.value)}
                  placeholder="Muammo yoki shikoyatni yozing..."
                  className="w-full p-2.5 text-xs border border-[#C9DDD0] rounded-lg"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2 text-xs font-semibold text-white bg-[#15803D] rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <MessageSquareWarning className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Shikoyat yuborish</span>
                </button>
              </form>
            )}
          </div>
        </section>

        {/* Server-Side Telegram initData HMAC-SHA256 Validation Panel */}
        <section className="lg:col-span-6 bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-[#0F1F17]">
            Server tomonida Telegram initData autentifikatsiya tekshiruvi
          </h2>
          <p className="text-xs text-[#42584C]">
            Telegram WebApp ochilganda <code className="font-mono">window.Telegram.WebApp.initData</code>{' '}
            serverga (<code className="font-mono">POST /api/telegram/auth</code>) yuboriladi va
            HMAC-SHA256 imzosi hamda <code className="font-mono">auth_date</code> yangiligi
            tekshiriladi.
          </p>
          <textarea
            rows={3}
            value={initDataInput}
            onChange={(e) => setInitDataInput(e.target.value)}
            placeholder="query_id=...&user=...&auth_date=...&hash=..."
            className="w-full p-3 text-xs font-mono border border-[#C9DDD0] rounded-lg"
          />
          <button
            type="button"
            onClick={() => void handleVerifyInitData()}
            className="px-4 py-2 text-xs font-semibold text-[#14532D] bg-[#ECFDF3] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg cursor-pointer"
          >
            initData imzosini serverda tekshirish
          </button>
          {authResultMsg && (
            <p className="text-xs font-medium text-[#374B40] p-3 bg-[#F7FAF8] border border-[#DCE7E0] rounded-lg">
              {authResultMsg}
            </p>
          )}
          <p className="text-[11px] text-[#526B5D]">
            Oxirgi yangilanish: {formatDateTime(new Date().toISOString())}
          </p>
        </section>
      </div>
    </div>
  );
}
