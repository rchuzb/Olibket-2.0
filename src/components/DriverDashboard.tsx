import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Download,
  Flag,
  MapPin,
  Navigation,
  Play,
  QrCode,
  RefreshCw,
  Search,
  Truck,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type { AppState } from '../shared/types';
import { recommendAlternativeVehicles } from '../shared/planner';
import { api, type StateEnvelope } from '../lib/api';
import {
  createIdempotencyKey,
  enqueueOfflineAction,
  listOfflineActions,
  removeOfflineActions,
  type OfflineDriverAction,
} from '../lib/offlineQueue';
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
  const [selectedDriverId, setSelectedDriverId] = useState<string>(state.drivers[0]?.id ?? '');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actualWeights, setActualWeights] = useState<Record<string, number>>({});
  const [unloadFacility, setUnloadFacility] = useState(
    state.disposalFacilities?.[0]?.name ?? 'Toshkent Maxsustrans markaziy poligoni'
  );
  const [breakdownModalRouteId, setBreakdownModalRouteId] = useState<string | null>(null);
  const [breakdownReason, setBreakdownReason] = useState('Gidravlik press bosimi pasaydi');

  // Real Permission-based GPS state (never fabricated)
  const [gpsWatching, setGpsWatching] = useState(false);
  const [gpsStatusMessage, setGpsStatusMessage] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  // Offline Driver Mode (IndexedDB) state
  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineWorkMode, setOfflineWorkMode] = useState<boolean>(false);
  const [offlineQueue, setOfflineQueue] = useState<OfflineDriverAction[]>([]);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [lastSyncSummary, setLastSyncSummary] = useState<string | null>(null);

  // Household QR scan inline panel
  const [qrStopId, setQrStopId] = useState<string | null>(null);
  const [qrInputToken, setQrInputToken] = useState<string>('');

  // Stop navigation, search, completion filter, pagination & duplicate-confirmation guard
  const [stopSearchByRoute, setStopSearchByRoute] = useState<Record<string, string>>({});
  const [stopFilterByRoute, setStopFilterByRoute] = useState<
    Record<string, 'all' | 'remaining' | 'completed' | 'skipped' | 'overdue'>
  >({});
  const [stopPageByRoute, setStopPageByRoute] = useState<Record<string, number>>({});
  const [showAllStopsByRoute, setShowAllStopsByRoute] = useState<Record<string, boolean>>({});
  const [inFlightStopIds, setInFlightStopIds] = useState<Record<string, boolean>>({});

  const isEffectivelyOffline = !browserOnline || offlineWorkMode;

  useEffect(() => {
    void listOfflineActions().then(setOfflineQueue);
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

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
  const currentInProgressRoute = activeRoutes.find((r) => r.status === 'Jarayonda') ?? null;

  const assignedSpecialOrders = useMemo(
    () =>
      state.specialOrders.filter(
        (o) =>
          (o.assignedVehicleId === vehicle?.id || o.assignedDriverId === driver?.id) &&
          o.status === 'Tayinlandi'
      ),
    [state.specialOrders, vehicle?.id, driver?.id]
  );

  const telemetry = driver ? state.driverTelemetry?.[driver.id] : undefined;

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

  // Start real browser geolocation (permission-based, never simulated)
  const handleStartGpsShift = () => {
    if (!driver) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatusMessage('Ushbu qurilma yoki brauzer Geolocation API ni qo‘llab-quvvatlamaydi.');
      return;
    }
    setGpsStatusMessage('Qurilmadan haqiqiy GPS ruxsati so‘ralmoqda...');
    const sendPosition = async (pos: GeolocationPosition) => {
      try {
        const speedKmh =
          typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed)
            ? Number((pos.coords.speed * 3.6).toFixed(1))
            : null;
        const env = await api.sendDriverGps({
          driverId: driver.id,
          vehicleId: vehicle?.id ?? null,
          routeId: currentInProgressRoute?.id ?? null,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy),
          speedKmh,
          shiftActive: true,
        });
        setGpsWatching(true);
        setGpsStatusMessage(
          `Haqiqiy GPS qayd etildi (±${Math.round(pos.coords.accuracy)} m)${
            env.arrivalNotificationsSent > 0
              ? ` · ${env.arrivalNotificationsSent} ta xonadonga yaqinlashish xabari yuborildi`
              : ''
          }`
        );
        onSync(env);
      } catch (err) {
        setGpsStatusMessage(
          err instanceof Error ? err.message : 'GPS ma’lumotini serverga yuborishda xatolik.'
        );
      }
    };

    const onGeoError = (err: GeolocationPositionError) => {
      setGpsWatching(false);
      if (err.code === err.PERMISSION_DENIED) {
        setGpsStatusMessage(
          'GPS ruxsati rad etildi. Haqiqiy joylashuv olinmadi — sun’iy koordinatalar ishlatilmaydi.'
        );
      } else if (err.code === err.POSITION_UNAVAILABLE) {
        setGpsStatusMessage('GPS signali mavjud emas. Ochiq osmon ostida qayta urinib ko‘ring.');
      } else {
        setGpsStatusMessage('GPS signalini kutish vaqti tugadi.');
      }
    };

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        void sendPosition(pos);
      },
      onGeoError,
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 12000 }
    );
  };

  const handleStopGpsShift = async () => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setGpsWatching(false);
    setGpsStatusMessage('GPS smena kuzatuvi to‘xtatildi.');
    if (driver) {
      try {
        const env = await api.stopDriverGps(driver.id);
        onSync(env);
      } catch {
        // Ignore stop errors offline
      }
    }
  };

  // Stop actions with duplicate-confirmation guard & durable IndexedDB offline queue fallback
  const handleStopCollect = async (
    routeId: string,
    routeCode: string,
    stopId: string,
    stopLabel: string,
    actualKg: number
  ) => {
    if (inFlightStopIds[stopId]) {
      return;
    }
    const alreadyQueued = offlineQueue.some(
      (q) => q.routeId === routeId && q.stopId === stopId && (q.action === 'collect' || q.action === 'no-waste')
    );
    if (alreadyQueued) {
      onError(`"${stopLabel}" uchun amal allaqachon oflayn navbatga qo‘shilgan (takroriy tasdiq bloklandi).`);
      return;
    }
    if (!Number.isFinite(actualKg) || actualKg < 1 || actualKg > 5000) {
      onError('Haqiqiy chiqindi vazni 1 kg dan 5 000 kg gacha bo‘lishi kerak.');
      return;
    }

    setInFlightStopIds((prev) => ({ ...prev, [stopId]: true }));
    try {
      if (isEffectivelyOffline) {
        const next = await enqueueOfflineAction({
          idempotencyKey: createIdempotencyKey('collect', stopId),
          action: 'collect',
          routeId,
          routeCode,
          stopId,
          stopLabel,
          createdAt: new Date().toISOString(),
          payload: { actualKg },
        });
        setOfflineQueue(next);
        setLastSyncSummary(
          `"${stopLabel}" (${actualKg} kg) qurilma IndexedDB oflayn navbatiga qo‘shildi (hali serverda saqlanmagan).`
        );
        return;
      }

      await runAction(
        `col-${stopId}`,
        () => api.collectStop(routeId, stopId, actualKg),
        `${stopLabel} — ${actualKg} kg chiqindi olindi (HAYDOVCHI KIRITGAN).`
      );
    } finally {
      setInFlightStopIds((prev) => {
        const copy = { ...prev };
        delete copy[stopId];
        return copy;
      });
    }
  };

  const handleStopNoWaste = async (
    routeId: string,
    routeCode: string,
    stopId: string,
    stopLabel: string
  ) => {
    if (inFlightStopIds[stopId]) {
      return;
    }
    const alreadyQueued = offlineQueue.some(
      (q) => q.routeId === routeId && q.stopId === stopId && (q.action === 'collect' || q.action === 'no-waste')
    );
    if (alreadyQueued) {
      onError(`"${stopLabel}" uchun amal allaqachon oflayn navbatda mavjud.`);
      return;
    }
    const reason = 'Darvoza oldida chiqindi chiqarilmagan';
    setInFlightStopIds((prev) => ({ ...prev, [stopId]: true }));
    try {
      if (isEffectivelyOffline) {
        const next = await enqueueOfflineAction({
          idempotencyKey: createIdempotencyKey('no-waste', stopId),
          action: 'no-waste',
          routeId,
          routeCode,
          stopId,
          stopLabel,
          createdAt: new Date().toISOString(),
          payload: { reason },
        });
        setOfflineQueue(next);
        setLastSyncSummary(
          `"${stopLabel}" (chiqindi yo‘q) qurilma IndexedDB oflayn navbatiga qo‘shildi (hali serverda saqlanmagan).`
        );
        return;
      }

      await runAction(
        `no-${stopId}`,
        () => api.markNoWaste(routeId, stopId, reason),
        `${stopLabel} bo‘yicha "Chiqindi yo‘q" qayd etildi (qonuniy muddat tiklanmadi).`
      );
    } finally {
      setInFlightStopIds((prev) => {
        const copy = { ...prev };
        delete copy[stopId];
        return copy;
      });
    }
  };

  const handleQrScanSubmit = async (
    routeId: string,
    routeCode: string,
    stopId: string,
    stopLabel: string
  ) => {
    const token = qrInputToken.trim();
    if (!token) {
      onError('Xonadon QR kod qiymatini kiriting.');
      return;
    }
    if (isEffectivelyOffline) {
      const next = await enqueueOfflineAction({
        idempotencyKey: createIdempotencyKey('qr-scan', stopId),
        action: 'qr-scan',
        routeId,
        routeCode,
        stopId,
        stopLabel,
        createdAt: new Date().toISOString(),
        payload: { qrToken: token },
      });
      setOfflineQueue(next);
      setQrStopId(null);
      setQrInputToken('');
      setLastSyncSummary(
        `${stopLabel} QR skaneri qurilma IndexedDB navbatiga qo‘shildi (serverga hali yuborilmagan).`
      );
      return;
    }

    await runAction(
      `qr-${stopId}`,
      () => api.scanHouseholdQr(routeId, stopId, token),
      `${stopLabel} QR identifikatori tasdiqlandi.`
    );
    setQrStopId(null);
    setQrInputToken('');
  };

  const handleSyncOfflineQueue = async () => {
    if (offlineQueue.length === 0) return;
    setSyncingOffline(true);
    try {
      const res = await api.syncOfflineDriverActions(
        offlineQueue.map((item) => ({
          idempotencyKey: item.idempotencyKey,
          action: item.action,
          routeId: item.routeId,
          stopId: item.stopId,
          createdAt: item.createdAt,
          payload: item.payload,
        }))
      );
      const clearKeys = res.results
        .filter((r) => r.status === 'applied' || r.status === 'duplicate')
        .map((r) => r.idempotencyKey);
      const remaining = await removeOfflineActions(clearKeys);
      setOfflineQueue(remaining);

      const appliedCount = res.results.filter((r) => r.status === 'applied').length;
      const dupCount = res.results.filter((r) => r.status === 'duplicate').length;
      const conflictItems = res.results.filter((r) => r.status === 'conflict');
      const summary = `Sinxronlash yakunlandi: ${appliedCount} ta saqlandi, ${dupCount} ta takroriy o‘tkazib yuborildi, ${conflictItems.length} ta ziddiyat.${
        conflictItems.length > 0 ? ` Sabab: ${conflictItems[0].messageUz}` : ''
      }`;
      setLastSyncSummary(summary);
      onSync(res, summary);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Oflayn navbatni sinxronlashda xatolik');
    } finally {
      setSyncingOffline(false);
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
              const v = state.vehicles.find(
                (vv) => vv.driverId === d.id || vv.id === d.assignedVehicleId
              );
              return (
                <option key={d.id} value={d.id}>
                  {d.fullName} — {v?.plateNumber ?? 'Texnikasiz'} ({v?.type ?? ''})
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* Real GPS & Offline Driver Mode Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Real Permission-Based GPS Card */}
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
              <h2 className="font-display text-sm font-bold text-[#0F1F17]">
                Haqiqiy GPS smena kuzatuvi
              </h2>
            </div>
            {!gpsWatching ? (
              <button
                type="button"
                onClick={handleStartGpsShift}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer whitespace-nowrap"
              >
                GPS smenani yoqish
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleStopGpsShift()}
                className="px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg cursor-pointer whitespace-nowrap"
              >
                GPS ni to‘xtatish
              </button>
            )}
          </div>

          {telemetry && telemetry.shiftActive ? (
            <div className="text-xs text-[#374B40] space-y-1">
              <p className="font-mono tabular-nums">
                Koordinata: <strong>{telemetry.lat}, {telemetry.lng}</strong> · Aniqlik: ±
                {telemetry.accuracyMeters} m · Manba: Haqiqiy GPS
              </p>
              <p className="text-[#526B5D] tabular-nums">
                Yangilangan: {formatDateTime(telemetry.timestamp)}
                {telemetry.etaMinutes !== null
                  ? ` · Keyingi nuqtaga ETA: ~${telemetry.etaMinutes} daq (${
                      telemetry.etaSource === 'YO_L_MARSHRUTI'
                        ? 'Yo‘l marshruti'
                        : 'To‘g‘ri chiziq taxmini'
                    })`
                  : ' · ETA: Yo‘l marshruti sozlanmagan'}
              </p>
            </div>
          ) : (
            <p className="text-xs text-[#526B5D]">
              Haqiqiy GPS faol emas. Ruxsat berilganidan so‘ng faqat qurilmaning haqiqiy
              koordinatalari va aniqligi yuboriladi — simulyatsiya qilingan GPS ko‘rsatilmaydi.
            </p>
          )}
          {gpsStatusMessage && (
            <p className="text-[11px] font-medium text-[#14532D]">{gpsStatusMessage}</p>
          )}
        </section>

        {/* Durable IndexedDB Offline Mode Card */}
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isEffectivelyOffline ? (
                <WifiOff className="w-4 h-4 text-amber-700" aria-hidden="true" />
              ) : (
                <Wifi className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
              )}
              <h2 className="font-display text-sm font-bold text-[#0F1F17]">
                Oflayn haydovchi rejimi (IndexedDB)
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOfflineWorkMode((v) => !v)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer whitespace-nowrap ${
                  offlineWorkMode
                    ? 'bg-amber-50 text-amber-900 border-amber-300'
                    : 'bg-[#F7FAF8] text-[#374B40] border-[#DCE7E0]'
                }`}
              >
                {offlineWorkMode ? 'Oflayn rejim: YOQILGAN' : 'Oflayn rejimni sinash'}
              </button>

              {offlineQueue.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleSyncOfflineQueue()}
                  disabled={syncingOffline || !browserOnline}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {syncingOffline ? 'Sinxronlanmoqda...' : `Sinxronlash (${offlineQueue.length})`}
                  </span>
                </button>
              )}
            </div>
          </div>

          {offlineQueue.length > 0 ? (
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg space-y-1.5">
              <p className="text-xs font-semibold text-amber-950 flex items-center gap-1.5">
                <CloudOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Sinxronlanmagan ({offlineQueue.length} ta) — faqat qurilma xotirasida, serverga
                  hali saqlanmagan
                </span>
              </p>
              <div className="max-h-24 overflow-y-auto divide-y divide-amber-200/70">
                {offlineQueue.map((item) => (
                  <div
                    key={item.idempotencyKey}
                    className="py-1 text-[11px] text-amber-900 flex items-center justify-between gap-2"
                  >
                    <span className="truncate">
                      {item.stopLabel} · {item.action}
                    </span>
                    <span className="font-mono text-[10px] shrink-0">
                      {item.idempotencyKey.slice(0, 18)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#526B5D]">
              Aloqa holati: <strong>{isEffectivelyOffline ? 'Oflayn (lokal navbat)' : 'Onlayn'}</strong>{' '}
              · Sinxronlanmagan amallar: 0 ta. Aloqa uzilganda amallar IndexedDB da saqlanadi.
            </p>
          )}

          {lastSyncSummary && (
            <p className="text-[11px] font-medium text-[#14532D]">{lastSyncSummary}</p>
          )}
        </section>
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
              Bo‘sh sig‘im:{' '}
              <strong className="font-mono tabular-nums">{formatKg(remainingCapKg)}</strong> · Jami
              poligonga tushirilgan:{' '}
              <strong className="font-mono tabular-nums">{formatKg(vehicle.totalUnloadedKg)}</strong>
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
                  () =>
                    api.unloadVehicle(vehicle.id, vehicle.currentLoadKg || undefined, unloadFacility),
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
            {(state.disposalFacilities ?? []).map((f) => (
              <option key={f.id} value={f.name}>
                {f.name} ({f.licenseCode})
              </option>
            ))}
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
                route.status === 'Buzilgan' &&
                route.breakdownInfo &&
                !route.breakdownInfo.reassignedRouteId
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
                        Texnik nosozlikni qayd etish — bajarilgan yig‘imlar saqlanadi, qolgan
                        xonadonlar asl muddatlari bilan zaxira texnikaga tavsiya etiladi.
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
                        Saqlangan yig‘imlar:{' '}
                        <strong>{route.breakdownInfo.preservedStopCount} ta</strong> · Qolgan
                        xonadonlar: <strong>{route.breakdownInfo.remainingStopCount} ta</strong> (
                        <span className="font-mono tabular-nums">
                          {formatKg(route.breakdownInfo.remainingWeightKg)}
                        </span>
                        ) — asl majburiy muddatlar saqlandi.
                      </p>
                      {route.breakdownInfo.reassignedRouteId ? (
                        <p className="text-xs font-semibold text-emerald-800">
                          Qolgan xonadonlar zaxira mashinaga muvaffaqiyatli o‘tkazilgan.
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

                  {/* Route Stop Metrics + Next-Stop Navigation + Search/Filter/Pagination */}
                  {(() => {
                    const nowMs = Date.now();
                    const remainingStopsList = route.stops.filter((s) => s.status === 'Kutilmoqda');
                    const skippedStopsCount = route.stops.filter(
                      (s) => s.status === 'ChiqindiYoq' || s.status === 'Bajarilmadi'
                    ).length;
                    const overdueStopsCount = route.stops.filter(
                      (s) => s.status === 'Kutilmoqda' && Date.parse(s.mandatoryDeadline) < nowMs
                    ).length;
                    const nextStop =
                      remainingStopsList.find((s) => Date.parse(s.mandatoryDeadline) < nowMs) ??
                      remainingStopsList[0] ??
                      null;

                    const searchText = (stopSearchByRoute[route.id] ?? '').trim().toLowerCase();
                    const activeFilter = stopFilterByRoute[route.id] ?? 'all';
                    const showAll = Boolean(showAllStopsByRoute[route.id]);
                    const pageSize = 20;

                    const indexedStops = route.stops.map((stop, origIdx) => ({ stop, origIdx }));
                    const filteredStops = indexedStops.filter(({ stop }) => {
                      if (activeFilter === 'remaining' && stop.status !== 'Kutilmoqda') return false;
                      if (activeFilter === 'completed' && stop.status !== 'Olindi') return false;
                      if (
                        activeFilter === 'skipped' &&
                        stop.status !== 'ChiqindiYoq' &&
                        stop.status !== 'Bajarilmadi'
                      ) {
                        return false;
                      }
                      if (
                        activeFilter === 'overdue' &&
                        !(stop.status === 'Kutilmoqda' && Date.parse(stop.mandatoryDeadline) < nowMs)
                      ) {
                        return false;
                      }
                      if (searchText) {
                        const hay = `${stop.label} ${stop.address} ${stop.streetName} ${stop.notes ?? ''}`.toLowerCase();
                        return hay.includes(searchText);
                      }
                      return true;
                    });

                    const totalPages = Math.max(1, Math.ceil(filteredStops.length / pageSize));
                    const currentPage = Math.min(stopPageByRoute[route.id] ?? 1, totalPages);
                    const visibleStops = showAll
                      ? filteredStops
                      : filteredStops.slice((currentPage - 1) * pageSize, currentPage * pageSize);

                    const nextStopKg = nextStop
                      ? actualWeights[nextStop.id] ?? nextStop.estimatedKg
                      : 0;
                    const nextStopQueued = nextStop
                      ? offlineQueue.some((q) => q.stopId === nextStop.id && q.routeId === route.id)
                      : false;

                    return (
                      <div className="space-y-3">
                        {/* Stop Status Counters */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                          <div className="p-2.5 bg-[#ECFDF3] border border-[#BBF7D0] rounded-lg">
                            <span className="text-[#166534]">Bajarilgan (Olindi)</span>
                            <p className="font-mono font-bold text-base text-[#14532D] tabular-nums">
                              {collectedStops} ta
                            </p>
                          </div>
                          <div className="p-2.5 bg-[#F7FAF8] border border-[#DCE7E0] rounded-lg">
                            <span className="text-[#526B5D]">Qolgan nuqtalar</span>
                            <p className="font-mono font-bold text-base text-[#0F1F17] tabular-nums">
                              {remainingStopsList.length} ta
                            </p>
                          </div>
                          <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg">
                            <span className="text-amber-800">O‘tkazilgan / Yo‘q</span>
                            <p className="font-mono font-bold text-base text-amber-900 tabular-nums">
                              {skippedStopsCount} ta
                            </p>
                          </div>
                          <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg">
                            <span className="text-red-800">Muddati o‘tgan</span>
                            <p className="font-mono font-bold text-base text-red-700 tabular-nums">
                              {overdueStopsCount} ta
                            </p>
                          </div>
                        </div>

                        {/* Next-Stop Navigation Card */}
                        {route.status === 'Jarayonda' && nextStop && (
                          <div className="p-3.5 bg-[#ECFDF3] border border-[#86EFAC] rounded-lg flex flex-col md:flex-row md:items-center justify-between gap-3">
                            <div className="space-y-0.5 text-xs">
                              <div className="flex items-center gap-1.5 font-bold text-[#14532D]">
                                <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Keyingi ustuvor nuqta: {nextStop.label}</span>
                                {Date.parse(nextStop.mandatoryDeadline) < nowMs && (
                                  <span className="text-red-700 font-semibold">· Muddati o‘tgan</span>
                                )}
                              </div>
                              <p className="text-[#374B40] tabular-nums">
                                {nextStop.address} · Taxminiy: {formatKg(nextStop.estimatedKg)} ·
                                Muddat: {formatDateTime(nextStop.mandatoryDeadline)}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <input
                                type="number"
                                aria-label="Keyingi nuqta haqiqiy vazni"
                                min={1}
                                max={5000}
                                value={nextStopKg}
                                onChange={(e) =>
                                  setActualWeights((prev) => ({
                                    ...prev,
                                    [nextStop.id]: Number(e.target.value),
                                  }))
                                }
                                className="w-20 h-8 px-2 text-xs text-right font-mono tabular-nums bg-white border border-[#86EFAC] rounded-md"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  void handleStopCollect(
                                    route.id,
                                    route.code,
                                    nextStop.id,
                                    nextStop.label,
                                    nextStopKg
                                  )
                                }
                                disabled={Boolean(inFlightStopIds[nextStop.id]) || nextStopQueued}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{nextStopQueued ? 'Oflayn navbatda' : 'Olib ketildi'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleStopNoWaste(
                                    route.id,
                                    route.code,
                                    nextStop.id,
                                    nextStop.label
                                  )
                                }
                                disabled={Boolean(inFlightStopIds[nextStop.id]) || nextStopQueued}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#374B40] bg-white border border-[#C9DDD0] rounded-md cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Chiqindi yo‘q</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Search + Filter Bar */}
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                          <div className="relative flex-1 max-w-sm">
                            <Search
                              className="w-3.5 h-3.5 text-[#526B5D] absolute left-3 top-1/2 -translate-y-1/2"
                              aria-hidden="true"
                            />
                            <input
                              type="text"
                              value={stopSearchByRoute[route.id] ?? ''}
                              onChange={(e) => {
                                setStopSearchByRoute((prev) => ({
                                  ...prev,
                                  [route.id]: e.target.value,
                                }));
                                setStopPageByRoute((prev) => ({ ...prev, [route.id]: 1 }));
                              }}
                              placeholder="Xonadon, uy raqami yoki ko‘cha qidirish..."
                              aria-label="Marshrut nuqtalarini qidirish"
                              className="w-full h-9 pl-8 pr-3 text-xs bg-[#F7FAF8] border border-[#C9DDD0] rounded-lg focus:outline-none focus:border-[#15803D]"
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            {(
                              [
                                { id: 'all', label: `Barchasi (${route.stops.length})` },
                                { id: 'remaining', label: `Qolgan (${remainingStopsList.length})` },
                                { id: 'completed', label: `Bajarilgan (${collectedStops})` },
                                { id: 'skipped', label: `O‘tkazilgan (${skippedStopsCount})` },
                                { id: 'overdue', label: `Muddati o‘tgan (${overdueStopsCount})` },
                              ] as const
                            ).map((flt) => (
                              <button
                                key={flt.id}
                                type="button"
                                onClick={() => {
                                  setStopFilterByRoute((prev) => ({ ...prev, [route.id]: flt.id }));
                                  setStopPageByRoute((prev) => ({ ...prev, [route.id]: 1 }));
                                }}
                                className={`px-2.5 py-1.5 rounded-md font-medium cursor-pointer transition-colors ${
                                  activeFilter === flt.id
                                    ? 'bg-[#15803D] text-white'
                                    : 'bg-[#F7FAF8] text-[#374B40] border border-[#DCE7E0] hover:bg-[#ECFDF3]'
                                }`}
                              >
                                {flt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Complete Accessible Stops Table (NO 25-stop truncation!) */}
                        <div className="overflow-x-auto border border-[#E7F0EA] rounded-lg">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-[#F7FAF8] text-[#526B5D] border-b border-[#E7F0EA]">
                              <tr>
                                <th className="py-2.5 px-3 font-medium">#</th>
                                <th className="py-2.5 px-3 font-medium">Xonadon / Biznes</th>
                                <th className="py-2.5 px-3 font-medium">Muddat</th>
                                <th className="py-2.5 px-3 font-medium text-right">
                                  Taxminiy / Haqiqiy
                                </th>
                                <th className="py-2.5 px-3 font-medium">Holat</th>
                                <th className="py-2.5 px-3 font-medium text-right">
                                  Haydovchi amali
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E7F0EA]">
                              {visibleStops.length === 0 ? (
                                <tr>
                                  <td
                                    colSpan={6}
                                    className="py-6 px-3 text-center text-[#526B5D]"
                                  >
                                    Tanlangan filtr yoki qidiruv bo‘yicha nuqta topilmadi.
                                  </td>
                                </tr>
                              ) : (
                                visibleStops.map(({ stop, origIdx }) => {
                                  const inputKg = actualWeights[stop.id] ?? stop.estimatedKg;
                                  const stopHousehold =
                                    stop.kind === 'xonadon'
                                      ? state.households.find((h) => h.id === stop.targetId)
                                      : undefined;
                                  const hasQueuedOffline = offlineQueue.some(
                                    (q) => q.stopId === stop.id && q.routeId === route.id
                                  );
                                  const isStopOverdue =
                                    stop.status === 'Kutilmoqda' &&
                                    Date.parse(stop.mandatoryDeadline) < nowMs;
                                  const isBusyStop = Boolean(inFlightStopIds[stop.id]);

                                  return (
                                    <tr
                                      key={stop.id}
                                      className={`hover:bg-[#FAFCFB] ${
                                        nextStop?.id === stop.id ? 'bg-[#F4FBF6]' : ''
                                      }`}
                                    >
                                      <td className="py-2.5 px-3 font-mono text-[#526B5D]">
                                        {origIdx + 1}
                                      </td>
                                      <td className="py-2.5 px-3">
                                        <div className="font-semibold text-[#0F1F17]">
                                          {stop.label}
                                          {isStopOverdue && (
                                            <span className="ml-1.5 text-[11px] font-semibold text-red-700">
                                              (Muddati o‘tgan)
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-[11px] text-[#526B5D]">
                                          {stop.notes ??
                                            (stop.kind === 'biznes'
                                              ? 'Biznes shartnoma'
                                              : 'Xonadon')}
                                          {stop.qrScannedAt ? (
                                            <span className="text-emerald-700 font-semibold">
                                              {' '}
                                              · QR tasdiqlangan ({formatDateTime(stop.qrScannedAt)})
                                            </span>
                                          ) : null}
                                          {hasQueuedOffline ? (
                                            <span className="text-amber-700 font-semibold">
                                              {' '}
                                              · Oflayn navbatda (sinxronlanmagan)
                                            </span>
                                          ) : null}
                                        </div>
                                        {qrStopId === stop.id && stopHousehold && (
                                          <div className="mt-2 flex flex-wrap items-center gap-1.5 p-2 bg-[#F7FAF8] border border-[#C9DDD0] rounded-lg">
                                            <input
                                              type="text"
                                              value={qrInputToken}
                                              onChange={(e) => setQrInputToken(e.target.value)}
                                              placeholder={stopHousehold.qrToken}
                                              aria-label="Xonadon QR tokeni"
                                              className="h-7 px-2 text-xs font-mono bg-white border border-[#C9DDD0] rounded w-44"
                                            />
                                            <button
                                              type="button"
                                              onClick={() =>
                                                void handleQrScanSubmit(
                                                  route.id,
                                                  route.code,
                                                  stop.id,
                                                  stop.label
                                                )
                                              }
                                              className="h-7 px-2.5 text-[11px] font-semibold text-white bg-[#15803D] rounded cursor-pointer"
                                            >
                                              Tasdiqlash
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setQrInputToken(stopHousehold.qrToken)}
                                              className="h-7 px-2 text-[11px] font-medium text-[#14532D] bg-[#ECFDF3] rounded cursor-pointer"
                                            >
                                              Namuna QR
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setQrStopId(null)}
                                              className="h-7 px-2 text-[11px] text-[#526B5D] cursor-pointer"
                                            >
                                              Yopish
                                            </button>
                                          </div>
                                        )}
                                      </td>
                                      <td
                                        className={`py-2.5 px-3 font-mono tabular-nums whitespace-nowrap ${
                                          isStopOverdue
                                            ? 'text-red-700 font-semibold'
                                            : 'text-[#42584C]'
                                        }`}
                                      >
                                        {formatDateTime(stop.mandatoryDeadline)}
                                      </td>
                                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                        {stop.status === 'Kutilmoqda' &&
                                        route.status === 'Jarayonda' ? (
                                          <input
                                            type="number"
                                            aria-label={`${stop.label} haqiqiy vazn kg`}
                                            min={1}
                                            max={5000}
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
                                        {stop.status === 'Kutilmoqda' &&
                                        route.status === 'Jarayonda' ? (
                                          <div className="inline-flex items-center gap-1.5">
                                            {stop.kind === 'xonadon' && !stop.qrScannedAt && (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setQrStopId(
                                                    qrStopId === stop.id ? null : stop.id
                                                  );
                                                  setQrInputToken('');
                                                }}
                                                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-[#14532D] bg-[#ECFDF3] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-md cursor-pointer"
                                              >
                                                <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                                                <span>QR</span>
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() =>
                                                void handleStopCollect(
                                                  route.id,
                                                  route.code,
                                                  stop.id,
                                                  stop.label,
                                                  inputKg
                                                )
                                              }
                                              disabled={isBusyStop || hasQueuedOffline}
                                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md cursor-pointer disabled:opacity-50"
                                            >
                                              <CheckCircle2
                                                className="w-3.5 h-3.5"
                                                aria-hidden="true"
                                              />
                                              <span>
                                                {hasQueuedOffline
                                                  ? 'Navbatda'
                                                  : isBusyStop
                                                    ? 'Saqlanmoqda...'
                                                    : 'Chiqindi olindi'}
                                              </span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                void handleStopNoWaste(
                                                  route.id,
                                                  route.code,
                                                  stop.id,
                                                  stop.label
                                                )
                                              }
                                              disabled={isBusyStop || hasQueuedOffline}
                                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#374B40] bg-[#F7FAF8] hover:bg-[#EEF5F0] border border-[#DCE7E0] rounded-md cursor-pointer disabled:opacity-50"
                                            >
                                              <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                              <span>Chiqindi yo‘q</span>
                                            </button>
                                          </div>
                                        ) : (
                                          <span className="text-[11px] text-[#526B5D]">
                                            {stop.completedAt
                                              ? formatDateTime(stop.completedAt)
                                              : 'Reys boshlanishini kuting'}
                                          </span>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })
                              )}
                            </tbody>
                          </table>

                          {/* Pagination & Show All Controls */}
                          {filteredStops.length > pageSize && (
                            <div className="px-3 py-2.5 bg-[#F7FAF8] border-t border-[#E7F0EA] flex flex-wrap items-center justify-between gap-2 text-xs text-[#42584C]">
                              <span className="tabular-nums">
                                Ko‘rsatilmoqda:{' '}
                                <strong>
                                  {showAll
                                    ? `1–${filteredStops.length}`
                                    : `${(currentPage - 1) * pageSize + 1}–${Math.min(
                                        currentPage * pageSize,
                                        filteredStops.length
                                      )}`}
                                </strong>{' '}
                                / {filteredStops.length} ta nuqta (jami reysda {route.stops.length}{' '}
                                ta)
                              </span>

                              <div className="flex items-center gap-1.5">
                                {!showAll && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setStopPageByRoute((prev) => ({
                                          ...prev,
                                          [route.id]: Math.max(1, currentPage - 1),
                                        }))
                                      }
                                      disabled={currentPage <= 1}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#C9DDD0] rounded-md font-medium cursor-pointer disabled:opacity-40"
                                    >
                                      <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Oldingi</span>
                                    </button>
                                    <span className="font-mono px-1.5 tabular-nums">
                                      {currentPage} / {totalPages}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setStopPageByRoute((prev) => ({
                                          ...prev,
                                          [route.id]: Math.min(totalPages, currentPage + 1),
                                        }))
                                      }
                                      disabled={currentPage >= totalPages}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#C9DDD0] rounded-md font-medium cursor-pointer disabled:opacity-40"
                                    >
                                      <span>Keyingi</span>
                                      <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowAllStopsByRoute((prev) => ({
                                      ...prev,
                                      [route.id]: !showAll,
                                    }))
                                  }
                                  className="px-2.5 py-1 font-semibold text-[#14532D] bg-[#ECFDF3] border border-[#BBF7D0] rounded-md cursor-pointer"
                                >
                                  {showAll
                                    ? 'Sahifalashga qaytish'
                                    : `Barchasini ko‘rsatish (${filteredStops.length})`}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}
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
                    {o.requesterName} ·{' '}
                    {o.wasteType === 'Qurilish' ? 'Qurilish chiqindisi' : 'Yirik gabaritli'}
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
              <div
                key={r.id}
                className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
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
