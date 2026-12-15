import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  Download,
  Flag,
  Play,
  Truck,
  XCircle,
} from 'lucide-react';
import type { AppState } from '../shared/types';
import { recommendAlternativeVehicles } from '../shared/planner';
import { api, type StateEnvelope } from '../lib/api';
import {
  DRIVER_AVAIL_LABELS,
  ROUTE_STATUS_LABELS,
  SPECIAL_STATUS_LABELS,
  STOP_STATUS_LABELS,
  VEHICLE_STATUS_LABELS,
  formatDateTime,
  formatKg,
  statusTone,
} from '../lib/format';

interface DriverDashboardProps {
  state: AppState;
  onSync: (env: StateEnvelope, message?: string) => void;
  onError: (msg: string) => void;
}

export function DriverDashboard({ state, onSync, onError }: DriverDashboardProps) {
  const [selectedDriverId, setSelectedDriverId] = useState<string>(
    state.drivers[0]?.id ?? ''
  );
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actualWeights, setActualWeights] = useState<Record<string, number>>({});
  const [unloadFacility, setUnloadFacility] = useState('Toshkent Maxsustrans markaziy poligoni');
  const [breakdownModalRouteId, setBreakdownModalRouteId] = useState<string | null>(null);
  const [breakdownReason, setBreakdownReason] = useState('Gidravlik press bosimi pasaydi');

  const driver = useMemo(
    () => state.drivers.find((d) => d.id === selectedDriverId) ?? state.drivers[0],
    [state.drivers, selectedDriverId]
  );

  const vehicle = useMemo(
    () =>
      state.vehicles.find((v) => v.driverId === driver?.id || v.id === driver?.assignedVehicleId) ??
      state.vehicles[0],
    [state.vehicles, driver]
  );

  const driverRoutes = useMemo(
    () =>
      state.routes.filter(
        (r) =>
          (r.driverId === driver?.id || r.vehicleId === vehicle?.id) &&
          (r.status === 'Tasdiqlangan' ||
            r.status === 'Jarayonda' ||
            r.status === 'Buzilgan' ||
            r.status === 'Yakunlangan')
      ),
    [state.routes, driver?.id, vehicle?.id]
  );

  const activeRoutes = driverRoutes.filter(
    (r) => r.status === 'Tasdiqlangan' || r.status === 'Jarayonda' || r.status === 'Buzilgan'
  );
  const completedRoutes = driverRoutes.filter((r) => r.status === 'Yakunlangan');

  const assignedSpecialOrders = useMemo(
    () =>
      state.specialOrders.filter(
        (o) =>
          (o.assignedVehicleId === vehicle?.id || o.assignedDriverId === driver?.id) &&
          o.status === 'Tayinlandi'
      ),
    [state.specialOrders, vehicle?.id, driver?.id]
  );

  const runAction = async (
    key: string,
    fn: () => Promise<StateEnvelope>,
    successMsg: string
  ) => {
    setBusyAction(key);
    try {
      const env = await fn();
      onSync(env, successMsg);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Amalni bajarishda xatolik');
    } finally {
      setBusyAction(null);
    }
  };

  if (!driver || !vehicle) return null;

  const loadPct = Math.min(100, Math.round((vehicle.currentLoadKg / vehicle.capacityKg) * 100));
  const remainingCapKg = Math.max(0, vehicle.capacityKg - vehicle.currentLoadKg);

  return (
    <div className="space-y-6">
      {/* Header + Driver Selector */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#DCE7E0]">
        <div>
          <p className="text-xs font-medium text-[#15803D] mb-1">
            Haydovchi bort paneli · {vehicle.plateNumber} ({vehicle.model})
          </p>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
            {driver.fullName}
          </h1>
          <p className="text-sm text-[#42584C] mt-1">
            Toifa: {driver.licenseCategory} · Holat:{' '}
            <span className={statusTone(driver.availability)}>
              {DRIVER_AVAIL_LABELS[driver.availability]}
            </span>{' '}
            · Texnika holati:{' '}
            <span className={statusTone(vehicle.status)}>
              {VEHICLE_STATUS_LABELS[vehicle.status]}
            </span>
          </p>
        </div>

        <div>
          <label htmlFor="drv-select" className="block text-xs font-medium text-[#42584C] mb-1">
            Haydovchini tanlash
          </label>
          <select
            id="drv-select"
            value={driver.id}
            onChange={(e) => setSelectedDriverId(e.target.value)}
            className="h-10 w-full sm:w-auto max-w-full px-3 text-sm bg-white border border-[#C9DDD0] rounded-lg"
          >
            {state.drivers.map((d) => {
              const v = state.vehicles.find((vv) => vv.driverId === d.id || vv.id === d.assignedVehicleId);
              return (
                <option key={d.id} value={d.id}>
                  {d.fullName} — {v?.plateNumber ?? 'Texnikasiz'} ({v?.type ?? ''})
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* Vehicle Capacity & Operational Controls */}
      <section className="bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Truck className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-[#0F1F17]">
                Bort sig‘imi va yuk tushirish nazorati
              </h2>
            </div>
            <p className="text-xs text-[#42584C]">
              Bo‘sh sig‘im: <strong className="font-mono tabular-nums">{formatKg(remainingCapKg)}</strong> ·
              Jami poligonga tushirilgan: <strong className="font-mono tabular-nums">{formatKg(vehicle.totalUnloadedKg)}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void runAction(
                  'full',
                  () => api.markVehicleFull(vehicle.id),
                  `${vehicle.plateNumber} to‘lganligi qayd etildi. Keyingi yuklashdan oldin "Yuk tushirildi" amalini bajaring.`
                )
              }
              disabled={busyAction === 'full' || vehicle.isFull}
              className="px-4 py-2 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              Mashina to‘ldi
            </button>

            <button
              type="button"
              onClick={() =>
                void runAction(
                  'unload',
                  () => api.unloadVehicle(vehicle.id, vehicle.currentLoadKg || undefined, unloadFacility),
                  `${vehicle.plateNumber} yukni "${unloadFacility}" punktiga tushirdi. Bort sig‘imi 0 kg ga tiklandi.`
                )
              }
              disabled={busyAction === 'unload'}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Yuk tushirildi</span>
            </button>
          </div>
        </div>

        {/* Capacity Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-[#42584C]">
              Joriy yuklama {vehicle.isFull ? '— MASHINA TO‘LDI (yuk tushirish shart)' : ''}
            </span>
            <span className="font-mono font-bold tabular-nums text-[#0F1F17]">
              {formatKg(vehicle.currentLoadKg)} / {formatKg(vehicle.capacityKg)} ({loadPct}%)
            </span>
          </div>
          <div className="h-3 bg-[#EEF5F0] rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                vehicle.isFull || loadPct >= 90
                  ? 'bg-red-600'
                  : loadPct >= 75
                    ? 'bg-amber-500'
                    : 'bg-[#15803D]'
              }`}
              style={{ width: `${loadPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <label htmlFor="unload-fac" className="text-xs text-[#526B5D]">
            Yuk tushirish punkti:
          </label>
          <select
            id="unload-fac"
            value={unloadFacility}
            onChange={(e) => setUnloadFacility(e.target.value)}
            className="h-8 max-w-full px-2.5 text-xs bg-[#F7FAF8] border border-[#C9DDD0] rounded-lg"
          >
            <option value="Toshkent Maxsustrans markaziy poligoni">
              Toshkent Maxsustrans markaziy poligoni
            </option>
            <option value="Yunusobod qayta yuklash punkti">Yunusobod qayta yuklash punkti</option>
            <option value="Chilonzor saralash stansiyasi">Chilonzor saralash stansiyasi</option>
          </select>
        </div>
      </section>

      {/* Active & Approved Routes */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-bold text-[#0F1F17]">
          Tasdiqlangan va faol reyslar ({activeRoutes.length})
        </h2>

        {activeRoutes.length === 0 ? (
          <div className="bg-white border border-dashed border-[#C9DDD0] rounded-xl p-8 text-center">
            <p className="text-sm text-[#42584C]">
              Hozircha {driver.fullName} uchun tasdiqlangan faol reys yo‘q. AI dispetcher panelidan
              “AQLLI REJALASHTIRISH” ni ishga tushirib, marshrutni tasdiqlang.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {activeRoutes.map((route) => {
              const collectedStops = route.stops.filter((s) => s.status === 'Olindi').length;
              const noWasteStops = route.stops.filter((s) => s.status === 'ChiqindiYoq').length;
              const doneTotal = collectedStops + noWasteStops;
              const progressPct =
                route.stops.length > 0 ? Math.round((doneTotal / route.stops.length) * 100) : 0;

              const altRecommendations =
                route.status === 'Buzilgan' && route.breakdownInfo && !route.breakdownInfo.reassignedRouteId
                  ? recommendAlternativeVehicles(
                      state,
                      route.vehicleId,
                      route.breakdownInfo.remainingWeightKg,
                      route.mahallaIds
                    )
                  : [];

              return (
                <article
                  key={route.id}
                  className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-5"
                >
                  {/* Route Header & Primary Actions */}
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-[#14532D]">{route.code}</span>
                        <span aria-hidden="true">·</span>
                        <span className={statusTone(route.status)}>
                          {ROUTE_STATUS_LABELS[route.status]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#526B5D] tabular-nums">
                          Bajarilish: {doneTotal}/{route.stops.length} ({progressPct}%)
                        </span>
                      </div>
                      <h3 className="font-display text-lg font-bold text-[#0F1F17]">
                        {route.title}
                      </h3>
                      <p className="text-xs text-[#42584C] tabular-nums">
                        Rejalashtirilgan: {formatKg(route.totalEstimatedKg)} · Haqiqiy yig‘ilgan:{' '}
                        <strong>{formatKg(route.totalActualKg)}</strong> · Poligon tushiruvlari:{' '}
                        {route.unloadEvents.length} marta
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {route.status === 'Tasdiqlangan' && (
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              `start-${route.id}`,
                              () => api.startRoute(route.id),
                              `${route.code} reysi boshlandi.`
                            )
                          }
                          disabled={busyAction === `start-${route.id}`}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Reysni boshlash</span>
                        </button>
                      )}

                      {route.status === 'Jarayonda' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setBreakdownModalRouteId(
                                breakdownModalRouteId === route.id ? null : route.id
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer whitespace-nowrap"
                          >
                            <AlertOctagon className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Mashina buzildi</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void runAction(
                                `complete-${route.id}`,
                                () => api.completeRoute(route.id),
                                `${route.code} reysi yakunlandi. Aholiga tasdiqlash xabari yuborildi va analitika yangilandi.`
                              )
                            }
                            disabled={busyAction === `complete-${route.id}`}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Reysni yakunlash</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Breakdown Reason Confirmation Inline Panel */}
                  {breakdownModalRouteId === route.id && (
                    <div className="p-4 bg-red-50 border border-red-200 rounded-lg space-y-3">
                      <p className="text-xs font-semibold text-red-900">
                        Texnik nosozlikni qayd etish — bajarilgan yig‘imlar saqlanadi, qolgan xonadonlar asl
                        muddatlari bilan zaxira texnikaga tavsiya etiladi.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          aria-label="Nosozlik sababi"
                          value={breakdownReason}
                          onChange={(e) => setBreakdownReason(e.target.value)}
                          className="flex-1 min-w-[220px] h-9 px-3 text-xs bg-white border border-red-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setBreakdownModalRouteId(null);
                            void runAction(
                              `brk-${route.id}`,
                              () => api.reportBreakdown(route.id, breakdownReason),
                              'Texnik nosozlik qayd etildi. Bajarilgan yig‘imlar saqlandi va zaxira mashina tavsiya qilindi.'
                            );
                          }}
                          className="h-9 px-4 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          Nosozlikni tasdiqlash
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Breakdown Recovery Recommendations */}
                  {route.status === 'Buzilgan' && route.breakdownInfo && (
                    <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg space-y-2.5">
                      <p className="text-xs font-semibold text-amber-950">
                        Nosozlik hisoboti: {route.breakdownInfo.reason}
                      </p>
                      <p className="text-xs text-amber-900">
                        Saqlangan yig‘imlar: <strong>{route.breakdownInfo.preservedStopCount} ta</strong> ·
                        Qolgan xonadonlar: <strong>{route.breakdownInfo.remainingStopCount} ta</strong> (
                        <span className="font-mono tabular-nums">
                          {formatKg(route.breakdownInfo.remainingWeightKg)}
                        </span>
                        ) — asl majburiy muddatlar saqlandi.
                        {(route.breakdownInfo.affectedHouseholdsNotifiedCount ?? 0) > 0
                          ? ` ${route.breakdownInfo.affectedHouseholdsNotifiedCount} ta xonadonga xabar yuborildi.`
                          : ''}
                      </p>
                      {route.breakdownInfo.reassignedRouteId ? (
                        <p className="text-xs font-semibold text-emerald-800">
                          Qolgan xonadonlar zaxira mashinaga muvaffaqiyatli o‘tkazilgan.
                        </p>
                      ) : (route.breakdownInfo.proposedRecoveryRouteIds?.length ?? 0) > 0 ? (
                        <p className="text-xs font-semibold text-[#14532D]">
                          {route.breakdownInfo.proposedRecoveryRouteIds?.length} ta ko‘p reysli tiklash taklifi
                          AI dispetcherga yuborildi — dispetcher tasdig‘idan so‘ng zaxira haydovchiga tushadi.
                        </p>
                      ) : (route.breakdownInfo.placedInUrgentQueueCount ?? 0) > 0 ? (
                        <p className="text-xs font-semibold text-red-800">
                          Bo‘sh zaxira texnika topilmagani sababli {route.breakdownInfo.placedInUrgentQueueCount} ta
                          nuqta Shoshilinch navbatga joylashtirildi (yakunlangan deb belgilanmadi).
                        </p>
                      ) : altRecommendations.length > 0 ? (
                        <div className="space-y-2 pt-1">
                          <p className="text-xs font-semibold text-[#0F1F17]">
                            Tavsiya etilgan muqobil texnikalar:
                          </p>
                          {altRecommendations.map((rec) => (
                            <div
                              key={rec.vehicle.id}
                              className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-lg border border-amber-200"
                            >
                              <div className="text-xs">
                                <span className="font-mono font-bold text-[#0F1F17]">
                                  {rec.vehicle.plateNumber}
                                </span>{' '}
                                · {rec.vehicle.model} · Haydovchi: {rec.driverName}
                                <p className="text-[#526B5D] mt-0.5">{rec.reason}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  void runAction(
                                    `re-${route.id}`,
                                    () => api.reassignBreakdown(route.id, rec.vehicle.id, true),
                                    `${rec.vehicle.plateNumber} uchun tiklash taklifi dispetcher tasdig‘iga yuborildi.`
                                  )
                                }
                                disabled={busyAction === `re-${route.id}`}
                                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer whitespace-nowrap"
                              >
                                Tiklash taklifini yuborish
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  )}

                  {/* Stops List */}
                  <div className="overflow-x-auto border border-[#E7F0EA] rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F7FAF8] text-[#526B5D] border-b border-[#E7F0EA]">
                        <tr>
                          <th className="py-2.5 px-3 font-medium">#</th>
                          <th className="py-2.5 px-3 font-medium">Xonadon / Biznes</th>
                          <th className="py-2.5 px-3 font-medium">Muddat</th>
                          <th className="py-2.5 px-3 font-medium text-right">Taxminiy / Haqiqiy</th>
                          <th className="py-2.5 px-3 font-medium">Holat</th>
                          <th className="py-2.5 px-3 font-medium text-right">Haydovchi amali</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E7F0EA]">
                        {route.stops.slice(0, 25).map((stop, idx) => {
                          const inputKg = actualWeights[stop.id] ?? stop.estimatedKg;
                          return (
                            <tr key={stop.id} className="hover:bg-[#FAFCFB]">
                              <td className="py-2.5 px-3 font-mono text-[#526B5D]">{idx + 1}</td>
                              <td className="py-2.5 px-3">
                                <div className="font-semibold text-[#0F1F17]">{stop.label}</div>
                                <div className="text-[11px] text-[#526B5D]">
                                  {stop.notes ?? (stop.kind === 'biznes' ? 'Biznes shartnoma' : 'Xonadon')}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-mono tabular-nums text-[#42584C] whitespace-nowrap">
                                {formatDateTime(stop.mandatoryDeadline)}
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                {stop.status === 'Kutilmoqda' && route.status === 'Jarayonda' ? (
                                  <input
                                    type="number"
                                    aria-label={`${stop.label} haqiqiy vazn kg`}
                                    min={1}
                                    max={2000}
                                    value={inputKg}
                                    onChange={(e) =>
                                      setActualWeights((prev) => ({
                                        ...prev,
                                        [stop.id]: Number(e.target.value),
                                      }))
                                    }
                                    className="w-20 h-8 px-2 text-right font-mono tabular-nums border border-[#C9DDD0] rounded bg-white"
                                  />
                                ) : (
                                  <span className="font-mono tabular-nums">
                                    {formatKg(stop.actualKg ?? stop.estimatedKg)}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span className={statusTone(stop.status)}>
                                  {STOP_STATUS_LABELS[stop.status]}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                {stop.status === 'Kutilmoqda' && route.status === 'Jarayonda' ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runAction(
                                          `col-${stop.id}`,
                                          () => api.collectStop(route.id, stop.id, inputKg),
                                          `${stop.label} — ${inputKg} kg chiqindi olindi.`
                                        )
                                      }
                                      disabled={busyAction === `col-${stop.id}`}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md cursor-pointer disabled:opacity-50"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Chiqindi olindi</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runAction(
                                          `no-${stop.id}`,
                                          () =>
                                            api.markNoWaste(
                                              route.id,
                                              stop.id,
                                              'Darvoza oldida chiqindi chiqarilmagan'
                                            ),
                                          `${stop.label} bo‘yicha "Chiqindi yo‘q" qayd etildi.`
                                        )
                                      }
                                      disabled={busyAction === `no-${stop.id}`}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#374B40] bg-[#F7FAF8] hover:bg-[#EEF5F0] border border-[#DCE7E0] rounded-md cursor-pointer"
                                    >
                                      <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Chiqindi yo‘q</span>
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-[#526B5D]">
                                    {stop.completedAt ? formatDateTime(stop.completedAt) : 'Reys boshlanishini kuting'}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {route.stops.length > 25 && (
                      <p className="p-2.5 text-xs text-[#526B5D] bg-[#F7FAF8] border-t border-[#E7F0EA]">
                        Dastlabki 25 ta ustuvor nuqta ko‘rsatilmoqda (reysda jami {route.stops.length} ta nuqta mavjud).
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Assigned Special Waste Orders for Maxsus Driver */}
      {assignedSpecialOrders.length > 0 && (
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-[#0F1F17]">
            Biriktirilgan maxsus chiqindi buyurtmalari ({assignedSpecialOrders.length})
          </h2>
          <div className="divide-y divide-[#E7F0EA]">
            {assignedSpecialOrders.map((o) => (
              <div key={o.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#0F1F17]">
                    {o.requesterName} · {o.wasteType === 'Qurilish' ? 'Qurilish chiqindisi' : 'Yirik gabaritli'}
                  </p>
                  <p className="text-xs text-[#42584C]">
                    {o.address} · {formatKg(o.estimatedKg)} · {SPECIAL_STATUS_LABELS[o.status]}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void runAction(
                      `sp-done-${o.id}`,
                      () => api.completeSpecialOrder(o.id, o.estimatedKg),
                      'Maxsus chiqindi buyurtmasi yakunlandi.'
                    )
                  }
                  disabled={busyAction === `sp-done-${o.id}`}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                >
                  Maxsus buyurtmani yakunlash
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Completed Trips History */}
      {completedRoutes.length > 0 && (
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <h2 className="font-display text-base font-bold text-[#0F1F17] mb-3">
            Yakunlangan reyslar tarixi ({completedRoutes.length})
          </h2>
          <div className="divide-y divide-[#E7F0EA]">
            {completedRoutes.map((r) => (
              <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono font-semibold text-[#14532D]">{r.code}</span> ·{' '}
                  <span className="font-medium text-[#0F1F17]">{r.title}</span>
                </div>
                <div className="font-mono tabular-nums text-[#42584C]">
                  Haqiqiy: {formatKg(r.totalActualKg)} · Yakunlandi: {formatDateTime(r.completedAt)}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
