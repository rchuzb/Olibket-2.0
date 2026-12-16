import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  MapPin,
  Play,
  Presentation,
  RotateCcw,
} from 'lucide-react';
import type { AppState, AppViewId, TerritoryId } from '../shared/types';
import { api, type StateEnvelope } from '../lib/api';

interface HackathonDemoPageProps {
  state: AppState;
  onNavigate: (view: AppViewId) => void;
  onStateChange: (env: StateEnvelope) => void;
}

interface DemoStep {
  id: number;
  title: string;
  roleLabel: string;
  targetView: AppViewId;
  summary: string;
  checkCompleted: (state: AppState) => boolean;
  quickActionLabel?: string;
}

const DEMO_STEPS: DemoStep[] = [
  {
    id: 1,
    title: 'Aholi chiqindi olib ketish so‘rovini yuboradi',
    roleLabel: 'Aholi',
    targetView: 'aholi',
    summary:
      'Xonadon egasi 0 so‘m evaziga chiqindi vaznini tanlab so‘rov yuboradi. Takroriy so‘rovlar birlashtiriladi, qonuniy muddat esa hech qachon uzaytirilmaydi.',
    checkCompleted: (s) => s.requests.some((r) => r.source === 'HAQIQIY'),
  },
  {
    id: 2,
    title: 'AI dispetcher "AQLLI REJALASHTIRISH" rejasini tuzadi',
    roleLabel: 'AI dispetcher',
    targetView: 'dispetcher',
    summary:
      '3 200 kg sig‘im cheklovi, muddati o‘tgan xonadonlar va katta ko‘chalarni ko‘p reysga bo‘lish deterministik hisoblanadi; Gemini AI tahlil beradi (429 bo‘lsa halol zaxira ishlaydi).',
    checkCompleted: (s) =>
      s.routes.some((r) => r.status === 'Taklif' || r.status === 'Tasdiqlangan' || r.status === 'Jarayonda'),
    quickActionLabel: 'AI rejalashtirishni ishga tushirish',
  },
  {
    id: 3,
    title: 'Dispetcher inson tasdig‘i bilan reysni tasdiqlaydi',
    roleLabel: 'AI dispetcher',
    targetView: 'dispetcher',
    summary:
      'AI hech qachon mustaqil ijro etmaydi: dispetcher mashina, haydovchi va hududiy moslikni tekshirib "Tasdiqlash" tugmasini bosadi.',
    checkCompleted: (s) =>
      s.routes.some((r) => r.status === 'Tasdiqlangan' || r.status === 'Jarayonda' || (r.status === 'Yakunlangan' && r.source === 'HAQIQIY')),
  },
  {
    id: 4,
    title: 'Haydovchi barcha nuqtalarni (>25 cheklovsiz) boshqaradi',
    roleLabel: 'Haydovchi',
    targetView: 'haydovchi',
    summary:
      'Haydovchi reysni boshlaydi, qidiruv/filtr/sahifalash va keyingi nuqta navigatsiyasi orqali istalgan xonadonni (jumladan 58-nuqtani ham) tasdiqlaydi.',
    checkCompleted: (s) =>
      s.routes.some((r) => r.source === 'HAQIQIY' && r.stops.some((st) => st.status === 'Olindi')),
  },
  {
    id: 5,
    title: 'Texnika buzilishi va to‘liq zaxira tiklanishi',
    roleLabel: 'Haydovchi → Dispetcher',
    targetView: 'haydovchi',
    summary:
      'Buzilish qayd etilganda bajarilgan nuqtalar saqlanadi, barcha ta’sirlangan xonadonlar (>15 cheklovsiz) ogohlantiriladi, keyingi tasdiqlangan reyslar ham qayta taqsimlanadi.',
    checkCompleted: (s) => s.routes.some((r) => r.status === 'Buzilgan'),
  },
  {
    id: 6,
    title: 'Aholi yig‘imni tasdiqlaydi yoki e’tiroz (nizo) ochadi',
    roleLabel: 'Aholi',
    targetView: 'aholi',
    summary:
      'Haydovchi kiritgan yozuv aholi tasdig‘idan so‘ng TASDIQLANGAN maqomiga o‘tadi; kelishmovchilik bo‘lsa e’tiroz ochilib, dispetcher qayta xizmat tayinlaydi.',
    checkCompleted: (s) =>
      s.requests.some((r) => r.status === 'Tasdiqlangan') || (s.disputes ?? []).length > 0,
  },
  {
    id: 7,
    title: 'Biznes (YATT / MChJ) va Maxsus chiqindi nazorati',
    roleLabel: 'Biznes',
    targetView: 'biznes',
    summary:
      'YATT va MChJ shartnomalari alohida yuritiladi; qurilish chiqindisiga faqat Maxsus texnika, bo‘sh sig‘im va C/CE toifali haydovchi ruxsat etiladi.',
    checkCompleted: (s) => s.specialOrders.some((o) => o.status !== 'Yangi'),
  },
  {
    id: 8,
    title: 'AI samaradorlik simulyatori (barqaror kunlik talab)',
    roleLabel: 'Simulyator',
    targetView: 'simulator',
    summary:
      'Marshrut tasdiqlangandan keyin ham kunlik talab kesimi kamaymaydi — an’anaviy va OlibKet teng xizmat qamrovida solishtiriladi.',
    checkCompleted: () => true,
  },
  {
    id: 9,
    title: 'Korxona ROI va Barqaror B2B SaaS biznes modeli',
    roleLabel: 'Moliya',
    targetView: 'roi-calculator',
    summary:
      '10 parametrli korxona ROI kalkulyatori hamda aholi uchun 0 so‘m / korxona uchun SaaS obuna (tahrirlanuvchi 1 000 so‘m gipoteza) modeli ko‘rsatiladi.',
    checkCompleted: () => true,
  },
  {
    id: 10,
    title: 'Pilot dalillari, Jizzax sinov hududi va xavfsizlik auditi',
    roleLabel: 'Pilot va Admin',
    targetView: 'pilot-evidence',
    summary:
      'Avvalgi → Yangilangan evolyutsiya, 0 ta soxta intervyu qoidasi, audit jurnali, zaxira nusxa eksporti va Jizzax DEMO hududi namoyish etiladi.',
    checkCompleted: (s) => (s.auditLogs ?? []).length > 0,
  },
];

export function HackathonDemoPage({
  state,
  onNavigate,
  onStateChange,
}: HackathonDemoPageProps) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const completedCount = DEMO_STEPS.filter((step) => step.checkCompleted(state)).length;

  const handleQuickPlan = async () => {
    setBusyAction('plan');
    setError(null);
    setNotice(null);
    try {
      const env = await api.runSmartPlan({ includeScheduledHouseholds: true });
      onStateChange(env);
      setNotice('AI rejalashtirish bajarildi! Endi "AI dispetcher" sahifasida reyslarni tasdiqlang.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rejalashtirishda xatolik.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTerritorySwitch = async (territory: TerritoryId) => {
    setBusyAction(`territory-${territory}`);
    setError(null);
    setNotice(null);
    try {
      const env = await api.switchTerritory(territory);
      onStateChange(env);
      setNotice(
        territory === 'jizzax'
          ? 'Jizzax shahri sintetik DEMO pilot hududi yuklandi (2 mahalla, 4 ko‘cha, 180 xonadon).'
          : 'Toshkent (Chilonzor / Yunusobod) sintetik DEMO pilot hududi yuklandi.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hududni almashtirishda xatolik.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetDemo = async () => {
    setBusyAction('reset');
    setError(null);
    setNotice(null);
    try {
      const env = await api.resetSession(state.territoryId);
      onStateChange(env);
      setNotice('Joriy hudud bo‘yicha DEMO sessiya toza boshlang‘ich holatga qaytarildi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sessiyani tiklashda xatolik.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#DCE7E0]">
        <div>
          <p className="text-xs font-medium text-[#15803D] mb-1">
            Hakamlar va hamkorlar uchun boshqariladigan 10 bosqichli taqdimot
          </p>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17] flex items-center gap-2.5">
            <Presentation className="w-7 h-7 text-[#15803D]" aria-hidden="true" />
            <span>Xakaton demo rejimi</span>
          </h1>
          <p className="text-sm text-[#42584C] mt-1">
            Email va parolsiz izolyatsiya qilingan DEMO sessiyada barcha 5 rol, AI dispetcher, simulyator, ROI, Biznes modeli va Pilot natijalarini ketma-ket tekshiring.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => handleTerritorySwitch('toshkent')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
              state.territoryId === 'toshkent'
                ? 'bg-[#15803D] text-white border-[#15803D]'
                : 'bg-white text-[#374B40] border-[#DCE7E0] hover:bg-[#ECFDF3]'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Toshkent DEMO</span>
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => handleTerritorySwitch('jizzax')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
              state.territoryId === 'jizzax'
                ? 'bg-[#15803D] text-white border-[#15803D]'
                : 'bg-white text-[#374B40] border-[#DCE7E0] hover:bg-[#ECFDF3]'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Jizzax DEMO</span>
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleResetDemo}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#374B40] bg-white hover:bg-[#F7FAF8] border border-[#DCE7E0] rounded-lg cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Xavfsiz demo tiklash</span>
          </button>
        </div>
      </div>

      {/* Status & Progress Bar */}
      <div className="bg-[#ECFDF3] border border-[#BBF7D0] rounded-xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-[#14532D]">
            Joriy sinov hududi: {state.territoryId === 'jizzax' ? 'Jizzax shahri (SINTETIK DEMO)' : 'Toshkent shahri (SINTETIK DEMO)'} · {state.households.length} ta xonadon · {state.vehicles.length} ta texnika
          </span>
          <span className="font-mono font-bold text-[#15803D]">
            {completedCount} / {DEMO_STEPS.length} bosqich faol
          </span>
        </div>
        <div className="h-2 bg-white rounded-full overflow-hidden border border-[#BBF7D0]">
          <div
            className="h-full bg-[#15803D] transition-all duration-300"
            style={{ width: `${Math.round((completedCount / DEMO_STEPS.length) * 100)}%` }}
          />
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-medium">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
          {error}
        </div>
      )}

      {/* 10 Guided Steps */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {DEMO_STEPS.map((step) => {
          const done = step.checkCompleted(state);
          return (
            <div
              key={step.id}
              className={`bg-white border rounded-xl p-4 flex flex-col justify-between gap-3 ${
                done ? 'border-[#BBF7D0]' : 'border-[#DCE7E0]'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#15803D]">
                    {done ? (
                      <CheckCircle2 className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
                    ) : (
                      <Circle className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
                    )}
                    {step.id}-BOSQICH · {step.roleLabel.toUpperCase()}
                  </span>
                  <span className="text-[11px] font-medium text-[#526B5D]">
                    {done ? 'Bajarildi / Faol' : 'Kutilmoqda'}
                  </span>
                </div>
                <h2 className="font-display text-sm font-bold text-[#0F1F17]">{step.title}</h2>
                <p className="text-xs text-[#42584C] leading-relaxed">{step.summary}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E7F0EA]">
                <button
                  type="button"
                  onClick={() => onNavigate(step.targetView)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                >
                  <span>Bo‘limga o‘tish</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                {step.id === 2 && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleQuickPlan}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#14532D] bg-[#ECFDF3] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{busyAction === 'plan' ? 'Hisoblanmoqda...' : step.quickActionLabel}</span>
                  </button>
                )}

                {step.id === 9 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('business-model')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#14532D] bg-[#ECFDF3] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg cursor-pointer"
                  >
                    <span>Biznes modeli</span>
                  </button>
                )}

                {step.id === 10 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('admin')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#14532D] bg-[#ECFDF3] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg cursor-pointer"
                  >
                    <span>Admin va Audit</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
