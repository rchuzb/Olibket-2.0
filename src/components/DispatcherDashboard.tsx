import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Cpu,
  Edit3,
  MessageSquare,
  Package,
  RefreshCw,
  Send,
  ShieldAlert,
  Truck,
  X,
} from 'lucide-react';
import type {
  AppState,
  AppViewId,
  CopilotProposalAction,
  DisputeStatus,
  GeminiAiStatus,
  RoutePlan,
  Vehicle,
  VehicleStatus,
} from '../shared/types';
import { buildPendingObligations, recommendAlternativeVehicles } from '../shared/planner';
import { api, type StateEnvelope } from '../lib/api';
import {
  DISPUTE_STATUS_LABELS,
  DRIVER_AVAIL_LABELS,
  GEMINI_MODE_LABELS,
  ROUTE_STATUS_LABELS,
  SPECIAL_STATUS_LABELS,
  VEHICLE_STATUS_LABELS,
  formatDateTime,
  formatKg,
  formatUzs,
  statusTone,
} from '../lib/format';

interface DispatcherDashboardProps {
  state: AppState;
  aiStatus?: GeminiAiStatus;
  onSync: (env: StateEnvelope, message?: string) => void;
  onError: (msg: string) => void;
  onOpenView?: (view: AppViewId) => void;
}

const COPILOT_QUICK_PROMPTS = [
  'Bugungi to‘liq kunlik rejani tuz va 3 200 kg sig‘im bo‘yicha ko‘chalarni taqsimla',
  'Muddati o‘tgan majburiyatlar va faol biznes shartnomalarini tahlil qil',
  'Buzilgan texnika va qolgan xonadonlar uchun zaxira variantlarini bahola',
  'Maxsus chiqindi buyurtmalari va iqtisodiy samaradorlikni hisobla',
];

export function DispatcherDashboard({
  state,
  aiStatus,
  onSync,
  onError,
  onOpenView,
}: DispatcherDashboardProps) {
  const [activeTab, setActiveTab] = useState<'planner' | 'copilot' | 'fleet' | 'special' | 'disputes'>('planner');
  const [disputeNotes, setDisputeNotes] = useState<Record<string, string>>({});
  const [updatingAi, setUpdatingAi] = useState(false);
  const [includeScheduled, setIncludeScheduled] = useState(true);
  const [preferredVehicleId, setPreferredVehicleId] = useState<string>(
    state.vehicles.find((v) => v.type === 'Maishiy' && v.status === 'Faol')?.id ?? ''
  );
  const [planning, setPlanning] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copilotInput, setCopilotInput] = useState('');
  const [copilotBusy, setCopilotBusy] = useState(false);

  // Route editing state
  const [editingRouteId, setEditingRouteId] = useState<string | null>(null);
  const [editVehicleId, setEditVehicleId] = useState<string>('');
  const [editDriverId, setEditDriverId] = useState<string>('');
  const [editTitle, setEditTitle] = useState<string>('');
  const [expandedStopsRouteId, setExpandedStopsRouteId] = useState<string | null>(null);

  // Special order quote form state keyed by orderId
  const [quotePrices, setQuotePrices] = useState<Record<string, number>>({});
  const [quoteNotes, setQuoteNotes] = useState<Record<string, string>>({});
  const [assignVehicles, setAssignVehicles] = useState<Record<string, string>>({});

  // Fleet inline editing state
  const [fleetDrafts, setFleetDrafts] = useState<
    Record<
      string,
      {
        capacityKg: number;
        currentLoadKg: number;
        fuelConsumptionPer100Km: number;
        status: VehicleStatus;
        assignedMahallaIds: string[];
        driverId: string;
      }
    >
  >({});

  const pendingObligations = useMemo(
    () => buildPendingObligations(state, { includeScheduledHouseholds: includeScheduled }),
    [state, includeScheduled]
  );

  // Street load summary: pending obligations if any, otherwise show proposed routes' street breakdown
  const streetLoadSummary = useMemo(() => {
    const map = new Map<string, { streetName: string; totalKg: number; count: number; mahallaName: string }>();
    const sourceItems =
      pendingObligations.length > 0
        ? pendingObligations.map((o) => ({
            streetId: o.streetId,
            streetName: o.streetName,
            mahallaId: o.mahallaId,
            estimatedKg: o.estimatedKg,
          }))
        : state.routes
            .filter((r) => r.status === 'Taklif')
            .flatMap((r) =>
              r.stops.map((s) => ({
                streetId: s.streetId,
                streetName: s.streetName,
                mahallaId: s.mahallaId,
                estimatedKg: s.estimatedKg,
              }))
            );

    for (const obl of sourceItems) {
      const existing = map.get(obl.streetId);
      if (existing) {
        existing.totalKg += obl.estimatedKg;
        existing.count += 1;
      } else {
        const m = state.mahallas.find((mm) => mm.id === obl.mahallaId);
        map.set(obl.streetId, {
          streetName: obl.streetName,
          totalKg: obl.estimatedKg,
          count: 1,
          mahallaName: m?.name ?? '',
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalKg - a.totalKg);
  }, [pendingObligations, state.mahallas, state.routes]);

  const proposedRoutes = state.routes.filter((r) => r.status === 'Taklif');
  const activeRoutes = state.routes.filter(
    (r) => r.status === 'Tasdiqlangan' || r.status === 'Jarayonda' || r.status === 'Buzilgan'
  );
  const specialVehicles = state.vehicles.filter((v) => v.type === 'Maxsus');
  const unresolvedUrgentItems = (state.urgentQueue ?? []).filter((u) => !u.resolvedRouteId);

  const handleAskCopilot = async (promptText?: string) => {
    const query = (promptText ?? copilotInput).trim();
    if (!query) return;
    setCopilotBusy(true);
    try {
      const env = await api.askCopilot(query);
      setCopilotInput('');
      onSync(env, 'Virtual AI dispetcher haqiqiy tizim ma’lumotlari asosida tahlil tayyorladi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Virtual AI dispetcher xatoligi');
    } finally {
      setCopilotBusy(false);
    }
  };

  const handleExecuteProposal = async (proposal: CopilotProposalAction) => {
    setBusyId(`prop-${proposal.type}`);
    try {
      if (proposal.type === 'GENERATE_DAILY_PLAN') {
        const env = await api.runSmartPlan({
          preferredVehicleId: preferredVehicleId || undefined,
          includeScheduledHouseholds: includeScheduled,
        });
        setActiveTab('planner');
        onSync(
          env,
          'Taklif bo‘yicha marshrutlar “Taklif” holatida yaratildi. Endi har bir marshrutni tasdiqlang yoki tahrirlang.'
        );
      } else if (proposal.type === 'PROPOSE_BREAKDOWN_RECOVERY' && proposal.brokenRouteId) {
        const fallbackVehId =
          proposal.recommendedVehicleId ??
          state.vehicles.find((v) => v.type === 'Maishiy' && v.status === 'Zaxira')?.id ??
          state.vehicles.find((v) => v.type === 'Maishiy' && v.status === 'Faol')?.id ??
          '';
        const env = await api.reassignBreakdown(
          proposal.brokenRouteId,
          fallbackVehId,
          true
        );
        setActiveTab('planner');
        onSync(
          env,
          'Nosozlikdan tiklash reyslari “Taklif” holatida yaratildi. Dispetcher tasdig‘idan so‘ng haydovchiga yuboriladi.'
        );
      } else if (proposal.type === 'OPEN_SIMULATOR') {
        onOpenView?.('simulator');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Taklifni bajarishda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const handleRunSmartPlan = async () => {
    setPlanning(true);
    try {
      const env = await api.runSmartPlan({
        preferredVehicleId: preferredVehicleId || undefined,
        includeScheduledHouseholds: includeScheduled,
      });
      const aiSummary = env.state.lastAiSummary;
      const msg = aiSummary?.geminiError
        ? 'Deterministik sig‘im marshrutlari yaratildi (Gemini API xatosi panelda ko‘rsatilgan).'
        : 'AQLLI REJALASHTIRISH yakunlandi: Gemini AI va sig‘im qoidalari bo‘yicha marshrutlar tayyor.';
      onSync(env, msg);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Aqlli rejalashtirishda xatolik yuz berdi.');
    } finally {
      setPlanning(false);
    }
  };

  const handleApproveRoute = async (routeId: string) => {
    setBusyId(routeId);
    try {
      const env = await api.approveRoute(routeId);
      onSync(env, 'Marshrut tasdiqlandi va Haydovchi paneliga yuborildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Tasdiqlashda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectRoute = async (routeId: string) => {
    setBusyId(routeId);
    try {
      const env = await api.rejectRoute(routeId);
      onSync(env, 'Taklif rad etildi. Barcha majburiyatlar asl muddatlari bilan navbatda saqlandi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Rad etishda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const openEditRoute = (route: RoutePlan) => {
    setEditingRouteId(route.id);
    setEditVehicleId(route.vehicleId);
    setEditDriverId(route.driverId ?? '');
    setEditTitle(route.title);
  };

  const handleSaveRouteEdit = async (routeId: string) => {
    setBusyId(routeId);
    try {
      const env = await api.editRoute(routeId, {
        vehicleId: editVehicleId,
        driverId: editDriverId || undefined,
        title: editTitle,
      });
      setEditingRouteId(null);
      onSync(env, 'Marshrut o‘zgarishlari saqlandi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Tahrirlashda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveStopFromRoute = async (routeId: string, stopId: string) => {
    setBusyId(stopId);
    try {
      const env = await api.editRoute(routeId, { removeStopId: stopId });
      onSync(env, 'Nuqta marshrutdan chiqarildi va asl muddati bilan navbatda saqlandi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Nuqtani olib tashlashda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const handleReassignBrokenRoute = async (
    routeId: string,
    vehicleId: string,
    requireApproval = false
  ) => {
    setBusyId(routeId);
    try {
      const env = await api.reassignBreakdown(routeId, vehicleId, requireApproval);
      onSync(
        env,
        requireApproval
          ? 'Qolgan xonadonlar uchun ko‘p reysli tiklash taklifi yaratildi. Yuqoridagi “Taklif qilingan marshrutlar”dan tasdiqlang.'
          : 'Qolgan xonadonlar zaxira mashinaga muvaffaqiyatli o‘tkazildi.'
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Qayta biriktirishda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const getFleetDraft = (v: Vehicle) =>
    fleetDrafts[v.id] ?? {
      capacityKg: v.capacityKg,
      currentLoadKg: v.currentLoadKg,
      fuelConsumptionPer100Km: v.fuelConsumptionPer100Km,
      status: v.status,
      assignedMahallaIds: [...v.assignedMahallaIds],
      driverId: v.driverId ?? '',
    };

  const updateFleetDraft = (v: Vehicle, patch: Partial<ReturnType<typeof getFleetDraft>>) => {
    setFleetDrafts((prev) => ({
      ...prev,
      [v.id]: { ...getFleetDraft(v), ...patch },
    }));
  };

  const handleSaveFleetVehicle = async (v: Vehicle) => {
    const draft = getFleetDraft(v);
    setBusyId(v.id);
    try {
      const env = await api.updateVehicle(v.id, {
        capacityKg: draft.capacityKg,
        currentLoadKg: draft.currentLoadKg,
        fuelConsumptionPer100Km: draft.fuelConsumptionPer100Km,
        status: draft.status,
        assignedMahallaIds: draft.assignedMahallaIds,
        driverId: draft.driverId || null,
      });
      onSync(env, `${v.plateNumber} texnika parametrlari saqlandi.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Texnikani saqlashda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const handleSendQuote = async (orderId: string, estimatedKg: number) => {
    const price = quotePrices[orderId] ?? Math.max(250000, Math.round((estimatedKg / 1000) * 360000));
    const note = quoteNotes[orderId] ?? 'KamAZ Maxsus texnika va poligonga olib borish xizmati';
    setBusyId(orderId);
    try {
      const env = await api.quoteSpecialOrder(orderId, price, note);
      onSync(env, `Narx taklifi (${formatUzs(price)}) buyurtmachiga yuborildi.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Narx yuborishda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const handleAssignSpecial = async (orderId: string) => {
    const vehId = assignVehicles[orderId] ?? specialVehicles[0]?.id;
    if (!vehId) {
      onError('Mos "Maxsus" texnika topilmadi.');
      return;
    }
    setBusyId(orderId);
    try {
      const env = await api.assignSpecialOrder(orderId, vehId);
      onSync(env, 'Maxsus texnika buyurtmaga tayinlandi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Tayinlashda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const handleCompleteSpecial = async (orderId: string, estimatedKg: number) => {
    setBusyId(orderId);
    try {
      const env = await api.completeSpecialOrder(orderId, estimatedKg);
      onSync(env, 'Maxsus chiqindi buyurtmasi yakunlandi va analitikaga qo‘shildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Yakunlashda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateAiModel = async (activeModel: string) => {
    setUpdatingAi(true);
    try {
      const env = await api.updateAiConfig({ activeModel });
      onSync(env, `AI modeli ${activeModel} ga o‘tkazildi.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'AI modelini o‘zgartirishda xatolik');
    } finally {
      setUpdatingAi(false);
    }
  };

  const handleToggleAiCache = async (cacheEnabled: boolean) => {
    setUpdatingAi(true);
    try {
      const env = await api.updateAiConfig({ cacheEnabled });
      onSync(env, `AI keshlash ${cacheEnabled ? 'yoqildi' : 'o‘chirildi'}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'AI sozlamasini yangilashda xatolik');
    } finally {
      setUpdatingAi(false);
    }
  };

  const handleUpdateDispute = async (
    disputeId: string,
    status: DisputeStatus,
    assignCorrectiveService = false
  ) => {
    setBusyId(disputeId);
    try {
      const env = await api.updateDispute(disputeId, {
        status,
        dispatcherNote: disputeNotes[disputeId] || undefined,
        assignCorrectiveService,
      });
      onSync(
        env,
        assignCorrectiveService
          ? 'Qayta xizmat navbatga qo‘shildi va aholi ogohlantirildi.'
          : 'E’tiroz holati yangilandi.'
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'E’tirozni yangilashda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const openDisputesCount = (state.disputes ?? []).filter(
    (d) => d.status === 'Ochiq' || d.status === 'DalilSoraldi'
  ).length;

  return (
    <div className="space-y-6">
      {/* Header + Primary AQLLI REJALASHTIRISH Action */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#DCE7E0]">
        <div>
          <p className="text-xs font-medium text-[#15803D] mb-1">
            Markaziy boshqaruv · Gemini AI + Deterministik sig‘im rejalashtiruvchi
          </p>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
            AI dispetcher
          </h1>
          <p className="text-sm text-[#42584C] mt-1">
            Aholi so‘rovlari, majburiy muddatlar, biznes shartnomalari va 3 200 kg texnika sig‘imini tahlil qiladi.
          </p>
        </div>

        <div className="flex flex-wrap xl:flex-nowrap items-center gap-2.5 shrink-0">
          {onOpenView && (
            <>
              <button
                type="button"
                onClick={() => onOpenView('simulator')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#14532D] bg-white hover:bg-[#ECFDF3] border border-[#C9DDD0] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>AI simulyator</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onOpenView('heatmap')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#14532D] bg-white hover:bg-[#ECFDF3] border border-[#C9DDD0] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Mahalla xaritasi</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void handleRunSmartPlan()}
            disabled={planning}
            className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#15803D]"
          >
            <Cpu className={`w-4 h-4 ${planning ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{planning ? 'Tahlil qilinmoqda...' : 'AQLLI REJALASHTIRISH'}</span>
          </button>
        </div>
      </div>

      {/* Gemini AI Availability, Operating Mode & Model Selector Bar */}
      {aiStatus && (
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-[#0F1F17]">AI ish rejimi:</span>
              <span
                className={`px-2 py-0.5 rounded-md font-semibold ${
                  aiStatus.mode === 'GEMINI_FAOL'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : aiStatus.mode === 'KVOTA_CHEKLANGAN'
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : 'bg-slate-100 text-slate-700 border border-slate-200'
                }`}
              >
                {GEMINI_MODE_LABELS[aiStatus.mode]}
              </span>
              <span className="text-[#526B5D] font-mono tabular-nums">
                Gemini: {aiStatus.geminiSuccessCount} · Kesh: {aiStatus.cacheHits} · Zaxira: {aiStatus.fallbackCount} · 429: {aiStatus.rateLimit429Count}
              </span>
            </div>
            <p className="text-[11px] text-[#526B5D]">
              Deterministik hisob-kitoblar hech qachon Gemini javobi sifatida ko‘rsatilmaydi. Barcha qarorlar dispetcher tasdig‘ini talab qiladi.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="gemini-model-select" className="text-[#42584C] font-medium">
              Model:
            </label>
            <select
              id="gemini-model-select"
              disabled={updatingAi}
              value={aiStatus.activeModel}
              onChange={(e) => void handleUpdateAiModel(e.target.value)}
              className="h-8 px-2.5 text-xs bg-white border border-[#C9DDD0] rounded-lg"
            >
              {aiStatus.supportedModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.labelUz}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={updatingAi}
              onClick={() => void handleToggleAiCache(!aiStatus.cacheEnabled)}
              className={`h-8 px-2.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                aiStatus.cacheEnabled
                  ? 'bg-[#ECFDF3] text-[#14532D] border-[#BBF7D0]'
                  : 'bg-white text-[#526B5D] border-[#DCE7E0]'
              }`}
            >
              Kesh: {aiStatus.cacheEnabled ? 'Yoqilgan' : 'O‘chirilgan'}
            </button>
          </div>
        </section>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EEF5F0] rounded-lg border border-[#DCE7E0] w-fit max-w-full">
        <button
          type="button"
          onClick={() => setActiveTab('planner')}
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'planner'
              ? 'bg-white text-[#14532D] shadow-xs'
              : 'text-[#42584C] hover:text-[#0F1F17]'
          }`}
        >
          Marshrut rejalashtirish ({proposedRoutes.length} taklif · {activeRoutes.length} faol)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('copilot')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'copilot'
              ? 'bg-white text-[#14532D] shadow-xs'
              : 'text-[#42584C] hover:text-[#0F1F17]'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Virtual AI dispetcher ({(state.copilotHistory ?? []).length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('fleet')}
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'fleet'
              ? 'bg-white text-[#14532D] shadow-xs'
              : 'text-[#42584C] hover:text-[#0F1F17]'
          }`}
        >
          Avtopark boshqaruvi ({state.vehicles.length})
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
          Maxsus buyurtmalar ({state.specialOrders.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('disputes')}
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'disputes'
              ? 'bg-white text-[#14532D] shadow-xs'
              : 'text-[#42584C] hover:text-[#0F1F17]'
          }`}
        >
          E’tirozlar / Nizolar ({openDisputesCount} ochiq)
        </button>
      </div>

      {activeTab === 'disputes' && (
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0F1F17]">
                Aholi xizmat e’tirozlari (nizolar) boshqaruvi
              </h2>
              <p className="text-xs text-[#42584C]">
                Aholi haydovchi tasdig‘iga e’tiroz bildirganda, dispetcher dalil so‘rashi yoki ustuvor qayta xizmat tayinlashi mumkin.
              </p>
            </div>
            <span className="text-xs font-mono text-[#526B5D]">
              Jami: {(state.disputes ?? []).length} ta
            </span>
          </div>

          {(state.disputes ?? []).length === 0 ? (
            <p className="text-sm text-[#526B5D] py-8 text-center border border-dashed border-[#DCE7E0] rounded-lg">
              Hozircha aholi tomonidan ochilgan xizmat e’tirozlari yo‘q.
            </p>
          ) : (
            <div className="divide-y divide-[#E7F0EA]">
              {(state.disputes ?? []).map((dsp) => {
                const hh = state.households.find((h) => h.id === dsp.householdId);
                return (
                  <div key={dsp.id} className="py-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-sm text-[#0F1F17]">
                          {hh?.ownerName ?? dsp.householdId} ({hh?.code ?? '—'})
                        </span>{' '}
                        <span className={statusTone(dsp.status)}>
                          · {DISPUTE_STATUS_LABELS[dsp.status]}
                        </span>
                      </div>
                      <span className="font-mono text-[#526B5D]">
                        {formatDateTime(dsp.createdAt)}
                      </span>
                    </div>
                    <p className="text-[#374B40] bg-[#F7FAF8] border border-[#E7F0EA] rounded-lg p-3">
                      <strong>Aholi sababi:</strong> {dsp.reason}
                    </p>
                    {dsp.dispatcherResolutionNote && (
                      <p className="text-[#14532D]">
                        <strong>Dispetcher izohi:</strong> {dsp.dispatcherResolutionNote}
                      </p>
                    )}
                    {dsp.status !== 'HalQilindi' && (
                      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                        <input
                          type="text"
                          placeholder="Dispetcher qarori yoki izohi..."
                          value={disputeNotes[dsp.id] ?? ''}
                          onChange={(e) =>
                            setDisputeNotes((prev) => ({ ...prev, [dsp.id]: e.target.value }))
                          }
                          className="flex-1 h-9 px-3 border border-[#C9DDD0] rounded-lg"
                        />
                        <button
                          type="button"
                          disabled={busyId === dsp.id}
                          onClick={() => void handleUpdateDispute(dsp.id, 'DalilSoraldi')}
                          className="px-3 h-9 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          Dalil so‘rash
                        </button>
                        <button
                          type="button"
                          disabled={busyId === dsp.id}
                          onClick={() => void handleUpdateDispute(dsp.id, 'TuzatuvchiReys', true)}
                          className="px-3 h-9 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          Qayta xizmat tayinlash
                        </button>
                        <button
                          type="button"
                          disabled={busyId === dsp.id}
                          onClick={() => void handleUpdateDispute(dsp.id, 'HalQilindi')}
                          className="px-3 h-9 text-xs font-semibold text-[#14532D] bg-[#ECFDF3] border border-[#BBF7D0] rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          Hal qilindi
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === 'planner' && (
        <div className="space-y-6">
          {/* Urgent Queue Alert Banner (unresolved breakdown / unserved obligations) */}
          {unresolvedUrgentItems.length > 0 && (
            <section className="bg-red-50 border border-red-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-red-700 shrink-0" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-red-950">
                    Shoshilinch navbat — xizmat ko‘rsatilmagan majburiyatlar ({unresolvedUrgentItems.length} ta)
                  </h2>
                </div>
                <span className="text-xs font-mono font-semibold text-red-900 tabular-nums">
                  Jami: {formatKg(unresolvedUrgentItems.reduce((s, u) => s + u.estimatedKg, 0))}
                </span>
              </div>
              <p className="text-xs text-red-900">
                Ushbu nuqtalar zaxira texnika bo‘lmagani sababli yakunlanmagan holda saqlandi va asl muddatlari yo‘qotilmadi.
                Avtoparkdan texnika bo‘shagach, “AQLLI REJALASHTIRISH” orqali darhol reysga kiritiladi.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {unresolvedUrgentItems.slice(0, 6).map((item) => (
                  <div
                    key={item.id}
                    className="bg-white border border-red-200 rounded-lg p-2.5 text-xs space-y-0.5"
                  >
                    <p className="font-semibold text-[#0F1F17]">{item.label}</p>
                    <p className="text-[#42584C]">
                      {formatKg(item.estimatedKg)} · Muddat:{' '}
                      <span className="font-mono tabular-nums">{formatDateTime(item.mandatoryDeadline)}</span>
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
          {/* Planning Controls & Street Capacity Overview */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-5 bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-4">
              <h2 className="font-display text-base font-bold text-[#0F1F17]">
                Rejalashtirish parametrlari
              </h2>
              <div className="space-y-3">
                <div>
                  <label htmlFor="pref-veh" className="block text-xs font-medium text-[#374B40] mb-1">
                    Asosiy pilot texnika
                  </label>
                  <select
                    id="pref-veh"
                    value={preferredVehicleId}
                    onChange={(e) => setPreferredVehicleId(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-[#C9DDD0] rounded-lg"
                  >
                    {state.vehicles
                      .filter((v) => v.type === 'Maishiy')
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.plateNumber} — {v.model} ({formatKg(v.capacityKg)} · {VEHICLE_STATUS_LABELS[v.status]})
                        </option>
                      ))}
                  </select>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-[#374B40] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeScheduled}
                    onChange={(e) => setIncludeScheduled(e.target.checked)}
                    className="mt-0.5 accent-[#15803D]"
                  />
                  <span>
                    Rejali majburiy muddati yaqinlashgan xonadonlarni ham kiritish (jami {pendingObligations.length} ta nuqta)
                  </span>
                </label>
              </div>

              <div className="pt-3 border-t border-[#E7F0EA] grid grid-cols-3 gap-3 text-center">
                <div>
                  <p className="text-[11px] text-[#526B5D]">Aholi so‘rovi</p>
                  <p className="font-mono font-bold text-lg text-[#0F1F17] tabular-nums">
                    {state.requests.filter((r) => r.status === 'Kutilmoqda').length}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#526B5D]">Biznes majburiyat</p>
                  <p className="font-mono font-bold text-lg text-[#0F1F17] tabular-nums">
                    {state.contracts.filter((c) => c.status === 'Faol' && c.requiresPickup).length}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#526B5D]">Bo‘sh haydovchi</p>
                  <p className="font-mono font-bold text-lg text-[#15803D] tabular-nums">
                    {state.drivers.filter((d) => d.availability === 'Bosh').length}
                  </p>
                </div>
              </div>
            </section>

            {/* Street Load vs 3,200 kg Pilot Capacity */}
            <section className="lg:col-span-7 bg-white border border-[#DCE7E0] rounded-xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-display text-base font-bold text-[#0F1F17]">
                  Ko‘chalar bo‘yicha yuklama (3 200 kg cheklovi)
                </h2>
                <span className="text-xs text-[#526B5D] tabular-nums">
                  Jami: {formatKg(streetLoadSummary.reduce((s, o) => s + o.totalKg, 0))}
                </span>
              </div>

              {streetLoadSummary.length === 0 ? (
                <p className="text-sm text-[#526B5D] py-6 text-center">
                  Barcha joriy majburiyatlar rejalashtirilgan yoki bajarilgan.
                </p>
              ) : (
                <div className="space-y-3">
                  {streetLoadSummary.map((st) => {
                    const exceeds = st.totalKg > 3200;
                    const pct = Math.min(100, Math.round((st.totalKg / 3200) * 100));
                    return (
                      <div key={st.streetName} className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#0F1F17]">
                            {st.streetName}{' '}
                            <span className="font-normal text-[#526B5D]">
                              · {st.mahallaName} · {st.count} nuqta
                            </span>
                          </span>
                          <span className={`font-mono tabular-nums font-semibold ${exceeds ? 'text-amber-700' : 'text-[#14532D]'}`}>
                            {formatKg(st.totalKg)} {exceeds ? '— 3 200 kg dan oshgan (reyslarga bo‘linadi)' : '/ 3 200 kg'}
                          </span>
                        </div>
                        <div className="h-2 bg-[#EEF5F0] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${exceeds ? 'bg-amber-600' : 'bg-[#15803D]'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Gemini AI Plan Summary */}
          {state.lastAiSummary && (
            <section className="bg-white border border-[#C9DDD0] rounded-xl p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-[#15803D]">
                    {state.lastAiSummary.provider === 'Gemini'
                      ? 'Google Gemini AI dispetcher xulosasi'
                      : 'Deterministik sig‘im rejalashtiruvchi xulosasi'}{' '}
                    · {formatDateTime(state.lastAiSummary.generatedAt)}
                  </p>
                  <h2 className="font-display text-lg font-bold text-[#0F1F17]">
                    {state.lastAiSummary.headline}
                  </h2>
                </div>
              </div>

              <p className="text-sm text-[#374B40] leading-relaxed">
                {state.lastAiSummary.summary}
              </p>

              <p className="text-xs text-[#14532D] bg-[#ECFDF3] px-3.5 py-2.5 rounded-lg">
                <strong>Tejamkorlik tavsiyasi:</strong> {state.lastAiSummary.efficiencyTip}
              </p>

              {state.lastAiSummary.riskAlerts.length > 0 && (
                <ul className="space-y-1.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-3.5">
                  {state.lastAiSummary.riskAlerts.map((alert, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                      <span>{alert}</span>
                    </li>
                  ))}
                </ul>
              )}

              {state.lastAiSummary.geminiError && (
                <p className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg p-3">
                  {state.lastAiSummary.geminiError}
                </p>
              )}
            </section>
          )}

          {/* Proposed Routes (Approve / Edit / Reject) */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0F1F17]">
                Taklif qilingan marshrutlar ({proposedRoutes.length})
              </h2>
              {proposedRoutes.length === 0 && (
                <span className="text-xs text-[#526B5D]">
                  Yangi taklif olish uchun yuqoridagi “AQLLI REJALASHTIRISH” tugmasini bosing.
                </span>
              )}
            </div>

            {proposedRoutes.length === 0 ? (
              <div className="bg-white border border-dashed border-[#C9DDD0] rounded-xl p-8 text-center">
                <p className="text-sm text-[#42584C] mb-3">
                  Hozircha tasdiqlanmagan AI marshrut takliflari yo‘q.
                </p>
                <button
                  type="button"
                  onClick={() => void handleRunSmartPlan()}
                  disabled={planning}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>AQLLI REJALASHTIRISH ni ishga tushirish</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {proposedRoutes.map((route) => {
                  const vehicle = state.vehicles.find((v) => v.id === route.vehicleId);
                  const driver = state.drivers.find((d) => d.id === route.driverId);
                  const cap = vehicle?.capacityKg ?? 3200;
                  const fillPct = Math.min(100, Math.round((route.totalEstimatedKg / cap) * 100));
                  const isEditing = editingRouteId === route.id;
                  const isExpanded = expandedStopsRouteId === route.id;

                  return (
                    <article
                      key={route.id}
                      className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-4"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#526B5D]">
                            <span className="font-mono font-semibold text-[#14532D]">{route.code}</span>
                            <span aria-hidden="true">·</span>
                            <span>{route.aiProvider === 'Gemini' ? 'Gemini AI' : 'Deterministik'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{route.stops.length} nuqta</span>
                            {route.requiresUnloadBeforeNextTrip && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-700 font-medium">
                                  Keyingi reysdan oldin yuk tushirish majburiy
                                </span>
                              </>
                            )}
                          </div>
                          <h3 className="font-display text-lg font-bold text-[#0F1F17]">
                            {route.title}
                          </h3>
                          <p className="text-xs text-[#42584C]">
                            Texnika: <strong>{vehicle?.plateNumber}</strong> ({vehicle?.model}) · Haydovchi:{' '}
                            <strong>{driver?.fullName ?? 'Tayinlanmagan'}</strong> · Masofa:{' '}
                            <span className="font-mono tabular-nums">{route.estimatedDistanceKm} km</span> · Taxminiy yoqilg‘i:{' '}
                            <span className="font-mono tabular-nums">{route.estimatedFuelL} L</span>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleApproveRoute(route.id)}
                            disabled={busyId === route.id}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Tasdiqlash</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => (isEditing ? setEditingRouteId(null) : openEditRoute(route))}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#374B40] bg-[#F7FAF8] hover:bg-[#ECFDF3] border border-[#DCE7E0] rounded-lg cursor-pointer whitespace-nowrap"
                          >
                            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Tahrirlash</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRejectRoute(route.id)}
                            disabled={busyId === route.id}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Rad etish</span>
                          </button>
                        </div>
                      </div>

                      {/* Capacity bar */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-[#526B5D]">Sig‘im bandligi (ortiqcha yuklash bloklangan)</span>
                          <span className="font-mono font-semibold tabular-nums text-[#0F1F17]">
                            {formatKg(route.totalEstimatedKg)} / {formatKg(cap)} ({fillPct}%)
                          </span>
                        </div>
                        <div className="h-2 bg-[#EEF5F0] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#15803D] rounded-full"
                            style={{ width: `${fillPct}%` }}
                          />
                        </div>
                      </div>

                      {route.aiRationale && (
                        <p className="text-xs text-[#374B40] bg-[#F7FAF8] px-3.5 py-2.5 rounded-lg border border-[#E7F0EA]">
                          {route.aiRationale}
                        </p>
                      )}

                      {/* Inline Edit Panel */}
                      {isEditing && (
                        <div className="p-4 bg-[#F7FAF8] border border-[#C9DDD0] rounded-lg grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div>
                            <label htmlFor={`edit-title-${route.id}`} className="block text-xs font-medium text-[#374B40] mb-1">
                              Marshrut nomi
                            </label>
                            <input
                              id={`edit-title-${route.id}`}
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="w-full h-9 px-2.5 text-xs bg-white border border-[#C9DDD0] rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor={`edit-veh-${route.id}`} className="block text-xs font-medium text-[#374B40] mb-1">
                              Texnika
                            </label>
                            <select
                              id={`edit-veh-${route.id}`}
                              value={editVehicleId}
                              onChange={(e) => setEditVehicleId(e.target.value)}
                              className="w-full h-9 px-2.5 text-xs bg-white border border-[#C9DDD0] rounded-lg"
                            >
                              {state.vehicles
                                .filter((v) => v.type === 'Maishiy' && v.status !== 'Buzilgan')
                                .map((v) => (
                                  <option key={v.id} value={v.id}>
                                    {v.plateNumber} ({formatKg(v.capacityKg)})
                                  </option>
                                ))}
                            </select>
                          </div>
                          <div>
                            <label htmlFor={`edit-drv-${route.id}`} className="block text-xs font-medium text-[#374B40] mb-1">
                              Haydovchi
                            </label>
                            <select
                              id={`edit-drv-${route.id}`}
                              value={editDriverId}
                              onChange={(e) => setEditDriverId(e.target.value)}
                              className="w-full h-9 px-2.5 text-xs bg-white border border-[#C9DDD0] rounded-lg"
                            >
                              {state.drivers.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.fullName} ({DRIVER_AVAIL_LABELS[d.availability]})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="md:col-span-3 flex justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setEditingRouteId(null)}
                              className="px-3 py-1.5 text-xs font-medium text-[#42584C] hover:text-[#0F1F17] cursor-pointer"
                            >
                              Bekor qilish
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSaveRouteEdit(route.id)}
                              disabled={busyId === route.id}
                              className="px-4 py-1.5 text-xs font-semibold text-white bg-[#15803D] rounded-lg cursor-pointer"
                            >
                              O‘zgarishlarni saqlash
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Expandable Stops List */}
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedStopsRouteId(isExpanded ? null : route.id)
                          }
                          aria-expanded={isExpanded}
                          className="text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
                        >
                          {isExpanded
                            ? 'Nuqtalar ro‘yxatini yashirish'
                            : `Barcha ${route.stops.length} ta nuqtani ko‘rish (so‘rovlar va muddatlar)`}
                        </button>

                        {isExpanded && (
                          <div className="mt-3 overflow-x-auto border border-[#E7F0EA] rounded-lg">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-[#F7FAF8] text-[#526B5D] border-b border-[#E7F0EA]">
                                <tr>
                                  <th className="py-2 px-3 font-medium">#</th>
                                  <th className="py-2 px-3 font-medium">Manzil / Xonadon</th>
                                  <th className="py-2 px-3 font-medium">Asos</th>
                                  <th className="py-2 px-3 font-medium text-right">Taxminiy vazn</th>
                                  <th className="py-2 px-3 font-medium">Majburiy muddat</th>
                                  <th className="py-2 px-3 font-medium text-right">Amal</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#E7F0EA]">
                                {route.stops.map((stop, idx) => (
                                  <tr key={stop.id} className="hover:bg-[#FAFCFB]">
                                    <td className="py-2 px-3 font-mono text-[#526B5D]">{idx + 1}</td>
                                    <td className="py-2 px-3 font-medium text-[#0F1F17]">{stop.label}</td>
                                    <td className="py-2 px-3 text-[#42584C]">{stop.notes ?? 'Rejali'}</td>
                                    <td className="py-2 px-3 font-mono tabular-nums text-right">
                                      {formatKg(stop.estimatedKg)}
                                    </td>
                                    <td className="py-2 px-3 font-mono tabular-nums text-[#42584C]">
                                      {formatDateTime(stop.mandatoryDeadline)}
                                    </td>
                                    <td className="py-2 px-3 text-right">
                                      <button
                                        type="button"
                                        onClick={() => void handleRemoveStopFromRoute(route.id, stop.id)}
                                        disabled={busyId === stop.id}
                                        className="text-red-700 hover:underline cursor-pointer"
                                      >
                                        Olib tashlash
                                      </button>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Active & Breakdown Routes */}
          {activeRoutes.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-lg font-bold text-[#0F1F17]">
                Tasdiqlangan, ijrodagi va nosoz reyslar ({activeRoutes.length})
              </h2>
              <div className="space-y-3">
                {activeRoutes.map((route) => {
                  const veh = state.vehicles.find((v) => v.id === route.vehicleId);
                  const drv = state.drivers.find((d) => d.id === route.driverId);
                  const doneCount = route.stops.filter(
                    (s) => s.status === 'Olindi' || s.status === 'ChiqindiYoq'
                  ).length;
                  const recs =
                    route.status === 'Buzilgan' && route.breakdownInfo && !route.breakdownInfo.reassignedRouteId
                      ? recommendAlternativeVehicles(
                          state,
                          route.vehicleId,
                          route.breakdownInfo.remainingWeightKg,
                          route.mahallaIds
                        )
                      : [];

                  return (
                    <div
                      key={route.id}
                      className="bg-white border border-[#DCE7E0] rounded-xl p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-[#14532D]">{route.code}</span>
                            <span aria-hidden="true">·</span>
                            <span className={statusTone(route.status)}>
                              {ROUTE_STATUS_LABELS[route.status]}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#526B5D] tabular-nums">
                              {doneCount}/{route.stops.length} nuqta bajarilgan
                            </span>
                          </div>
                          <h3 className="font-display font-bold text-[#0F1F17]">{route.title}</h3>
                          <p className="text-xs text-[#42584C]">
                            {veh?.plateNumber} ({drv?.fullName ?? 'Haydovchisiz'}) · Reja:{' '}
                            <span className="font-mono tabular-nums">{formatKg(route.totalEstimatedKg)}</span> · Haqiqiy:{' '}
                            <span className="font-mono tabular-nums">{formatKg(route.totalActualKg)}</span>
                          </p>
                        </div>
                      </div>

                      {route.status === 'Buzilgan' && route.breakdownInfo && (
                        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg space-y-2.5">
                          <p className="text-xs text-red-900 font-semibold">
                            Nosozlik sababi: {route.breakdownInfo.reason} · Saqlangan yig‘imlar:{' '}
                            {route.breakdownInfo.preservedStopCount} ta · Qolgan nuqtalar:{' '}
                            {route.breakdownInfo.remainingStopCount} ta ({formatKg(route.breakdownInfo.remainingWeightKg)})
                          </p>
                          {(route.breakdownInfo.affectedHouseholdsNotifiedCount ?? 0) > 0 && (
                            <p className="text-xs text-red-900">
                              Ta’sirlangan {route.breakdownInfo.affectedHouseholdsNotifiedCount} ta xonadonga
                              kechikish va tiklash haqida bildirishnoma yuborildi. Asl majburiy muddatlar saqlandi.
                            </p>
                          )}
                          {route.breakdownInfo.reassignedRouteId ? (
                            <p className="text-xs text-emerald-800 font-medium">
                              Qolgan nuqtalar zaxira mashinaga tasdiqlangan holda o‘tkazilgan.
                            </p>
                          ) : (route.breakdownInfo.proposedRecoveryRouteIds?.length ?? 0) > 0 ? (
                            <p className="text-xs text-amber-900 font-medium bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                              {route.breakdownInfo.proposedRecoveryRouteIds?.length} ta ko‘p reysli tiklash taklifi yaratildi —
                              yuqoridagi “Taklif qilingan marshrutlar” bo‘limidan dispetcher tasdig‘ini bering.
                            </p>
                          ) : (route.breakdownInfo.placedInUrgentQueueCount ?? 0) > 0 ? (
                            <p className="text-xs text-red-900 font-medium">
                              Mos zaxira texnika mavjud emasligi sababli {route.breakdownInfo.placedInUrgentQueueCount} ta
                              nuqta “Shoshilinch navbat”ga joylashtirildi (yakunlangan deb belgilanmadi).
                            </p>
                          ) : recs.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {recs.map((rec) => (
                                <button
                                  key={rec.vehicle.id}
                                  type="button"
                                  onClick={() => void handleReassignBrokenRoute(route.id, rec.vehicle.id, true)}
                                  disabled={busyId === route.id}
                                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                                >
                                  {rec.vehicle.plateNumber} uchun tiklash taklifini yaratish ({formatKg(rec.availableCapacityKg)} bo‘sh)
                                </button>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-red-800">
                              Mos zaxira texnika topilmadi — Avtopark bo‘limidan holatni yangilang.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {activeTab === 'copilot' && (
        <section className="space-y-5">
          <div className="bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#15803D]">
                  Gemini Function Calling · Deterministik operatsion funksiyalar · Dispetcher tasdig‘i majburiy
                </p>
                <h2 className="font-display text-lg font-bold text-[#0F1F17] mt-0.5">
                  Virtual AI dispetcher (Operatsion kopilot)
                </h2>
                <p className="text-xs text-[#42584C] mt-1">
                  Haqiqiy talab, muddati o‘tgan majburiyatlar, bo‘sh sig‘im, ko‘chalarni reyslarga bo‘lish,
                  yuk tushirish, nosozlikdan tiklash, maxsus buyurtmalar, biznes shartnomalari va iqtisodiy
                  samaradorlikni bevosita tizim holatidan tahlil qiladi.
                </p>
              </div>
            </div>

            {/* Quick operational prompts */}
            <div className="flex flex-wrap gap-2">
              {COPILOT_QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={copilotBusy}
                  onClick={() => void handleAskCopilot(q)}
                  className="px-3 py-1.5 text-xs font-medium text-[#14532D] bg-[#F4F9F6] hover:bg-[#ECFDF3] border border-[#DCE7E0] rounded-lg text-left transition-colors cursor-pointer disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>

            {/* Input Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAskCopilot();
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <input
                type="text"
                aria-label="Virtual AI dispetcherga topshiriq yozing"
                value={copilotInput}
                onChange={(e) => setCopilotInput(e.target.value)}
                placeholder="Masalan: Bugungi muddati o‘tgan xonadonlar va 3 200 kg mashina sig‘imi bo‘yicha kunlik reja tuz..."
                className="flex-1 h-11 px-3.5 text-sm bg-white border border-[#C9DDD0] rounded-lg focus:outline-none focus:border-[#15803D]"
              />
              <button
                type="submit"
                disabled={copilotBusy || !copilotInput.trim()}
                className="h-11 inline-flex items-center justify-center gap-2 px-5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>{copilotBusy ? 'Tahlil qilinmoqda...' : 'Tahlil so‘rash'}</span>
              </button>
            </form>
          </div>

          {/* Copilot Conversation History */}
          <div className="space-y-4">
            {(state.copilotHistory ?? []).length === 0 ? (
              <div className="bg-white border border-dashed border-[#C9DDD0] rounded-xl p-8 text-center">
                <p className="text-sm text-[#42584C]">
                  Hali muloqot boshlanmagan. Yuqoridagi tezkor topshiriqlardan birini bosing yoki o‘z savolingizni yozing.
                </p>
              </div>
            ) : (
              [...(state.copilotHistory ?? [])].reverse().map((msg) => (
                <article
                  key={msg.id}
                  className={`rounded-xl p-5 border ${
                    msg.role === 'user'
                      ? 'bg-[#F4F9F6] border-[#DCE7E0]'
                      : 'bg-white border-[#C9DDD0]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#526B5D] mb-2">
                    <span className="font-semibold text-[#0F1F17]">
                      {msg.role === 'user'
                        ? 'Dispetcher so‘rovi'
                        : msg.provider === 'Gemini'
                          ? 'Virtual AI dispetcher (Gemini + Deterministik funksiyalar)'
                          : 'Virtual AI dispetcher (Deterministik tahlil)'}
                    </span>
                    <span className="font-mono tabular-nums">{formatDateTime(msg.createdAt)}</span>
                  </div>

                  <p className="text-sm text-[#0F1F17] whitespace-pre-line leading-relaxed">
                    {msg.text}
                  </p>

                  {msg.toolsCalled && msg.toolsCalled.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-[#E7F0EA]">
                      <p className="text-[11px] font-semibold text-[#526B5D] mb-1.5">
                        Bajarilgan deterministik funksiyalar:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {msg.toolsCalled.map((toolName, i) => (
                          <span
                            key={`${msg.id}-tr-${i}`}
                            className="text-xs font-mono font-semibold text-[#14532D] bg-[#F7FAF8] border border-[#E7F0EA] rounded-md px-2.5 py-1"
                          >
                            {toolName}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {msg.economicSummary && (
                    <p className="mt-3 text-xs text-[#14532D] bg-[#ECFDF3] px-3.5 py-2.5 rounded-lg">
                      <strong>Iqtisodiy samaradorlik izohi:</strong> {msg.economicSummary}
                    </p>
                  )}

                  {msg.riskAlerts && msg.riskAlerts.length > 0 && (
                    <ul className="mt-3 space-y-1 text-xs text-amber-950 bg-amber-50 border border-amber-200 rounded-lg p-3">
                      {msg.riskAlerts.map((alert, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                          <span>{alert}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {msg.proposal && (
                    <div className="mt-4 pt-3 border-t border-[#E7F0EA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-xs">
                        <p className="font-semibold text-[#0F1F17]">{msg.proposal.label}</p>
                        <p className="text-[#42584C] mt-0.5">{msg.proposal.description}</p>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === `prop-${msg.proposal.type}`}
                        onClick={() => void handleExecuteProposal(msg.proposal!)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Taklifni tasdiqlash</span>
                      </button>
                    </div>
                  )}

                  {msg.geminiError && (
                    <p className="mt-2.5 text-[11px] text-amber-800">{msg.geminiError}</p>
                  )}
                </article>
              ))
            )}
          </div>
        </section>
      )}

      {activeTab === 'fleet' && (
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F1F17]">
              Avtopark sig‘imi, yoqilg‘i va mahalla biriktiruvi
            </h2>
            <p className="text-xs text-[#42584C] mt-0.5">
              Bitta mashina ikkita mahallaga xizmat ko‘rsatishi mumkin. Pilot texnika standart sig‘imi — 3 200 kg.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {state.vehicles.map((v) => {
              const draft = getFleetDraft(v);
              return (
                <div key={v.id} className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <Truck className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
                        <h3 className="font-mono font-bold text-base text-[#0F1F17]">{v.plateNumber}</h3>
                      </div>
                      <p className="text-xs text-[#42584C]">{v.model} · {v.type}</p>
                    </div>
                    <span className={`text-xs ${statusTone(v.status)}`}>
                      {VEHICLE_STATUS_LABELS[v.status]}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor={`cap-${v.id}`} className="block text-[11px] font-medium text-[#526B5D] mb-1">
                        Sig‘im (kg)
                      </label>
                      <input
                        id={`cap-${v.id}`}
                        type="number"
                        min={500}
                        max={25000}
                        value={draft.capacityKg}
                        onChange={(e) => updateFleetDraft(v, { capacityKg: Number(e.target.value) })}
                        className="w-full h-9 px-2.5 text-xs font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor={`load-${v.id}`} className="block text-[11px] font-medium text-[#526B5D] mb-1">
                        Joriy yuklama (kg)
                      </label>
                      <input
                        id={`load-${v.id}`}
                        type="number"
                        min={0}
                        max={draft.capacityKg}
                        value={draft.currentLoadKg}
                        onChange={(e) => updateFleetDraft(v, { currentLoadKg: Number(e.target.value) })}
                        className="w-full h-9 px-2.5 text-xs font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor={`fuel-${v.id}`} className="block text-[11px] font-medium text-[#526B5D] mb-1">
                        Yoqilg‘i (L/100km)
                      </label>
                      <input
                        id={`fuel-${v.id}`}
                        type="number"
                        step="0.1"
                        min={5}
                        max={80}
                        value={draft.fuelConsumptionPer100Km}
                        onChange={(e) =>
                          updateFleetDraft(v, { fuelConsumptionPer100Km: Number(e.target.value) })
                        }
                        className="w-full h-9 px-2.5 text-xs font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor={`stat-${v.id}`} className="block text-[11px] font-medium text-[#526B5D] mb-1">
                        Holati
                      </label>
                      <select
                        id={`stat-${v.id}`}
                        value={draft.status}
                        onChange={(e) =>
                          updateFleetDraft(v, { status: e.target.value as VehicleStatus })
                        }
                        className="w-full h-9 px-2 text-xs bg-white border border-[#C9DDD0] rounded-lg"
                      >
                        <option value="Faol">Faol</option>
                        <option value="Zaxira">Zaxira</option>
                        <option value="Buzilgan">Buzilgan</option>
                        <option value="Tamirda">Ta’mirda</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor={`drv-${v.id}`} className="block text-[11px] font-medium text-[#526B5D] mb-1">
                      Biriktirilgan haydovchi
                    </label>
                    <select
                      id={`drv-${v.id}`}
                      value={draft.driverId}
                      onChange={(e) => updateFleetDraft(v, { driverId: e.target.value })}
                      className="w-full h-9 px-2 text-xs bg-white border border-[#C9DDD0] rounded-lg"
                    >
                      <option value="">Tayinlanmagan</option>
                      {state.drivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.fullName} ({DRIVER_AVAIL_LABELS[d.availability]})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <span className="block text-[11px] font-medium text-[#526B5D] mb-1.5">
                      Biriktirilgan mahallalar
                    </span>
                    <div className="space-y-1.5">
                      {state.mahallas.map((m) => {
                        const checked = draft.assignedMahallaIds.includes(m.id);
                        return (
                          <label key={m.id} className="flex items-center gap-2 text-xs text-[#374B40] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...draft.assignedMahallaIds, m.id]
                                  : draft.assignedMahallaIds.filter((id) => id !== m.id);
                                updateFleetDraft(v, { assignedMahallaIds: next });
                              }}
                              className="accent-[#15803D]"
                            />
                            <span>{m.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleSaveFleetVehicle(v)}
                    disabled={busyId === v.id}
                    className="w-full py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {busyId === v.id ? 'Saqlanmoqda...' : 'Parametrlarni saqlash'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {activeTab === 'special' && (
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0F1F17]">
                Maxsus chiqindi buyurtmalari boshqaruvi
              </h2>
              <p className="text-xs text-[#42584C]">
                Narx taklifi yuborish, mijoz roziligidan so‘ng faqat mos Maxsus texnikani tayinlash va yakunlash.
              </p>
            </div>
            <Package className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
          </div>

          <div className="divide-y divide-[#E7F0EA]">
            {state.specialOrders.map((order) => (
              <div key={order.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#0F1F17]">
                        {order.wasteType === 'Qurilish' ? 'Qurilish chiqindisi' : 'Yirik gabaritli'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{order.requesterType}: {order.requesterName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatKg(order.estimatedKg)}</span>
                      <span aria-hidden="true">·</span>
                      <span className={statusTone(order.status)}>
                        {SPECIAL_STATUS_LABELS[order.status]}
                      </span>
                    </div>
                    <p className="text-xs text-[#42584C] mt-1">
                      Manzil: {order.address} — {order.description}
                    </p>
                    {order.quotedPriceUzs && (
                      <p className="text-xs font-semibold text-[#14532D] mt-1 tabular-nums">
                        Taklif qilingan narx: {formatUzs(order.quotedPriceUzs)}
                      </p>
                    )}
                  </div>
                </div>

                {order.status === 'Yangi' && (
                  <div className="flex flex-wrap items-end gap-3 bg-[#F7FAF8] p-3 rounded-lg border border-[#E7F0EA]">
                    <div>
                      <label htmlFor={`qp-${order.id}`} className="block text-[11px] font-medium text-[#526B5D] mb-1">
                        Narx taklifi (so‘m)
                      </label>
                      <input
                        id={`qp-${order.id}`}
                        type="number"
                        step={10000}
                        value={
                          quotePrices[order.id] ??
                          Math.max(250000, Math.round((order.estimatedKg / 1000) * 360000))
                        }
                        onChange={(e) =>
                          setQuotePrices((p) => ({ ...p, [order.id]: Number(e.target.value) }))
                        }
                        className="h-9 w-40 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#C9DDD0] rounded-lg"
                      />
                    </div>
                    <div className="flex-1 min-w-[200px]">
                      <label htmlFor={`qn-${order.id}`} className="block text-[11px] font-medium text-[#526B5D] mb-1">
                        Izoh
                      </label>
                      <input
                        id={`qn-${order.id}`}
                        type="text"
                        value={quoteNotes[order.id] ?? ''}
                        onChange={(e) =>
                          setQuoteNotes((p) => ({ ...p, [order.id]: e.target.value }))
                        }
                        placeholder="Maxsus texnika va yuklash xizmati narxi"
                        className="h-9 w-full px-2.5 text-xs bg-white border border-[#C9DDD0] rounded-lg"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSendQuote(order.id, order.estimatedKg)}
                      disabled={busyId === order.id}
                      className="h-9 px-4 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      Narx taklifini yuborish
                    </button>
                  </div>
                )}

                {order.status === 'QabulQilindi' && (
                  <div className="flex flex-wrap items-center gap-3 bg-[#ECFDF3] p-3 rounded-lg border border-[#BBF7D0]">
                    <select
                      aria-label="Mos maxsus texnika"
                      value={assignVehicles[order.id] ?? specialVehicles[0]?.id ?? ''}
                      onChange={(e) =>
                        setAssignVehicles((p) => ({ ...p, [order.id]: e.target.value }))
                      }
                      className="h-9 px-2.5 text-xs bg-white border border-[#C9DDD0] rounded-lg"
                    >
                      {specialVehicles.map((sv) => (
                        <option key={sv.id} value={sv.id}>
                          {sv.plateNumber} — {sv.model} ({formatKg(sv.capacityKg)})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleAssignSpecial(order.id)}
                      disabled={busyId === order.id}
                      className="h-9 px-4 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      Maxsus texnikani tayinlash
                    </button>
                  </div>
                )}

                {order.status === 'Tayinlandi' && (
                  <div className="flex items-center justify-between bg-[#F7FAF8] p-3 rounded-lg border border-[#E7F0EA]">
                    <span className="text-xs text-[#374B40]">
                      Biriktirilgan texnika:{' '}
                      <strong>
                        {state.vehicles.find((v) => v.id === order.assignedVehicleId)?.plateNumber}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCompleteSpecial(order.id, order.estimatedKg)}
                      disabled={busyId === order.id}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                    >
                      Buyurtmani yakunlash
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
