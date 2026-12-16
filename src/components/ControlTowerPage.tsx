import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  Building2,
  Clock,
  Cpu,
  ExternalLink,
  Package,
  Scale,
  ShieldAlert,
  Sparkles,
  Truck,
  Users,
} from 'lucide-react';
import type { AppState, AppViewId, ServicePointCategory } from '../shared/types';
import {
  computeLegalComplianceReport,
  formatDeadlineCountdownUz,
  SERVICE_CATEGORY_LABELS,
} from '../shared/compliance';
import {
  buildPendingObligations,
  computeStreetHeatmapMetrics,
  type HeatmapStatusColor,
} from '../shared/planner';
import { runRouteComparisonSimulation } from '../shared/simulator';
import { isVehicleEligibleForRouting } from '../shared/maintenance';
import { api, type StateEnvelope } from '../lib/api';
import {
  DRIVER_AVAIL_LABELS,
  ROUTE_STATUS_LABELS,
  SPECIAL_STATUS_LABELS,
  VEHICLE_STATUS_LABELS,
  formatDateTime,
  formatKg,
  statusTone,
} from '../lib/format';

interface ControlTowerPageProps {
  state: AppState;
  onSync: (env: StateEnvelope, message?: string) => void;
  onError: (msg: string) => void;
  onOpenView: (view: AppViewId) => void;
}

const COLOR_HEX: Record<HeatmapStatusColor, string> = {
  green: '#15803D',
  yellow: '#D97706',
  red: '#DC2626',
  purple: '#7E22CE',
  blue: '#2563EB',
};

export function ControlTowerPage({
  state,
  onSync,
  onError,
  onOpenView,
}: ControlTowerPageProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [planning, setPlanning] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  const compliance = useMemo(() => computeLegalComplianceReport(state), [state]);
  const heatmap = useMemo(() => computeStreetHeatmapMetrics(state), [state]);
  const obligations = useMemo(
    () => buildPendingObligations(state, { includeScheduledHouseholds: true }),
    [state]
  );
  const simulation = useMemo(() => runRouteComparisonSimulation(state), [state]);

  const [maxDays, setMaxDays] = useState<Record<ServicePointCategory, number>>(
    state.legalComplianceConfig.maxDaysByCategory
  );
  const [alertHours, setAlertHours] = useState<number>(
    state.legalComplianceConfig.alertBeforeHours
  );

  useEffect(() => {
    setMaxDays(state.legalComplianceConfig.maxDaysByCategory);
    setAlertHours(state.legalComplianceConfig.alertBeforeHours);
  }, [state.legalComplianceConfig]);

  // Active real GPS telemetry entries (strictly real permission-based GPS only)
  const activeRealGps = useMemo(
    () =>
      Object.values(state.driverTelemetry ?? {}).filter(
        (t) => t.shiftActive && t.source === 'HAQIQIY_GPS'
      ),
    [state.driverTelemetry]
  );

  const eligibleVehicles = state.vehicles.filter((v) => isVehicleEligibleForRouting(v));
  const brokenOrMaintVehicles = state.vehicles.filter((v) => !isVehicleEligibleForRouting(v));
  const totalCapacityKg = eligibleVehicles.reduce((s, v) => s + v.capacityKg, 0);
  const remainingCapacityKg = eligibleVehicles.reduce(
    (s, v) => s + Math.max(0, v.capacityKg - v.currentLoadKg),
    0
  );
  const activeRoutes = state.routes.filter(
    (r) => r.status === 'Tasdiqlangan' || r.status === 'Jarayonda'
  );
  const proposedRoutes = state.routes.filter((r) => r.status === 'Taklif');
  const brokenRoutes = state.routes.filter((r) => r.status === 'Buzilgan');
  const availableDrivers = state.drivers.filter((d) => d.availability === 'Bosh');
  const openSpecialOrders = state.specialOrders.filter(
    (o) => o.status !== 'Tasdiqlangan' && o.status !== 'RadEtilgan'
  );
  const activeContracts = state.contracts.filter((c) => c.status === 'Faol');

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: [41.322, 69.254],
      zoom: 12,
      scrollWheelZoom: false,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 18,
    }).addTo(map);
    layerGroupRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Draw streets & ONLY real GPS markers using safe text tooltips (no HTML string interpolation)
  useEffect(() => {
    const layer = layerGroupRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const st of heatmap.streets) {
      if (st.coordinates.length < 2) continue;
      const line = L.polyline(st.coordinates, {
        color: COLOR_HEX[st.statusColor],
        weight: 6,
        opacity: 0.9,
      });
      line.bindTooltip(
        `${st.streetName} (${st.mahallaName}) — ${st.overdueCount} muddati o‘tgan, ${st.estimatedWasteKg} kg`,
        { sticky: true }
      );
      line.addTo(layer);
    }

    for (const gps of activeRealGps) {
      const drv = state.drivers.find((d) => d.id === gps.driverId);
      const veh = state.vehicles.find((v) => v.id === gps.vehicleId);
      const marker = L.circleMarker([gps.lat, gps.lng], {
        radius: 9,
        color: '#14532D',
        fillColor: '#16A34A',
        fillOpacity: 0.95,
        weight: 2,
      });
      marker.bindTooltip(
        `HAQIQIY GPS: ${veh?.plateNumber ?? 'Texnika'} (${drv?.fullName ?? gps.driverId}) ±${gps.accuracyMeters} m`,
        { permanent: false }
      );
      marker.addTo(layer);
    }
  }, [heatmap.streets, activeRealGps, state.drivers, state.vehicles]);

  const handleRunSmartPlan = async () => {
    setPlanning(true);
    try {
      const env = await api.runSmartPlan({ includeScheduledHouseholds: true });
      onSync(
        env,
        'Boshqaruv minorasidan AQLLI REJALASHTIRISH bajarildi. Takliflar AI dispetcher panelida tasdiq kutmoqda.'
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Rejalashtirishda xatolik');
    } finally {
      setPlanning(false);
    }
  };

  const handleSaveLegalConfig = async (e: FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const env = await api.updateComplianceConfig({
        maxDaysByCategory: maxDays,
        alertBeforeHours: alertHours,
      });
      onSync(env, 'Qonuniy muddatlar (VMQ 95 / 648) sozlamalari yangilandi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Sozlamalarni saqlashda xatolik');
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#DCE7E0]">
        <div>
          <p className="text-xs font-medium text-[#15803D] mb-1">
            OlibKet Control Tower · Yagona dispetcher boshqaruv markazi
          </p>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
            OlibKet boshqaruv minorasi
          </h1>
          <p className="text-sm text-[#42584C] mt-1">
            Barcha indikatorlar real vaqtdagi operatsion bazaga ulangan: qonuniy muddatlar (VMQ
            95/648), texnika sig‘imi, nosozliklar, maxsus buyurtmalar va AI tavsiyalari.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRunSmartPlan()}
            disabled={planning}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>{planning ? 'Hisoblanmoqda...' : 'AQLLI REJALASHTIRISH'}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenView('dispetcher')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#14532D] bg-[#ECFDF3] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Cpu className="w-4 h-4" aria-hidden="true" />
            <span>AI dispetcherga o‘tish</span>
          </button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#526B5D] mb-1">
            <span>Qonuniy muvofiqlik (VMQ 95/648)</span>
            <Scale className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
          </div>
          <p className="font-display text-2xl font-bold text-[#0F1F17] tabular-nums">
            {compliance.compliancePercent}%
          </p>
          <p className="text-xs text-[#42584C] mt-1 tabular-nums">
            Muddati o‘tgan: <strong className="text-red-700">{compliance.overdueCount}</strong> ·
            Yaqinlashmoqda: <strong className="text-amber-700">{compliance.approachingCount}</strong>
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#526B5D] mb-1">
            <span>Texnika va qoldiq sig‘im</span>
            <Truck className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
          </div>
          <p className="font-display text-2xl font-bold text-[#0F1F17] tabular-nums">
            {eligibleVehicles.length}/{state.vehicles.length} tayyor
          </p>
          <p className="text-xs text-[#42584C] mt-1 tabular-nums">
            Bo‘sh sig‘im: <strong>{formatKg(remainingCapacityKg)}</strong> / {formatKg(totalCapacityKg)}
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#526B5D] mb-1">
            <span>Kutilayotgan majburiyatlar</span>
            <Clock className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
          </div>
          <p className="font-display text-2xl font-bold text-[#0F1F17] tabular-nums">
            {obligations.length} nuqta
          </p>
          <p className="text-xs text-[#42584C] mt-1 tabular-nums">
            Faol reys: <strong>{activeRoutes.length}</strong> · AI taklifi: {proposedRoutes.length}
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#526B5D] mb-1">
            <span>Taxminiy operatsion samaradorlik</span>
            <Sparkles className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
          </div>
          <p className="font-display text-2xl font-bold text-[#15803D] tabular-nums">
            {simulation.optimized.vehicleUtilizationPercent}% sig‘im
          </p>
          <p className="text-xs text-[#42584C] mt-1 tabular-nums">
            TAXMINIY · Masofa farqi: {simulation.deltas.distanceSavedKm.toFixed(1)} km · Yoqilg‘i:{' '}
            {simulation.deltas.fuelSavedL.toFixed(1)} L
          </p>
        </div>
      </div>

      {/* Live Map + Fleet/Driver Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F1F17]">
                Jonli operatsion xarita (ko‘chalar va haqiqiy GPS)
              </h2>
              <p className="text-xs text-[#526B5D]">
                Ko‘cha zonalari: SINTETIK_DEMO · Faol haqiqiy haydovchi GPS signallari:{' '}
                <strong className="font-mono">{activeRealGps.length} ta</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenView('heatmap')}
              className="text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
            >
              To‘liq issiqlik xaritasi
            </button>
          </div>

          <div
            ref={mapContainerRef}
            className="w-full h-[320px] rounded-lg border border-[#DCE7E0] overflow-hidden z-0"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#526B5D]">
            <span>
              Binafsha: Muddati o‘tgan · Qizil: Yig‘im zarur · Ko‘k: Reys tayinlangan · Yashil:
              Bajarilgan
            </span>
            <span>
              {activeRealGps.length === 0
                ? 'Hozircha faol haqiqiy GPS yo‘q (Haydovchi panelidan yoqiladi).'
                : 'Yashil nuqtalar: ruxsat etilgan haqiqiy GPS.'}
            </span>
          </div>
        </section>

        {/* Fleet, Drivers, Breakdowns & Orders Snapshot */}
        <section className="lg:col-span-5 bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-4">
          <h2 className="font-display text-base font-bold text-[#0F1F17]">
            Avtopark, haydovchilar va favqulodda holatlar
          </h2>

          <div className="space-y-2.5">
            {state.vehicles.map((v) => {
              const pct = Math.min(100, Math.round((v.currentLoadKg / v.capacityKg) * 100));
              const drv = state.drivers.find((d) => d.id === v.driverId);
              return (
                <div key={v.id} className="p-3 bg-[#F7FAF8] border border-[#E7F0EA] rounded-lg space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-bold text-[#0F1F17]">
                      {v.plateNumber} · {v.model}
                    </span>
                    <span className={statusTone(v.status)}>{VEHICLE_STATUS_LABELS[v.status]}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#526B5D] tabular-nums">
                    <span>
                      Haydovchi: {drv ? `${drv.fullName} (${DRIVER_AVAIL_LABELS[drv.availability]})` : 'Biriktirilmagan'}
                    </span>
                    <span className="font-mono">
                      {formatKg(v.currentLoadKg)} / {formatKg(v.capacityKg)} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 bg-[#E2ECE6] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        v.status === 'Buzilgan' || v.status === 'Tamirda'
                          ? 'bg-red-500'
                          : pct >= 85
                            ? 'bg-amber-500'
                            : 'bg-[#15803D]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
            <div className="p-2.5 bg-[#F7FAF8] border border-[#DCE7E0] rounded-lg">
              <div className="flex items-center justify-center gap-1 text-[#526B5D] mb-0.5">
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Bo‘sh haydovchi</span>
              </div>
              <p className="font-display font-bold text-base text-[#0F1F17] tabular-nums">
                {availableDrivers.length}/{state.drivers.length}
              </p>
            </div>
            <div className="p-2.5 bg-[#F7FAF8] border border-[#DCE7E0] rounded-lg">
              <div className="flex items-center justify-center gap-1 text-[#526B5D] mb-0.5">
                <Package className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Maxsus</span>
              </div>
              <p className="font-display font-bold text-base text-[#0F1F17] tabular-nums">
                {openSpecialOrders.length} faol
              </p>
            </div>
            <div className="p-2.5 bg-[#F7FAF8] border border-[#DCE7E0] rounded-lg">
              <div className="flex items-center justify-center gap-1 text-[#526B5D] mb-0.5">
                <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Biznes</span>
              </div>
              <p className="font-display font-bold text-base text-[#0F1F17] tabular-nums">
                {activeContracts.length} faol
              </p>
            </div>
          </div>

          {(brokenRoutes.length > 0 || brokenOrMaintVehicles.length > 0) && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-red-700" aria-hidden="true" />
              <div>
                <p className="font-semibold">Nosozlik va ta’mir nazorati</p>
                <p className="mt-0.5">
                  Buzilgan reyslar: {brokenRoutes.length} ta · Marshrutdan bloklangan texnikalar
                  (Buzilgan / Ta’mirda): {brokenOrMaintVehicles.length} ta.
                </p>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Legal Compliance Engine (VMQ 95 / 648) */}
      <section className="bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#0F1F17]">
              Qonuniy muvofiqlik dvigateli (VMQ № 95 / 648)
            </h2>
            <p className="text-xs text-[#42584C] max-w-3xl">
              {compliance.config.resolutionReference}. Majburiy muddatlar talab chegarasidan
              ustundir; xizmat ko‘rsatilmagan xonadon muddati hech qachon tiklanmaydi. Mahalliy
              tezlashtirilgan jadval (masalan, 2 kun) qo‘llanilgan nuqtalar:{' '}
              <strong className="tabular-nums">{compliance.localStricterCount} ta</strong>.
            </p>
          </div>
          <a
            href={compliance.config.officialSourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D] hover:underline whitespace-nowrap shrink-0"
          >
            <span>Rasmiy manba: lex.uz</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>

        {/* Category Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {compliance.byCategory.map((cat) => (
            <div key={cat.category} className="p-3.5 bg-[#F7FAF8] border border-[#DCE7E0] rounded-lg">
              <p className="text-xs font-semibold text-[#0F1F17]">{cat.label}</p>
              <p className="text-xs text-[#42584C] mt-1 tabular-nums">
                Jami: <strong>{cat.total}</strong> · Qonuniy: {cat.compliant}
              </p>
              <p className="text-xs mt-0.5 tabular-nums">
                <span className="text-red-700 font-semibold">Kechikkan: {cat.overdue}</span> ·{' '}
                <span className="text-amber-700 font-semibold">Yaqin: {cat.approaching}</span>
              </p>
            </div>
          ))}
        </div>

        {/* Editable Statutory Config Form */}
        <form
          onSubmit={handleSaveLegalConfig}
          className="p-4 bg-[#F7FAF8] border border-[#E7F0EA] rounded-lg space-y-3"
        >
          <p className="text-xs font-semibold text-[#0F1F17]">
            Sozlanuvchi qonuniy minimal yig‘im davriyligi (kun) va ogohlantirish chegarasi
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {(Object.keys(SERVICE_CATEGORY_LABELS) as ServicePointCategory[]).map((cat) => (
              <div key={cat}>
                <label
                  htmlFor={`leg-${cat}`}
                  className="block text-[11px] font-medium text-[#42584C] mb-1 truncate"
                >
                  {SERVICE_CATEGORY_LABELS[cat].split(' (')[0]}
                </label>
                <input
                  id={`leg-${cat}`}
                  type="number"
                  min={1}
                  max={14}
                  value={maxDays[cat]}
                  onChange={(e) =>
                    setMaxDays((prev) => ({ ...prev, [cat]: Number(e.target.value) }))
                  }
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#C9DDD0] rounded-lg"
                />
              </div>
            ))}
            <div>
              <label
                htmlFor="leg-alert"
                className="block text-[11px] font-medium text-[#42584C] mb-1"
              >
                Ogohlantirish (soat oldin)
              </label>
              <input
                id="leg-alert"
                type="number"
                min={1}
                max={72}
                value={alertHours}
                onChange={(e) => setAlertHours(Number(e.target.value))}
                className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#C9DDD0] rounded-lg"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingConfig}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
          >
            {savingConfig ? 'Saqlanmoqda...' : 'Qonuniy qoidalarni saqlash'}
          </button>
        </form>

        {/* Urgent / Overdue Individual Household Countdown Table */}
        <div>
          <h3 className="text-sm font-bold text-[#0F1F17] mb-2">
            Muddati o‘tgan va yaqinlashayotgan xonadonlar ({compliance.urgentItems.length} ta)
          </h3>
          {compliance.urgentItems.length === 0 ? (
            <p className="text-xs text-emerald-700 font-medium p-3 bg-[#ECFDF3] rounded-lg">
              Barcha xonadonlar va chiqindi punktlari VMQ 95/648 muddatlariga to‘liq muvofiq.
            </p>
          ) : (
            <div className="overflow-x-auto border border-[#E7F0EA] rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7FAF8] text-[#526B5D] border-b border-[#E7F0EA]">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Xonadon</th>
                    <th className="py-2.5 px-3 font-medium">Toifa / Jadval</th>
                    <th className="py-2.5 px-3 font-medium">Majburiy muddat</th>
                    <th className="py-2.5 px-3 font-medium">Qolgan / Kechikish</th>
                    <th className="py-2.5 px-3 font-medium">Holat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7F0EA]">
                  {compliance.urgentItems.slice(0, 12).map((item) => (
                    <tr key={item.householdId} className="hover:bg-[#FAFCFB]">
                      <td className="py-2 px-3">
                        <span className="font-semibold text-[#0F1F17]">
                          {item.streetName}, {item.houseNumber}-uy
                        </span>
                        <span className="text-[#526B5D]"> · {item.mahallaName}</span>
                      </td>
                      <td className="py-2 px-3 text-[#42584C]">
                        Har {item.effectiveIntervalDays} kunda
                        {item.usesStricterLocalSchedule ? ' (mahalliy)' : ' (VMQ 95/648)'}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-[#42584C]">
                        {formatDateTime(item.effectiveDeadlineIso)}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums font-semibold">
                        <span className={item.hoursRemaining < 0 ? 'text-red-700' : 'text-amber-700'}>
                          {formatDeadlineCountdownUz(item.hoursRemaining)}
                        </span>
                      </td>
                      <td className="py-2 px-3">
                        <span className={statusTone(item.status)}>
                          {item.status === 'MuddatiOtgan' ? 'Muddati o‘tgan' : 'Yaqinlashmoqda'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Active Routes, Special Waste & AI Recommendations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-[#0F1F17]">
            Faol reyslar va maxsus buyurtmalar
          </h2>
          {activeRoutes.length === 0 && openSpecialOrders.length === 0 ? (
            <p className="text-xs text-[#526B5D]">Hozircha faol reyslar yo‘q.</p>
          ) : (
            <div className="divide-y divide-[#E7F0EA]">
              {activeRoutes.slice(0, 5).map((r) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-[#0F1F17]">
                      {r.code} · {r.title}
                    </p>
                    <p className="text-[#526B5D] tabular-nums">
                      {r.stops.length} nuqta · {formatKg(r.totalEstimatedKg)}
                    </p>
                  </div>
                  <span className={statusTone(r.status)}>{ROUTE_STATUS_LABELS[r.status]}</span>
                </div>
              ))}
              {openSpecialOrders.slice(0, 3).map((o) => (
                <div key={o.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-[#0F1F17]">
                      Maxsus: {o.requesterName} ({o.wasteType})
                    </p>
                    <p className="text-[#526B5D] tabular-nums">
                      {o.address} · {formatKg(o.estimatedKg)}
                    </p>
                  </div>
                  <span className={statusTone(o.status)}>{SPECIAL_STATUS_LABELS[o.status]}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-6 bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#0F1F17]">
              AI tavsiyalari va operatsion qarorlar jurnali
            </h2>
            <AlertTriangle className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
          </div>
          {!state.lastAiSummary && (state.copilotHistory ?? []).length === 0 ? (
            <p className="text-xs text-[#526B5D]">
              Hozircha AI rejalashtirish tavsiyalari yaratilmagan. “AQLLI REJALASHTIRISH” tugmasini
              bosing.
            </p>
          ) : (
            <div className="divide-y divide-[#E7F0EA]">
              {state.lastAiSummary && (
                <div className="py-2.5 first:pt-0 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#14532D]">
                      {state.lastAiSummary.provider} · {state.lastAiSummary.headline}
                    </span>
                    <span className="font-mono text-[11px] text-[#526B5D] tabular-nums">
                      {formatDateTime(state.lastAiSummary.generatedAt)}
                    </span>
                  </div>
                  <p className="text-[#374B40]">{state.lastAiSummary.summary}</p>
                  {state.lastAiSummary.efficiencyTip && (
                    <p className="text-[11px] text-[#15803D] font-medium">
                      Tavsiya: {state.lastAiSummary.efficiencyTip}
                    </p>
                  )}
                </div>
              )}
              {(state.copilotHistory ?? [])
                .filter((m) => m.role === 'assistant')
                .slice(-3)
                .reverse()
                .map((msg) => (
                  <div key={msg.id} className="py-2.5 last:pb-0 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#14532D]">
                        AI kopilot ({msg.provider})
                      </span>
                      <span className="font-mono text-[11px] text-[#526B5D] tabular-nums">
                        {formatDateTime(msg.createdAt)}
                      </span>
                    </div>
                    <p className="text-[#374B40] line-clamp-3">{msg.text}</p>
                  </div>
                ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
