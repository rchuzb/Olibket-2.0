import { useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Wrench } from 'lucide-react';
import type { AppState, MaintenanceRecordType, VehicleStatus } from '../shared/types';
import { computeFleetMaintenanceSummary } from '../shared/maintenance';
import { api, type StateEnvelope } from '../lib/api';
import {
  DATA_SOURCE_LABELS,
  MAINTENANCE_TYPE_LABELS,
  VEHICLE_STATUS_LABELS,
  formatNumber,
  formatUzs,
  statusTone,
} from '../lib/format';

interface FleetMaintenancePageProps {
  state: AppState;
  onSync: (env: StateEnvelope, message?: string) => void;
  onError: (msg: string) => void;
}

export function FleetMaintenancePage({ state, onSync, onError }: FleetMaintenancePageProps) {
  const summary = useMemo(() => computeFleetMaintenanceSummary(state), [state]);

  const [vehicleId, setVehicleId] = useState<string>(state.vehicles[0]?.id ?? '');
  const [recordType, setRecordType] = useState<MaintenanceRecordType>('RejaliTO');
  const [description, setDescription] = useState('');
  const [costUzs, setCostUzs] = useState<number>(1250000);
  const [performedBy, setPerformedBy] = useState('Maxsustrans texnik servis markazi');
  const [setUnderMaint, setSetUnderMaint] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyVehId, setBusyVehId] = useState<string | null>(null);

  const handleAddRecord = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const env = await api.addMaintenanceRecord({
        vehicleId,
        type: recordType,
        description,
        costUzs,
        performedBy,
        setUnderMaintenance: setUnderMaint,
        completed: !setUnderMaint,
      });
      setDescription('');
      onSync(
        env,
        setUnderMaint
          ? 'Texnik xizmat yozuvi saqlandi va texnika "Ta’mirda" holatiga o‘tkazildi (yangi reyslarga biriktirilmaydi).'
          : 'Texnik xizmat yozuvi saqlandi va texnika jadvali yangilandi.'
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Texnik xizmatni saqlashda xatolik');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleMaintenanceStatus = async (vid: string, nextStatus: VehicleStatus) => {
    setBusyVehId(vid);
    try {
      const env = await api.updateVehicleMaintenance(vid, { status: nextStatus });
      onSync(
        env,
        nextStatus === 'Tamirda'
          ? 'Texnika "Ta’mirda" holatiga o‘tkazildi — AI rejalashtirish yangi reys bermaydi.'
          : 'Texnika "Faol" holatga qaytarildi.'
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Holatni o‘zgartirishda xatolik');
    } finally {
      setBusyVehId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#DCE7E0]">
        <p className="text-xs font-medium text-[#15803D] mb-1">
          Avtopark texnik holati · Masofa, moto-soat va texnik ko‘rik jadvallari
        </p>
        <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
          Avtopark texnik xizmati
        </h1>
        <p className="text-sm text-[#42584C] mt-1">
          Ta’mirdagi yoki nosoz texnikalar avtomatik ravishda yangi marshrutlarga biriktirishdan
          bloklanadi.
        </p>
      </div>

      {/* Honest Methodology Disclosure */}
      <div className="p-4 bg-[#F7FAF8] border border-[#DCE7E0] rounded-xl text-xs text-[#374B40] flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" aria-hidden="true" />
        <p>{summary.methodologyDisclosureUz}</p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <p className="text-xs text-[#526B5D]">Bloklangan (Ta’mirda / Buzilgan)</p>
          <p className="font-display text-2xl font-bold text-red-700 mt-1 tabular-nums">
            {summary.vehiclesUnderMaintenanceCount} ta
          </p>
        </div>
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <p className="text-xs text-[#526B5D]">TO / Ko‘rik muddati yaqin</p>
          <p className="font-display text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {summary.vehiclesDueSoonCount} ta
          </p>
        </div>
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <p className="text-xs text-[#526B5D]">Haqiqiy ta’mir xarajatlari</p>
          <p className="font-display text-xl font-bold text-[#0F1F17] mt-1 tabular-nums">
            {formatUzs(summary.actualRepairExpenseUzs)}
          </p>
        </div>
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <p className="text-xs text-[#526B5D]">DEMO tarixiy ta’mir xarajatlari</p>
          <p className="font-display text-xl font-bold text-[#526B5D] mt-1 tabular-nums">
            {formatUzs(summary.demoRepairExpenseUzs)}
          </p>
        </div>
      </div>

      {/* Vehicle Maintenance Reminders Table */}
      <section className="bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#0F1F17]">
          Texnikalar holati va rejali TO eslatmalari
        </h2>
        <div className="overflow-x-auto border border-[#E7F0EA] rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7FAF8] text-[#526B5D] border-b border-[#E7F0EA]">
              <tr>
                <th className="py-2.5 px-3 font-medium">Texnika</th>
                <th className="py-2.5 px-3 font-medium text-right">Masofa (km)</th>
                <th className="py-2.5 px-3 font-medium text-right">Moto-soat</th>
                <th className="py-2.5 px-3 font-medium">Keyingi ko‘rik</th>
                <th className="py-2.5 px-3 font-medium">Eslatma (qoida asosida)</th>
                <th className="py-2.5 px-3 font-medium text-right">Reysga ruxsat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7F0EA]">
              {state.vehicles.map((v) => {
                const rem = summary.reminders.find((r) => r.vehicleId === v.id);
                const blocked = rem?.blocksRouting ?? false;
                return (
                  <tr key={v.id} className="hover:bg-[#FAFCFB]">
                    <td className="py-3 px-3">
                      <p className="font-mono font-bold text-[#0F1F17]">{v.plateNumber}</p>
                      <p className="text-[11px] text-[#526B5D]">
                        {v.model} · <span className={statusTone(v.status)}>{VEHICLE_STATUS_LABELS[v.status]}</span>
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {formatNumber(v.mileageKm)} km
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {formatNumber(v.workingHours)} soat
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-[#42584C]">
                      {v.nextInspectionDueDate}
                    </td>
                    <td className="py-3 px-3 max-w-xs">
                      <span className={statusTone(rem?.severity ?? 'Normal')}>
                        {rem?.reasonUz}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      {blocked ? (
                        <button
                          type="button"
                          onClick={() => void handleToggleMaintenanceStatus(v.id, 'Faol')}
                          disabled={busyVehId === v.id}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Faolga qaytarish</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleToggleMaintenanceStatus(v.id, 'Tamirda')}
                          disabled={busyVehId === v.id}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md cursor-pointer disabled:opacity-50"
                        >
                          <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Ta’mirga yuborish</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add Maintenance Record + History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-[#DCE7E0] rounded-xl p-6">
          <h2 className="font-display text-lg font-bold text-[#0F1F17] mb-1">
            Yangi texnik xizmat yoki ta’mir yozuvi
          </h2>
          <p className="text-xs text-[#42584C] mb-4">
            Bajarilgan ta’mir, TO yoki ko‘rik xarajatlarini haqiqiy hisobga qo‘shing.
          </p>
          <form onSubmit={handleAddRecord} className="space-y-3.5">
            <div>
              <label htmlFor="mnt-veh" className="block text-xs font-medium text-[#374B40] mb-1">
                Texnika
              </label>
              <select
                id="mnt-veh"
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#C9DDD0] rounded-lg"
              >
                {state.vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plateNumber} — {v.model} ({VEHICLE_STATUS_LABELS[v.status]})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="mnt-type" className="block text-xs font-medium text-[#374B40] mb-1">
                Xizmat turi
              </label>
              <select
                id="mnt-type"
                value={recordType}
                onChange={(e) => setRecordType(e.target.value as MaintenanceRecordType)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#C9DDD0] rounded-lg"
              >
                {(Object.keys(MAINTENANCE_TYPE_LABELS) as MaintenanceRecordType[]).map((t) => (
                  <option key={t} value={t}>
                    {MAINTENANCE_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="mnt-cost" className="block text-xs font-medium text-[#374B40] mb-1">
                Xarajat (so‘m)
              </label>
              <input
                id="mnt-cost"
                type="number"
                min={0}
                required
                value={costUzs}
                onChange={(e) => setCostUzs(Number(e.target.value))}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="mnt-by" className="block text-xs font-medium text-[#374B40] mb-1">
                Ijrochi ustaxona
              </label>
              <input
                id="mnt-by"
                type="text"
                value={performedBy}
                onChange={(e) => setPerformedBy(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#C9DDD0] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="mnt-desc" className="block text-xs font-medium text-[#374B40] mb-1">
                Bajarilgan ish tavsifi
              </label>
              <textarea
                id="mnt-desc"
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Masalan: Gidravlik shlanglar almashtirildi, tormoz tizimi tekshirildi..."
                className="w-full p-3 text-sm border border-[#C9DDD0] rounded-lg"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#374B40] cursor-pointer">
              <input
                type="checkbox"
                checked={setUnderMaint}
                onChange={(e) => setSetUnderMaint(e.target.checked)}
                className="rounded border-[#C9DDD0] text-[#15803D]"
              />
              <span>Texnikani &ldquo;Ta’mirda&rdquo; holatiga o‘tkazish (yangi reyslarni bloklash)</span>
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Saqlanmoqda...' : 'Texnik xizmat yozuvini saqlash'}
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 bg-white border border-[#DCE7E0] rounded-xl p-6">
          <h2 className="font-display text-lg font-bold text-[#0F1F17] mb-4">
            Texnik xizmat va ta’mir tarixi ({state.maintenanceRecords.length})
          </h2>
          <div className="divide-y divide-[#E7F0EA]">
            {state.maintenanceRecords.map((rec) => {
              const veh = state.vehicles.find((v) => v.id === rec.vehicleId);
              return (
                <div key={rec.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-mono font-bold text-[#14532D]">
                        {veh?.plateNumber ?? rec.vehicleId}
                      </span>{' '}
                      · <span className="font-semibold text-[#0F1F17]">{MAINTENANCE_TYPE_LABELS[rec.type]}</span>{' '}
                      · <span className="text-[#526B5D]">{DATA_SOURCE_LABELS[rec.source]}</span>
                    </div>
                    <span className="font-mono font-bold text-[#0F1F17] tabular-nums">
                      {formatUzs(rec.costUzs)}
                    </span>
                  </div>
                  <p className="text-xs text-[#42584C]">{rec.description}</p>
                  <p className="text-[11px] font-mono text-[#526B5D] tabular-nums">
                    Sana: {rec.date} · {formatNumber(rec.mileageAtServiceKm)} km ·{' '}
                    {rec.workingHoursAtService} soat · {rec.performedBy}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
