import { useMemo, useState, type FormEvent } from 'react';
import { BarChart3, Building2, Download, History, Lock, MapPin, ShieldCheck, Truck } from 'lucide-react';
import type { AppState, TerritoryId } from '../shared/types';
import type { AnalyticsSnapshot } from '../shared/analytics';
import { api, type StateEnvelope } from '../lib/api';
import {
  COMPLAINT_STATUS_LABELS,
  CONTRACT_FREQ_LABELS,
  CONTRACT_STATUS_LABELS,
  DATA_SOURCE_LABELS,
  DRIVER_AVAIL_LABELS,
  ROUTE_STATUS_LABELS,
  VEHICLE_STATUS_LABELS,
  formatDateTime,
  formatKg,
  formatNumber,
  formatUzs,
  statusTone,
} from '../lib/format';

interface AdminDashboardProps {
  state: AppState;
  analytics: AnalyticsSnapshot;
  onSwitchTerritory?: (territory: TerritoryId) => Promise<void>;
  onSync: (env: StateEnvelope, message?: string) => void;
  onError: (msg: string) => void;
}

type AdminTab = 'analytics' | 'territory' | 'fleet' | 'business' | 'tariffs' | 'security';

export function AdminDashboard({
  state,
  analytics,
  onSwitchTerritory,
  onSync,
  onError,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('analytics');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Territory filters & forms
  const [filterStreetId, setFilterStreetId] = useState<string>('all');
  const [searchHousehold, setSearchHousehold] = useState('');
  const [newMahallaName, setNewMahallaName] = useState('');
  const [newMahallaDistrict, setNewMahallaDistrict] = useState('');
  const [newStreetMahallaId, setNewStreetMahallaId] = useState(state.mahallas[0]?.id ?? '');
  const [newStreetName, setNewStreetName] = useState('');
  const [newHhStreetId, setNewHhStreetId] = useState(state.streets[0]?.id ?? '');
  const [newHhOwner, setNewHhOwner] = useState('');
  const [newHhNum, setNewHhNum] = useState(76);

  // Fleet & driver add forms
  const [vehPlate, setVehPlate] = useState('');
  const [vehModel, setVehModel] = useState('');
  const [vehType, setVehType] = useState<'Maishiy' | 'Maxsus'>('Maishiy');
  const [vehCap, setVehCap] = useState(3200);
  const [drvName, setDrvName] = useState('');
  const [drvPhone, setDrvPhone] = useState('+998 90 ');

  // Tariffs drafts
  const [tariffDrafts, setTariffDrafts] = useState<Record<string, number>>({});

  const filteredHouseholds = useMemo(() => {
    const q = searchHousehold.trim().toLowerCase();
    return state.households.filter((h) => {
      if (filterStreetId !== 'all' && h.streetId !== filterStreetId) return false;
      if (!q) return true;
      return (
        h.ownerName.toLowerCase().includes(q) ||
        h.code.toLowerCase().includes(q) ||
        String(h.houseNumber).includes(q)
      );
    });
  }, [state.households, filterStreetId, searchHousehold]);

  const handleAddMahalla = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const env = await api.addMahalla({
        name: newMahallaName,
        district: newMahallaDistrict || 'Toshkent tumani',
        scheduleDays: 'Dushanba, Chorshanba, Juma',
      });
      setNewMahallaName('');
      setNewMahallaDistrict('');
      onSync(env, 'Yangi mahalla qo‘shildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Xatolik');
    }
  };

  const handleAddStreet = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const env = await api.addStreet({
        mahallaId: newStreetMahallaId,
        name: newStreetName,
        distanceFromDepotKm: 9.2,
      });
      setNewStreetName('');
      onSync(env, 'Yangi ko‘cha qo‘shildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Xatolik');
    }
  };

  const handleAddHousehold = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const env = await api.addHousehold({
        streetId: newHhStreetId,
        houseNumber: newHhNum,
        ownerName: newHhOwner,
        phone: '+998 90 333 22 11',
        avgWasteKg: 50,
      });
      setNewHhOwner('');
      setNewHhNum((n) => n + 1);
      onSync(env, 'Yangi xonadon bazaga qo‘shildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Xatolik');
    }
  };

  const handleAddVehicle = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const env = await api.addVehicle({
        plateNumber: vehPlate,
        model: vehModel || 'Isuzu NPR',
        type: vehType,
        capacityKg: vehCap,
        fuelConsumptionPer100Km: vehType === 'Maxsus' ? 27.5 : 19.0,
        assignedMahallaIds: state.mahallas.map((m) => m.id),
      });
      setVehPlate('');
      setVehModel('');
      onSync(env, 'Yangi texnika avtoparkka qo‘shildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Xatolik');
    }
  };

  const handleAddDriver = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const env = await api.addDriver({
        fullName: drvName,
        phone: drvPhone,
        licenseCategory: 'C',
      });
      setDrvName('');
      onSync(env, 'Yangi haydovchi ro‘yxatga qo‘shildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Xatolik');
    }
  };

  const handleUpdateContractStatus = async (contractId: string, status: string) => {
    setBusyId(contractId);
    try {
      const env = await api.updateContractStatus(contractId, status);
      onSync(env, 'Shartnoma holati yangilandi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveComplaint = async (complaintId: string) => {
    setBusyId(complaintId);
    try {
      const env = await api.updateComplaint(
        complaintId,
        'HalQilindi',
        'Dispetcher bilan muvofiqlashtirildi va nazoratga olindi.'
      );
      onSync(env, 'Shikoyat "Hal qilindi" holatiga o‘tkazildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveTariff = async (tariffId: string, currentPrice: number, active: boolean) => {
    const nextPrice = tariffDrafts[tariffId] ?? currentPrice;
    setBusyId(tariffId);
    try {
      const env = await api.updateTariff(tariffId, nextPrice, active);
      onSync(env, 'Tarif narxi yangilandi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Xatolik');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#DCE7E0]">
        <div>
          <p className="text-xs font-medium text-[#15803D] mb-1">
            Administrator boshqaruv markazi · Barcha modullar va shaffof analitika
          </p>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
            Administrator va hisobotlar
          </h1>
          <p className="text-sm text-[#42584C] mt-1">
            Haqiqiy o‘lchovlar, taxminiy hisob-kitoblar va DEMO yozuvlar alohida ko‘rsatiladi.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EEF5F0] rounded-lg border border-[#DCE7E0] w-fit max-w-full">
        {[
          { id: 'analytics' as const, label: 'Analitika va hisobotlar' },
          { id: 'territory' as const, label: `Mahalla va xonadonlar (${state.households.length})` },
          { id: 'fleet' as const, label: `Texnika va haydovchilar (${state.vehicles.length})` },
          { id: 'business' as const, label: `Biznes va shikoyatlar (${state.contracts.length})` },
          { id: 'tariffs' as const, label: `Tariflar (${state.tariffs.length})` },
          { id: 'security' as const, label: `Xavfsizlik va Audit (${(state.auditLogs ?? []).length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'bg-white text-[#14532D] shadow-xs'
                : 'text-[#42584C] hover:text-[#0F1F17]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'analytics' && (
        <div className="space-y-6">
          {/* Primary Analytics Cards — clearly distinguishing HAQIQIY, TAXMINIY, and DEMO */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
              <div className="flex items-center justify-between text-xs text-[#526B5D] mb-1">
                <span>Yakunlangan reyslar</span>
                <BarChart3 className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
              </div>
              <p className="font-display text-3xl font-bold text-[#0F1F17] tabular-nums">
                {analytics.completedTripsTotal}
              </p>
              <p className="text-xs text-[#42584C] mt-2 tabular-nums">
                Haqiqiy sessiya: <strong>{analytics.completedTripsActual}</strong> · DEMO baza:{' '}
                <strong>{analytics.completedTripsDemo}</strong>
              </p>
            </div>

            <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
              <div className="text-xs text-[#526B5D] mb-1">Yig‘ilgan chiqindi vazni</div>
              <p className="font-display text-3xl font-bold text-[#15803D] tabular-nums">
                {formatKg(analytics.actualMeasuredWeightKg)}
              </p>
              <p className="text-xs text-[#42584C] mt-2 tabular-nums">
                <strong className="text-emerald-800">Haqiqiy o‘lchov</strong> · DEMO baza:{' '}
                {formatKg(analytics.demoBaselineWeightKg)} · Taxminiy faol reja:{' '}
                {formatKg(analytics.estimatedActiveWeightKg)}
              </p>
            </div>

            <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
              <div className="text-xs text-[#526B5D] mb-1">Xizmat qamrovi</div>
              <p className="font-display text-3xl font-bold text-[#0F1F17] tabular-nums">
                {analytics.serviceCoveragePercent}%
              </p>
              <p className="text-xs text-[#42584C] mt-2 tabular-nums">
                {formatNumber(analytics.servedHouseholds)} / {formatNumber(analytics.totalHouseholds)} xonadon ·
                Aholi tasdiqlagan: <strong>{analytics.confirmedResidentCollections}</strong>
              </p>
            </div>

            <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
              <div className="text-xs text-[#526B5D] mb-1">Yoqilg‘i va operatsion tejamkorlik</div>
              <p className="font-display text-3xl font-bold text-[#0F1F17] tabular-nums">
                {formatUzs(analytics.estimatedOperationalSavingsUzs)}
              </p>
              <p className="text-xs text-[#42584C] mt-2 tabular-nums">
                <strong className="text-amber-700">Taxminiy hisob</strong> · Sarf:{' '}
                {analytics.totalFuelConsumedL} L · Tejalgan: {analytics.estimatedFuelSavedL} L
              </p>
            </div>
          </div>

          {/* Data Integrity Distinction Table + Mahalla Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-6 bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
              <h2 className="font-display text-base font-bold text-[#0F1F17]">
                Ma’lumot turlarini aniq ajratish (Shaffoflik jadvali)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                <thead className="bg-[#F7FAF8] text-[#526B5D] border-b border-[#E7F0EA]">
                  <tr>
                    <th className="py-2 px-3 font-medium">Ko‘rsatkich</th>
                    <th className="py-2 px-3 font-medium">Manba turi</th>
                    <th className="py-2 px-3 font-medium text-right">Qiymat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7F0EA]">
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-[#0F1F17]">Haydovchi o‘lchagan yig‘im</td>
                    <td className="py-2.5 px-3 text-emerald-700 font-semibold whitespace-nowrap">Haqiqiy o‘lchov</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right font-semibold whitespace-nowrap">
                      {formatKg(analytics.actualMeasuredWeightKg)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-[#0F1F17]">Faol va taklif marshrutlar vazni</td>
                    <td className="py-2.5 px-3 text-amber-700 font-semibold whitespace-nowrap">Taxminiy hisob</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                      {formatKg(analytics.estimatedActiveWeightKg)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-[#0F1F17]">Tarixiy boshlang‘ich reyslar</td>
                    <td className="py-2.5 px-3 text-[#526B5D] font-semibold whitespace-nowrap">DEMO yozuv</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                      {formatKg(analytics.demoBaselineWeightKg)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-[#0F1F17]">Haqiqiy reys yoqilg‘i sarfi</td>
                    <td className="py-2.5 px-3 text-emerald-700 font-semibold whitespace-nowrap">Haqiqiy o‘lchov</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                      {analytics.actualFuelConsumedL} L
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-[#0F1F17]">AI optimallashtirish tejamkorligi</td>
                    <td className="py-2.5 px-3 text-amber-700 font-semibold whitespace-nowrap">Taxminiy hisob</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                      {analytics.estimatedFuelSavedL} L · {formatUzs(analytics.estimatedOperationalSavingsUzs)}
                    </td>
                  </tr>
                </tbody>
                </table>
              </div>
            </section>

            <section className="lg:col-span-6 bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
              <h2 className="font-display text-base font-bold text-[#0F1F17]">
                Mahallalar bo‘yicha qamrov va yig‘im
              </h2>
              <div className="space-y-4">
                {analytics.mahallaBreakdown.map((m) => (
                  <div key={m.mahallaId} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#0F1F17]">{m.mahallaName}</span>
                      <span className="font-mono tabular-nums text-[#374B40]">
                        {m.servedHouseholds}/{m.totalHouseholds} xonadon ({m.coveragePercent}%)
                      </span>
                    </div>
                    <div className="h-2.5 bg-[#EEF5F0] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#15803D] rounded-full"
                        style={{ width: `${m.coveragePercent}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-[#526B5D] tabular-nums">
                      Haqiqiy yig‘im: <strong>{formatKg(m.collectedActualKg)}</strong> · DEMO baza:{' '}
                      {formatKg(m.collectedDemoKg)}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* All Routes Ledger */}
          <section className="bg-white border border-[#DCE7E0] rounded-xl p-6">
            <h2 className="font-display text-base font-bold text-[#0F1F17] mb-3">
              Barcha reyslar jurnali ({state.routes.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7FAF8] text-[#526B5D] border-b border-[#E7F0EA]">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Kod</th>
                    <th className="py-2.5 px-3 font-medium">Marshrut</th>
                    <th className="py-2.5 px-3 font-medium">Holat</th>
                    <th className="py-2.5 px-3 font-medium">Manba</th>
                    <th className="py-2.5 px-3 font-medium text-right">Taxminiy</th>
                    <th className="py-2.5 px-3 font-medium text-right">Haqiqiy</th>
                    <th className="py-2.5 px-3 font-medium text-right">Yoqilg‘i</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7F0EA]">
                  {state.routes.map((r) => (
                    <tr key={r.id} className="hover:bg-[#FAFCFB]">
                      <td className="py-2.5 px-3 font-mono font-semibold text-[#14532D]">{r.code}</td>
                      <td className="py-2.5 px-3 font-medium text-[#0F1F17]">{r.title}</td>
                      <td className={`py-2.5 px-3 ${statusTone(r.status)}`}>{ROUTE_STATUS_LABELS[r.status]}</td>
                      <td className="py-2.5 px-3 text-[#526B5D]">{DATA_SOURCE_LABELS[r.source]}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right">
                        {formatKg(r.totalEstimatedKg)}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right font-semibold">
                        {formatKg(r.totalActualKg)}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right">
                        {r.estimatedFuelL} L
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'territory' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Add Mahalla */}
            <form onSubmit={handleAddMahalla} className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
                <h2 className="font-display text-sm font-bold text-[#0F1F17]">
                  Mahalla qo‘shish ({state.mahallas.length})
                </h2>
              </div>
              <input
                type="text"
                required
                placeholder="Mahalla nomi (masalan: Mirzo Ulug‘bek-2 MFY)"
                value={newMahallaName}
                onChange={(e) => setNewMahallaName(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#C9DDD0] rounded-lg"
              />
              <input
                type="text"
                placeholder="Tuman nomi"
                value={newMahallaDistrict}
                onChange={(e) => setNewMahallaDistrict(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#C9DDD0] rounded-lg"
              />
              <button
                type="submit"
                className="w-full py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
              >
                Mahalla qo‘shish
              </button>
            </form>

            {/* Add Street */}
            <form onSubmit={handleAddStreet} className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
              <h2 className="font-display text-sm font-bold text-[#0F1F17]">
                Ko‘cha qo‘shish ({state.streets.length})
              </h2>
              <select
                aria-label="Ko‘cha uchun mahalla"
                value={newStreetMahallaId}
                onChange={(e) => setNewStreetMahallaId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-[#C9DDD0] rounded-lg"
              >
                {state.mahallas.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Ko‘cha nomi"
                value={newStreetName}
                onChange={(e) => setNewStreetName(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#C9DDD0] rounded-lg"
              />
              <button
                type="submit"
                className="w-full py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
              >
                Ko‘cha qo‘shish
              </button>
            </form>

            {/* Add Household */}
            <form onSubmit={handleAddHousehold} className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
              <h2 className="font-display text-sm font-bold text-[#0F1F17]">
                Xonadon qo‘shish ({state.households.length})
              </h2>
              <select
                aria-label="Xonadon ko‘chasi"
                value={newHhStreetId}
                onChange={(e) => setNewHhStreetId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-[#C9DDD0] rounded-lg"
              >
                {state.streets.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  min={1}
                  required
                  value={newHhNum}
                  onChange={(e) => setNewHhNum(Number(e.target.value))}
                  className="h-9 px-2 text-xs font-mono border border-[#C9DDD0] rounded-lg"
                  placeholder="Uy №"
                />
                <input
                  type="text"
                  required
                  placeholder="Egasi F.I.Sh."
                  value={newHhOwner}
                  onChange={(e) => setNewHhOwner(e.target.value)}
                  className="col-span-2 h-9 px-2.5 text-xs border border-[#C9DDD0] rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
              >
                Xonadon qo‘shish
              </button>
            </form>
          </div>

          {/* Households Registry Table */}
          <section className="bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold text-[#0F1F17]">
                Xonadonlar reyestri ({filteredHouseholds.length} / {state.households.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Ko‘cha bo‘yicha filtrlash"
                  value={filterStreetId}
                  onChange={(e) => setFilterStreetId(e.target.value)}
                  className="h-9 px-2.5 text-xs bg-white border border-[#C9DDD0] rounded-lg"
                >
                  <option value="all">Barcha ko‘chalar (300 ta)</option>
                  {state.streets.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <input
                  type="search"
                  placeholder="F.I.Sh., kod yoki uy raqami..."
                  value={searchHousehold}
                  onChange={(e) => setSearchHousehold(e.target.value)}
                  className="h-9 px-3 text-xs border border-[#C9DDD0] rounded-lg w-56"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7FAF8] text-[#526B5D] border-b border-[#E7F0EA]">
                  <tr>
                    <th className="py-2 px-3 font-medium">Kod</th>
                    <th className="py-2 px-3 font-medium">Egasi</th>
                    <th className="py-2 px-3 font-medium">Ko‘cha va uy</th>
                    <th className="py-2 px-3 font-medium text-right">O‘rtacha vazn</th>
                    <th className="py-2 px-3 font-medium">Majburiy muddat</th>
                    <th className="py-2 px-3 font-medium">Holat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7F0EA]">
                  {filteredHouseholds.slice(0, 40).map((h) => {
                    const st = state.streets.find((s) => s.id === h.streetId);
                    return (
                      <tr key={h.id} className="hover:bg-[#FAFCFB]">
                        <td className="py-2 px-3 font-mono text-[#14532D]">{h.code}</td>
                        <td className="py-2 px-3 font-medium text-[#0F1F17]">{h.ownerName}</td>
                        <td className="py-2 px-3 text-[#42584C]">{st?.name}, {h.houseNumber}-uy</td>
                        <td className="py-2 px-3 font-mono tabular-nums text-right">{formatKg(h.avgWasteKg)}</td>
                        <td className="py-2 px-3 font-mono tabular-nums text-[#526B5D]">
                          {formatDateTime(h.mandatoryDeadline)}
                        </td>
                        <td className="py-2 px-3">
                          {h.requiresPickup ? (
                            <span className="text-amber-700 font-medium">Yig‘im kerak</span>
                          ) : (
                            <span className="text-emerald-700 font-medium">Xizmat ko‘rsatilgan</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {filteredHouseholds.length > 40 && (
                <p className="text-xs text-[#526B5D] pt-3">
                  Dastlabki 40 ta xonadon ko‘rsatilmoqda. Aniq xonadonni topish uchun ko‘cha filtri yoki qidiruvdan foydalaning.
                </p>
              )}
            </div>
          </section>
        </div>
      )}

      {activeTab === 'fleet' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Truck className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#0F1F17]">
                Avtopark va haydovchilar ro‘yxati
              </h2>
            </div>

            <div className="divide-y divide-[#E7F0EA]">
              {state.vehicles.map((v) => {
                const drv = state.drivers.find((d) => d.id === v.driverId);
                return (
                  <div key={v.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-mono font-bold text-[#0F1F17]">{v.plateNumber}</span> ·{' '}
                      <span>{v.model} ({v.type})</span>
                      <p className="text-[#526B5D]">
                        Sig‘im: {formatKg(v.capacityKg)} · Yuk: {formatKg(v.currentLoadKg)} · Haydovchi:{' '}
                        {drv ? `${drv.fullName} (${DRIVER_AVAIL_LABELS[drv.availability]})` : 'Tayinlanmagan'}
                      </p>
                    </div>
                    <span className={statusTone(v.status)}>{VEHICLE_STATUS_LABELS[v.status]}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="lg:col-span-5 space-y-5">
            <form onSubmit={handleAddVehicle} className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-[#0F1F17]">Yangi texnika qo‘shish</h3>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="01 D 505 OK"
                  value={vehPlate}
                  onChange={(e) => setVehPlate(e.target.value)}
                  className="h-9 px-3 text-xs font-mono border border-[#C9DDD0] rounded-lg"
                />
                <input
                  type="text"
                  required
                  placeholder="Isuzu / MAN modeli"
                  value={vehModel}
                  onChange={(e) => setVehModel(e.target.value)}
                  className="h-9 px-3 text-xs border border-[#C9DDD0] rounded-lg"
                />
                <select
                  aria-label="Texnika turi"
                  value={vehType}
                  onChange={(e) => setVehType(e.target.value as 'Maishiy' | 'Maxsus')}
                  className="h-9 px-2.5 text-xs bg-white border border-[#C9DDD0] rounded-lg"
                >
                  <option value="Maishiy">Maishiy</option>
                  <option value="Maxsus">Maxsus</option>
                </select>
                <input
                  type="number"
                  min={500}
                  value={vehCap}
                  onChange={(e) => setVehCap(Number(e.target.value))}
                  className="h-9 px-3 text-xs font-mono border border-[#C9DDD0] rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
              >
                Texnikani qo‘shish
              </button>
            </form>

            <form onSubmit={handleAddDriver} className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-[#0F1F17]">Yangi haydovchi qo‘shish</h3>
              <input
                type="text"
                required
                placeholder="Haydovchi F.I.Sh."
                value={drvName}
                onChange={(e) => setDrvName(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#C9DDD0] rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="+998 90 123 45 67"
                value={drvPhone}
                onChange={(e) => setDrvPhone(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#C9DDD0] rounded-lg"
              />
              <button
                type="submit"
                className="w-full py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
              >
                Haydovchini qo‘shish
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === 'business' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#0F1F17]">
                Biznes shartnomalari boshqaruvi ({state.contracts.length})
              </h2>
            </div>

            <div className="divide-y divide-[#E7F0EA]">
              {state.contracts.map((c) => {
                const biz = state.businesses.find((b) => b.id === c.businessId);
                return (
                  <div key={c.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-[#0F1F17]">
                        {biz?.name} ({biz?.legalType}) · STIR {biz?.stir}
                      </p>
                      <p className="text-[#42584C] tabular-nums">
                        {CONTRACT_FREQ_LABELS[c.serviceFrequency]} · {formatKg(c.estimatedPickupKg)} ·{' '}
                        {formatUzs(c.monthlyTariffUzs)} ·{' '}
                        <span className={statusTone(c.status)}>{CONTRACT_STATUS_LABELS[c.status]}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {c.status !== 'Faol' && (
                        <button
                          type="button"
                          onClick={() => void handleUpdateContractStatus(c.id, 'Faol')}
                          disabled={busyId === c.id}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] rounded-md cursor-pointer"
                        >
                          Faollashtirish
                        </button>
                      )}
                      {c.status === 'Faol' && (
                        <button
                          type="button"
                          onClick={() => void handleUpdateContractStatus(c.id, 'Toxtatilgan')}
                          disabled={busyId === c.id}
                          className="px-3 py-1.5 text-xs font-semibold text-red-700 border border-red-200 rounded-md cursor-pointer"
                        >
                          To‘xtatish
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="lg:col-span-5 bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#0F1F17]">
                Aholi shikoyatlari ({state.complaints.length})
              </h2>
            </div>

            <div className="divide-y divide-[#E7F0EA]">
              {state.complaints.map((cmp) => {
                const hh = state.households.find((h) => h.id === cmp.householdId);
                return (
                  <div key={cmp.id} className="py-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#0F1F17]">{cmp.category}</span>
                      <span className={statusTone(cmp.status)}>{COMPLAINT_STATUS_LABELS[cmp.status]}</span>
                    </div>
                    <p className="text-[#42584C]">{hh?.ownerName}: {cmp.description}</p>
                    {cmp.status !== 'HalQilindi' && (
                      <button
                        type="button"
                        onClick={() => void handleResolveComplaint(cmp.id)}
                        disabled={busyId === cmp.id}
                        className="px-3 py-1 text-xs font-semibold text-white bg-[#15803D] rounded cursor-pointer"
                      >
                        Hal qilindi deb belgilash
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {activeTab === 'tariffs' && (
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-[#0F1F17]">
            Xizmat tariflarini boshqarish
          </h2>
          <div className="divide-y divide-[#E7F0EA]">
            {state.tariffs.map((t) => (
              <div key={t.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-mono text-[#14532D] font-semibold">{t.code}</span> ·{' '}
                  <span className="font-semibold text-[#0F1F17]">{t.title}</span>
                  <p className="text-[#526B5D]">Toifa: {t.category} · Birlik: {t.unitLabel}</p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    aria-label={`${t.title} narxi`}
                    step={1000}
                    value={tariffDrafts[t.id] ?? t.priceUzs}
                    onChange={(e) =>
                      setTariffDrafts((prev) => ({ ...prev, [t.id]: Number(e.target.value) }))
                    }
                    className="h-9 w-36 px-2.5 text-right font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveTariff(t.id, t.priceUzs, t.active)}
                    disabled={busyId === t.id}
                    className="h-9 px-4 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Saqlash
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {activeTab === 'security' && (
        <div className="space-y-6">
          {/* Territory Switcher + Backup Export */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3 text-xs">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-[#0F1F17]">
                  Pilot sinov hududi (SINTETIK DEMO)
                </h2>
              </div>
              <p className="text-[#42584C]">
                Toshkent asosiy sinov bazasini saqlagan holda Jizzax shahri pilot ssenariysiga o‘ting. Ikkala hudud ham sintetik DEMO bo‘lib, hech qanday tasdiqlanmagan hamkorlikni da’vo qilmaydi.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void onSwitchTerritory?.('toshkent')}
                  className={`px-4 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                    state.territoryId === 'toshkent'
                      ? 'bg-[#15803D] text-white border-[#15803D]'
                      : 'bg-white text-[#374B40] border-[#DCE7E0] hover:bg-[#ECFDF3]'
                  }`}
                >
                  Toshkent (300 xonadon · DEMO)
                </button>
                <button
                  type="button"
                  onClick={() => void onSwitchTerritory?.('jizzax')}
                  className={`px-4 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                    state.territoryId === 'jizzax'
                      ? 'bg-[#15803D] text-white border-[#15803D]'
                      : 'bg-white text-[#374B40] border-[#DCE7E0] hover:bg-[#ECFDF3]'
                  }`}
                >
                  Jizzax pilot (180 xonadon · DEMO)
                </button>
              </div>
            </section>

            <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3 text-xs">
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-[#0F1F17]">
                  Zaxira nusxa va tiklash (Backup Export)
                </h2>
              </div>
              <p className="text-[#42584C]">
                Joriy izolyatsiya qilingan sessiyaning to‘liq holatini, marshrutlarni, nizolarni va audit jurnalini JSON formatida zaxira nusxa sifatida yuklab oling.
              </p>
              <a
                href={api.backupDownloadUrl()}
                download
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>JSON zaxira nusxasini yuklab olish</span>
              </a>
            </section>
          </div>

          {/* DEMO vs Production Security Readiness Matrix */}
          <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#0F1F17]">
                Xavfsizlik va ishlab chiqarish (Production) tayyorlik matritsasi
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7FAF8] text-[#526B5D] border-b border-[#E7F0EA]">
                  <tr>
                    <th className="py-2 px-3 font-medium">Xavfsizlik qatlami</th>
                    <th className="py-2 px-3 font-medium">Joriy DEMO holati</th>
                    <th className="py-2 px-3 font-medium">Production (Real joriy etish) talabi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7F0EA]">
                  <tr>
                    <td className="py-2.5 px-3 font-semibold text-[#0F1F17]">Sessiya va rol almashuvi (RBAC)</td>
                    <td className="py-2.5 px-3 text-emerald-700">Faol: HttpOnly cookie + CSRF sarlavhasi, email/parolsiz izolyatsiyalangan 5 rol</td>
                    <td className="py-2.5 px-3 text-[#42584C]">JWT/OAuth2 + OneID / SMS OTP, korxona va xonadon darajasida majburiy RBAC</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-semibold text-[#0F1F17]">Ma’lumot izolyatsiyasi</td>
                    <td className="py-2.5 px-3 text-emerald-700">Faol: Har bir brauzer sessiyasi alohida fayl, haqiqiy fuqarolar PII ma’lumoti yo‘q</td>
                    <td className="py-2.5 px-3 text-[#42584C]">PostgreSQL Row-Level Security (RLS), korxona/mahalla bo‘yicha qat’iy ajratish</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-semibold text-[#0F1F17]">Hududiy admin nazorati</td>
                    <td className="py-2.5 px-3 text-emerald-700">Faol: /api/regional/overview server sarlavhasi tekshiruvi bilan himoyalangan</td>
                    <td className="py-2.5 px-3 text-[#42584C]">Davlat vakolatli kaliti va IP/mTLS cheklovi</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-semibold text-[#0F1F17]">Ma’lumotlar bazasi va zaxira</td>
                    <td className="py-2.5 px-3 text-amber-700">JSON fayl sessiya + JSON zaxira eksporti (DEMO)</td>
                    <td className="py-2.5 px-3 text-[#42584C]">Managed PostgreSQL + avtomatik kunlik PITR zaxira + sxema migratsiyasi</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-semibold text-[#0F1F17]">Audit jurnali (Audit Trail)</td>
                    <td className="py-2.5 px-3 text-emerald-700">Faol: Barcha muhim maqom o‘zgarishlari vaqt belgisi bilan yoziladi</td>
                    <td className="py-2.5 px-3 text-[#42584C]">O‘zgartirib bo‘lmaydigan (append-only) SIEM/Cloud Logging arxivi</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Live Audit Trail */}
          <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-[#0F1F17]">
                  Vaqt belgili audit jurnali ({(state.auditLogs ?? []).length} ta yozuv)
                </h2>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7FAF8] text-[#526B5D] border-b border-[#E7F0EA]">
                  <tr>
                    <th className="py-2 px-3 font-medium">Vaqt</th>
                    <th className="py-2 px-3 font-medium">Ishtirokchi</th>
                    <th className="py-2 px-3 font-medium">Amal</th>
                    <th className="py-2 px-3 font-medium">O‘zgarish</th>
                    <th className="py-2 px-3 font-medium">Tafsilot</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7F0EA]">
                  {(state.auditLogs ?? []).slice(0, 30).map((log) => (
                    <tr key={log.id} className="hover:bg-[#FAFCFB]">
                      <td className="py-2 px-3 font-mono whitespace-nowrap text-[#526B5D]">
                        {formatDateTime(log.timestamp)}
                      </td>
                      <td className="py-2 px-3 font-medium text-[#0F1F17] whitespace-nowrap">
                        {log.actorRole} · {log.entityType}
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] text-[#14532D] whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap text-[#42584C]">
                        {log.previousStatus || log.newStatus
                          ? `${log.previousStatus ?? '—'} → ${log.newStatus ?? '—'}`
                          : '—'}
                      </td>
                      <td className="py-2 px-3 text-[#374B40]">{log.summaryUz}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
