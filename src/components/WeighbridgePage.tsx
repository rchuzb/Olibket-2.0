import { useMemo, useState, type FormEvent } from 'react';
import { Building, PlusCircle, Scale } from 'lucide-react';
import type { AppState } from '../shared/types';
import { computeWeighbridgeSummary } from '../shared/maintenance';
import { api, type StateEnvelope } from '../lib/api';
import { DATA_SOURCE_LABELS, formatDateTime, formatKg } from '../lib/format';

interface WeighbridgePageProps {
  state: AppState;
  onSync: (env: StateEnvelope, message?: string) => void;
  onError: (msg: string) => void;
}

export function WeighbridgePage({ state, onSync, onError }: WeighbridgePageProps) {
  const summary = useMemo(() => computeWeighbridgeSummary(state), [state]);

  const [facilityId, setFacilityId] = useState<string>(state.disposalFacilities[0]?.id ?? '');
  const [vehicleId, setVehicleId] = useState<string>(state.vehicles[0]?.id ?? '');
  const [grossWeightKg, setGrossWeightKg] = useState<number>(8450);
  const [tareWeightKg, setTareWeightKg] = useState<number>(5600);
  const [operatorName, setOperatorName] = useState('A. Karimov (Tarozi operatori)');
  const [notes, setNotes] = useState('');
  const [submittingTicket, setSubmittingTicket] = useState(false);

  // Add Facility Form
  const [newFacName, setNewFacName] = useState('');
  const [newFacDistrict, setNewFacDistrict] = useState('Ohangaron tumani');
  const [newFacLicense, setNewFacLicense] = useState('');
  const [newFacModel, setNewFacModel] = useState('CAS RW-60T Elektron tarozi');
  const [newFacCapTons, setNewFacCapTons] = useState<number>(250);
  const [submittingFac, setSubmittingFac] = useState(false);

  const computedNetKg = Math.max(0, grossWeightKg - tareWeightKg);

  const handleRecordTicket = async (e: FormEvent) => {
    e.preventDefault();
    setSubmittingTicket(true);
    try {
      const res = await api.createWeighbridgeTicket({
        facilityId,
        vehicleId,
        grossWeightKg,
        tareWeightKg,
        operatorName,
        notes,
      });
      setNotes('');
      onSync(
        res,
        `Tarozi kvitansiyasi ${res.ticket.receiptNumber} (${formatKg(res.ticket.netWeightKg)} netto) rasmiylashtirildi. Texnika sig‘imi 0 kg ga tiklandi va keyingi reysga ruxsat berildi.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Tarozi kvitansiyasini saqlashda xatolik');
    } finally {
      setSubmittingTicket(false);
    }
  };

  const handleAddFacility = async (e: FormEvent) => {
    e.preventDefault();
    setSubmittingFac(true);
    try {
      const env = await api.addDisposalFacility({
        name: newFacName,
        district: newFacDistrict,
        licenseCode: newFacLicense || `POL-${Date.now().toString().slice(-4)}`,
        weighbridgeModel: newFacModel,
        dailyCapacityTons: newFacCapTons,
      });
      setNewFacName('');
      setNewFacLicense('');
      onSync(env, 'Yangi vakolatli poligon / yuk tushirish punkti qo‘shildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Poligon qo‘shishda xatolik');
    } finally {
      setSubmittingFac(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#DCE7E0]">
        <p className="text-xs font-medium text-[#15803D] mb-1">
          Poligon va tarozi boshqaruvi · Brutto, Tara va Netto tasdiqlangan o‘lchovlar
        </p>
        <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
          Poligon va tarozi nazorati
        </h1>
        <p className="text-sm text-[#42584C] mt-1">
          Har bir tarozi kvitansiyasi texnikaning joriy yuklamasini 0 kg ga tiklaydi, keyingi
          reysga ruxsat beradi va ekologik hamda iqtisodiy hisobotlarga ulanadi.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <p className="text-xs text-[#526B5D]">Vakolatli poligonlar</p>
          <p className="font-display text-2xl font-bold text-[#0F1F17] mt-1 tabular-nums">
            {state.disposalFacilities.length} ta
          </p>
        </div>
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <p className="text-xs text-[#526B5D]">Haqiqiy tarozi netto vazni</p>
          <p className="font-display text-2xl font-bold text-[#15803D] mt-1 tabular-nums">
            {formatKg(summary.totalNetActualKg)}
          </p>
          <p className="text-[11px] text-[#526B5D] tabular-nums">
            {summary.actualTicketsCount} ta haqiqiy kvitansiya
          </p>
        </div>
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <p className="text-xs text-[#526B5D]">DEMO tarozi netto vazni</p>
          <p className="font-display text-2xl font-bold text-[#526B5D] mt-1 tabular-nums">
            {formatKg(summary.totalNetDemoKg)}
          </p>
          <p className="text-[11px] text-[#526B5D] tabular-nums">
            {summary.demoTicketsCount} ta DEMO kvitansiya
          </p>
        </div>
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <p className="text-xs text-[#526B5D]">Jami rasmiylashtirilgan kvitansiyalar</p>
          <p className="font-display text-2xl font-bold text-[#0F1F17] mt-1 tabular-nums">
            {summary.totalTickets} ta
          </p>
        </div>
      </div>

      {/* Weighbridge Ticket Form + Authorized Facilities */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-[#DCE7E0] rounded-xl p-6">
          <div className="flex items-center gap-2 mb-1">
            <Scale className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[#0F1F17]">
              Tarozi kvitansiyasini rasmiylashtirish
            </h2>
          </div>
          <p className="text-xs text-[#42584C] mb-4">
            Kirish (Brutto) va chiqish (Tara) vaznlarini kiriting — Netto vazn avtomatik hisoblanadi
            va texnika yuklamasi bo‘shatiladi.
          </p>

          <form onSubmit={handleRecordTicket} className="space-y-3.5">
            <div>
              <label htmlFor="wb-fac" className="block text-xs font-medium text-[#374B40] mb-1">
                Vakolatli poligon / punkt
              </label>
              <select
                id="wb-fac"
                value={facilityId}
                onChange={(e) => setFacilityId(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#C9DDD0] rounded-lg"
              >
                {state.disposalFacilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.licenseCode})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="wb-veh" className="block text-xs font-medium text-[#374B40] mb-1">
                Chiqindi texnikasi
              </label>
              <select
                id="wb-veh"
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#C9DDD0] rounded-lg"
              >
                {state.vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plateNumber} — {v.model} (joriy yuk: {v.currentLoadKg} kg)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="wb-gross" className="block text-xs font-medium text-[#374B40] mb-1">
                  Kirish vazni — Brutto (kg)
                </label>
                <input
                  id="wb-gross"
                  type="number"
                  min={2000}
                  required
                  value={grossWeightKg}
                  onChange={(e) => setGrossWeightKg(Number(e.target.value))}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="wb-tare" className="block text-xs font-medium text-[#374B40] mb-1">
                  Chiqish vazni — Tara (kg)
                </label>
                <input
                  id="wb-tare"
                  type="number"
                  min={1500}
                  required
                  value={tareWeightKg}
                  onChange={(e) => setTareWeightKg(Number(e.target.value))}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                />
              </div>
            </div>

            <div className="p-3 bg-[#ECFDF3] border border-[#BBF7D0] rounded-lg flex items-center justify-between text-xs">
              <span className="font-medium text-[#14532D]">Hisoblangan Netto chiqindi vazni:</span>
              <span className="font-mono text-base font-bold text-[#14532D] tabular-nums">
                {formatKg(computedNetKg)}
              </span>
            </div>

            <div>
              <label htmlFor="wb-op" className="block text-xs font-medium text-[#374B40] mb-1">
                Tarozi operatori F.I.Sh.
              </label>
              <input
                id="wb-op"
                type="text"
                value={operatorName}
                onChange={(e) => setOperatorName(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#C9DDD0] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="wb-notes" className="block text-xs font-medium text-[#374B40] mb-1">
                Izoh
              </label>
              <input
                id="wb-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Masalan: 1-reys tushirildi, keyingi reysga tayyor"
                className="w-full h-10 px-3 text-sm border border-[#C9DDD0] rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={submittingTicket || computedNetKg <= 0}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
            >
              {submittingTicket
                ? 'Rasmiylashtirilmoqda...'
                : 'Yuk tushirish kvitansiyasini tasdiqlash'}
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F1F17] mb-3">
              Tarozi kvitansiyalari reyestri ({state.weighbridgeTickets.length})
            </h2>
            <div className="overflow-x-auto border border-[#E7F0EA] rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7FAF8] text-[#526B5D] border-b border-[#E7F0EA]">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Kvitansiya</th>
                    <th className="py-2.5 px-3 font-medium">Poligon / Texnika</th>
                    <th className="py-2.5 px-3 font-medium text-right">Brutto / Tara</th>
                    <th className="py-2.5 px-3 font-medium text-right">Netto</th>
                    <th className="py-2.5 px-3 font-medium">Manba</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7F0EA]">
                  {state.weighbridgeTickets.map((t) => (
                    <tr key={t.id} className="hover:bg-[#FAFCFB]">
                      <td className="py-2.5 px-3">
                        <p className="font-mono font-bold text-[#14532D]">{t.receiptNumber}</p>
                        <p className="text-[11px] font-mono text-[#526B5D] tabular-nums">
                          {formatDateTime(t.timestamp)}
                        </p>
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-[#0F1F17]">{t.facilityName}</p>
                        <p className="text-[11px] text-[#526B5D]">
                          {t.vehiclePlate} {t.routeCode ? `· ${t.routeCode}` : ''} · {t.operatorName}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#42584C]">
                        {formatKg(t.grossWeightKg)} / {formatKg(t.tareWeightKg)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-[#14532D] tabular-nums">
                        {formatKg(t.netWeightKg)}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-[#526B5D]">
                        {DATA_SOURCE_LABELS[t.source]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Authorized Facilities + Add Form */}
          <div className="pt-2 border-t border-[#E7F0EA] space-y-3">
            <div className="flex items-center gap-2">
              <Building className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold text-[#0F1F17]">
                Vakolatli poligon va yuk tushirish punktlari
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {summary.byFacility.map((f) => {
                const full = state.disposalFacilities.find((df) => df.id === f.facilityId);
                return (
                  <div key={f.facilityId} className="p-3 bg-[#F7FAF8] border border-[#DCE7E0] rounded-lg text-xs">
                    <p className="font-semibold text-[#0F1F17]">{f.facilityName}</p>
                    <p className="text-[11px] text-[#526B5D]">
                      {full?.district} · Litsenziya: {full?.licenseCode} · {full?.weighbridgeModel}
                    </p>
                    <p className="text-[11px] font-mono text-[#14532D] mt-1 tabular-nums">
                      Haqiqiy: {formatKg(f.actualNetKg)} · DEMO: {formatKg(f.demoNetKg)} ({f.ticketsCount} ta)
                    </p>
                  </div>
                );
              })}
            </div>

            <form onSubmit={handleAddFacility} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
              <input
                type="text"
                required
                value={newFacName}
                onChange={(e) => setNewFacName(e.target.value)}
                placeholder="Yangi poligon nomi"
                className="h-9 px-3 text-xs bg-white border border-[#C9DDD0] rounded-lg"
              />
              <input
                type="text"
                value={newFacDistrict}
                onChange={(e) => setNewFacDistrict(e.target.value)}
                placeholder="Tuman / viloyat"
                className="h-9 px-3 text-xs bg-white border border-[#C9DDD0] rounded-lg"
              />
              <button
                type="submit"
                disabled={submittingFac}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-semibold text-[#14532D] bg-[#ECFDF3] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{submittingFac ? 'Qo‘shilmoqda...' : 'Poligon qo‘shish'}</span>
              </button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
