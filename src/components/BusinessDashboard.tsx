import { useMemo, useState, type FormEvent } from 'react';
import { Building2, FileCheck2, PackagePlus, PlusCircle } from 'lucide-react';
import type {
  AppState,
  BusinessLegalType,
  ContractFrequency,
  SpecialWasteType,
} from '../shared/types';
import { api, type StateEnvelope } from '../lib/api';
import {
  CONTRACT_FREQ_LABELS,
  CONTRACT_STATUS_LABELS,
  SPECIAL_STATUS_LABELS,
  formatDateTime,
  formatKg,
  formatUzs,
  statusTone,
} from '../lib/format';

interface BusinessDashboardProps {
  state: AppState;
  onSync: (env: StateEnvelope, message?: string) => void;
  onError: (msg: string) => void;
}

export function BusinessDashboard({ state, onSync, onError }: BusinessDashboardProps) {
  const [selectedBizId, setSelectedBizId] = useState<string>(state.businesses[0]?.id ?? '');
  const [activeTab, setActiveTab] = useState<'contracts' | 'register' | 'special'>('contracts');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Registration form
  const [legalType, setLegalType] = useState<BusinessLegalType>('MChJ');
  const [bizName, setBizName] = useState('');
  const [stir, setStir] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('+998 90 ');
  const [streetId, setStreetId] = useState<string>(state.streets[0]?.id ?? '');
  const [address, setAddress] = useState('');
  const [submittingBiz, setSubmittingBiz] = useState(false);

  // Contract application form
  const [frequency, setFrequency] = useState<ContractFrequency>('Haftada3Marta');
  const [pickupKg, setPickupKg] = useState<number>(180);
  const [submittingContract, setSubmittingContract] = useState(false);

  // Special waste form
  const [specialType, setSpecialType] = useState<SpecialWasteType>('Qurilish');
  const [specialKg, setSpecialKg] = useState<number>(1600);
  const [specialDesc, setSpecialDesc] = useState('');
  const [submittingSpecial, setSubmittingSpecial] = useState(false);

  const selectedBiz = useMemo(
    () => state.businesses.find((b) => b.id === selectedBizId) ?? state.businesses[0],
    [state.businesses, selectedBizId]
  );

  const bizContracts = useMemo(
    () => state.contracts.filter((c) => c.businessId === selectedBiz?.id),
    [state.contracts, selectedBiz?.id]
  );

  const bizSpecialOrders = useMemo(
    () =>
      state.specialOrders.filter(
        (o) => o.requesterType === 'Biznes' && o.requesterId === selectedBiz?.id
      ),
    [state.specialOrders, selectedBiz?.id]
  );

  const handleRegisterBusiness = async (e: FormEvent) => {
    e.preventDefault();
    const st = state.streets.find((s) => s.id === streetId);
    if (!st) return;
    setSubmittingBiz(true);
    try {
      const env = await api.registerBusiness({
        legalType,
        name: bizName,
        stir,
        contactName,
        phone,
        mahallaId: st.mahallaId,
        streetId: st.id,
        address: address || `${state.mahallas.find((m) => m.id === st.mahallaId)?.name}, ${st.name}`,
      });
      const created = env.business as { id: string; name: string } | undefined;
      if (created?.id) {
        setSelectedBizId(created.id);
      }
      setBizName('');
      setStir('');
      setContactName('');
      setAddress('');
      setActiveTab('contracts');
      onSync(env, `${created?.name ?? 'Yangi biznes'} muvaffaqiyatli ro‘yxatdan o‘tkazildi.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Ro‘yxatdan o‘tkazishda xatolik');
    } finally {
      setSubmittingBiz(false);
    }
  };

  const handleCreateContract = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedBiz) return;
    setSubmittingContract(true);
    try {
      const env = await api.createContract({
        businessId: selectedBiz.id,
        serviceFrequency: frequency,
        estimatedPickupKg: pickupKg,
      });
      onSync(env, 'Xizmat shartnomasi arizasi yuborildi. Faollashtirilgach muntazam yig‘im majburiyati yaratiladi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Shartnoma arizasida xatolik');
    } finally {
      setSubmittingContract(false);
    }
  };

  const handleActivateContractDemo = async (contractId: string) => {
    setBusyId(contractId);
    try {
      const env = await api.updateContractStatus(contractId, 'Faol');
      onSync(env, 'Shartnoma faollashtirildi va muntazam chiqindi yig‘ish majburiyati AI dispetcherga uzatildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Holatni yangilashda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitSpecial = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedBiz) return;
    setSubmittingSpecial(true);
    try {
      const env = await api.createSpecialOrder({
        requesterType: 'Biznes',
        requesterId: selectedBiz.id,
        requesterName: selectedBiz.name,
        address: selectedBiz.address,
        mahallaId: selectedBiz.mahallaId,
        wasteType: specialType,
        description: specialDesc,
        estimatedKg: specialKg,
      });
      setSpecialDesc('');
      onSync(env, 'Biznes maxsus chiqindi buyurtmasi yuborildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Buyurtma yuborishda xatolik');
    } finally {
      setSubmittingSpecial(false);
    }
  };

  const handleAcceptSpecial = async (orderId: string) => {
    setBusyId(orderId);
    try {
      const env = await api.acceptSpecialOrder(orderId);
      onSync(env, 'Narx taklifi qabul qilindi. Maxsus texnika tayinlanishi kutilmoqda.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Qabul qilishda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmSpecial = async (orderId: string) => {
    setBusyId(orderId);
    try {
      const env = await api.confirmSpecialOrder(orderId);
      onSync(env, 'Maxsus chiqindi yig‘imi korxona tomonidan tasdiqlandi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Tasdiqlashda xatolik');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Business Selector */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#DCE7E0]">
        <div>
          <p className="text-xs font-medium text-[#15803D] mb-1">
            Biznes kabineti · YATT va MChJ shartnomalari
          </p>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
            {selectedBiz ? selectedBiz.name : 'Biznes subyektlari'}
          </h1>
          {selectedBiz && (
            <p className="text-sm text-[#42584C] mt-1">
              Shakl: <strong>{selectedBiz.legalType}</strong> · STIR:{' '}
              <span className="font-mono">{selectedBiz.stir}</span> · {selectedBiz.address}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-3 max-w-full">
          <div className="w-full sm:w-auto min-w-0">
            <label htmlFor="biz-select" className="block text-xs font-medium text-[#42584C] mb-1">
              Korxonani tanlash ({state.businesses.length})
            </label>
            <select
              id="biz-select"
              value={selectedBiz?.id ?? ''}
              onChange={(e) => setSelectedBizId(e.target.value)}
              className="h-10 w-full sm:w-auto max-w-full px-3 text-sm bg-white border border-[#C9DDD0] rounded-lg"
            >
              {state.businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.legalType} · STIR {b.stir})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('register')}
            className="h-10 inline-flex items-center gap-1.5 px-4 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <PlusCircle className="w-4 h-4" aria-hidden="true" />
            <span>Yangi YATT / MChJ qo‘shish</span>
          </button>
        </div>
      </div>

      {/* Separate workflows for Individual Households vs YATT vs MChJ */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="p-3.5 rounded-xl bg-white border border-[#DCE7E0]">
          <p className="font-bold text-[#14532D]">1. Aholi (Jismoniy shaxslar)</p>
          <p className="text-[#42584C] mt-1">
            Alohida "Aholi" kabinetida xizmat ko‘rsatiladi: ilova 0 so‘m, VMQ 95/648 bo‘yicha 3–7 kunlik majburiy davriylik va aholi tasdig‘i.
          </p>
        </div>
        <div
          className={`p-3.5 rounded-xl border ${
            selectedBiz?.legalType === 'YATT'
              ? 'bg-[#ECFDF3] border-[#15803D]'
              : 'bg-white border-[#DCE7E0]'
          }`}
        >
          <p className="font-bold text-[#0F1F17]">2. YATT (Yakka tartibdagi tadbirkor)</p>
          <p className="text-[#42584C] mt-1">
            Soddalashtirilgan STIR ro‘yxati, kichik savdo/xizmat nuqtalari tarifi (`BZ-YATT`), haftasiga 2–3 marta yoki har kuni yig‘im.
          </p>
        </div>
        <div
          className={`p-3.5 rounded-xl border ${
            selectedBiz?.legalType === 'MChJ'
              ? 'bg-[#ECFDF3] border-[#15803D]'
              : 'bg-white border-[#DCE7E0]'
          }`}
        >
          <p className="font-bold text-[#0F1F17]">3. MChJ (Yuridik shaxs)</p>
          <p className="text-[#42584C] mt-1">
            Korporativ shartnoma (`BZ-MCHJ`), katta kunlik yuklama, maxsus texnika (C/CE toifali haydovchi) va shaffof dalolatnoma oqimi.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EEF5F0] rounded-lg border border-[#DCE7E0] w-fit max-w-full">
        <button
          type="button"
          onClick={() => setActiveTab('contracts')}
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'contracts'
              ? 'bg-white text-[#14532D] shadow-xs'
              : 'text-[#42584C] hover:text-[#0F1F17]'
          }`}
        >
          Shartnomalar va majburiyatlar ({bizContracts.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('register')}
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'register'
              ? 'bg-white text-[#14532D] shadow-xs'
              : 'text-[#42584C] hover:text-[#0F1F17]'
          }`}
        >
          YATT / MChJ ro‘yxatdan o‘tish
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
          Maxsus chiqindi ({bizSpecialOrders.length})
        </button>
      </div>

      {activeTab === 'contracts' && selectedBiz && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 bg-white border border-[#DCE7E0] rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-[#0F1F17] mb-1">
              Xizmat shartnomasiga ariza berish
            </h2>
            <p className="text-xs text-[#42584C] mb-5">
              Faol shartnomalar AI dispetcher uchun muntazam yig‘im majburiyatlarini avtomatik yaratadi.
            </p>
            <form onSubmit={handleCreateContract} className="space-y-4">
              <div>
                <label htmlFor="cnt-freq" className="block text-xs font-medium text-[#374B40] mb-1">
                  Olib ketish davriyligi
                </label>
                <select
                  id="cnt-freq"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as ContractFrequency)}
                  className="w-full h-10 px-3 text-sm bg-white border border-[#C9DDD0] rounded-lg"
                >
                  <option value="HarKuni">Har kuni</option>
                  <option value="Haftada3Marta">Haftada 3 marta</option>
                  <option value="Haftada2Marta">Haftada 2 marta</option>
                </select>
              </div>

              <div>
                <label htmlFor="cnt-kg" className="block text-xs font-medium text-[#374B40] mb-1">
                  Har bir yig‘imdagi taxminiy vazn (kg)
                </label>
                <input
                  id="cnt-kg"
                  type="number"
                  min={20}
                  max={2000}
                  required
                  value={pickupKg}
                  onChange={(e) => setPickupKg(Number(e.target.value))}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={submittingContract}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
              >
                <FileCheck2 className="w-4 h-4" aria-hidden="true" />
                <span>{submittingContract ? 'Yuborilmoqda...' : 'Shartnoma arizasini yuborish'}</span>
              </button>
            </form>
          </section>

          <section className="lg:col-span-7 bg-white border border-[#DCE7E0] rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-[#0F1F17] mb-4">
              Korxona shartnomalari va muntazam majburiyatlar
            </h2>
            {bizContracts.length === 0 ? (
              <p className="text-sm text-[#526B5D] py-6 text-center border border-dashed border-[#DCE7E0] rounded-lg">
                Hali shartnoma mavjud emas. Chapdagi forma orqali ariza topshiring.
              </p>
            ) : (
              <div className="divide-y divide-[#E7F0EA]">
                {bizContracts.map((cnt) => (
                  <div key={cnt.id} className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold text-[#0F1F17]">
                          {CONTRACT_FREQ_LABELS[cnt.serviceFrequency]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{formatKg(cnt.estimatedPickupKg)}</span>
                        <span aria-hidden="true">·</span>
                        <span className={statusTone(cnt.status)}>
                          {CONTRACT_STATUS_LABELS[cnt.status]}
                        </span>
                      </div>
                      <p className="text-xs text-[#42584C] tabular-nums">
                        Oylik tarif: <strong>{formatUzs(cnt.monthlyTariffUzs)}</strong> · Navbatdagi majburiy muddat:{' '}
                        <span className="font-mono">{formatDateTime(cnt.nextMandatoryDeadline)}</span>
                      </p>
                      {cnt.status === 'Faol' && (
                        <p className="text-xs text-emerald-800 font-medium">
                          {cnt.requiresPickup
                            ? 'Muntazam yig‘im majburiyati AI dispetcher navbatida faol.'
                            : 'Joriy davr yig‘imi bajarilgan — keyingi davr rejalashtirilgan.'}
                        </p>
                      )}
                    </div>

                    {cnt.status === 'Ariza' && (
                      <button
                        type="button"
                        onClick={() => void handleActivateContractDemo(cnt.id)}
                        disabled={busyId === cnt.id}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Shartnomani faollashtirish
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'register' && (
        <section className="max-w-2xl bg-white border border-[#DCE7E0] rounded-xl p-6">
          <div className="flex items-center gap-2 mb-1">
            <Building2 className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[#0F1F17]">
              Yangi YATT yoki MChJ ro‘yxatdan o‘tkazish
            </h2>
          </div>
          <p className="text-xs text-[#42584C] mb-5">
            O‘zbekiston soliq to‘lovchi identifikatsiya raqami (9 xonali STIR) bilan ro‘yxatdan o‘ting.
          </p>

          <form onSubmit={handleRegisterBusiness} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="reg-type" className="block text-xs font-medium text-[#374B40] mb-1">
                Tashkiliy-huquqiy shakl
              </label>
              <select
                id="reg-type"
                value={legalType}
                onChange={(e) => setLegalType(e.target.value as BusinessLegalType)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#C9DDD0] rounded-lg"
              >
                <option value="YATT">YATT (Yakka tartibdagi tadbirkor)</option>
                <option value="MChJ">MChJ (Mas’uliyati cheklangan jamiyat)</option>
              </select>
            </div>
            <div>
              <label htmlFor="reg-stir" className="block text-xs font-medium text-[#374B40] mb-1">
                STIR (9 raqam)
              </label>
              <input
                id="reg-stir"
                type="text"
                required
                pattern="\d{9}"
                maxLength={9}
                placeholder="305123456"
                value={stir}
                onChange={(e) => setStir(e.target.value.replace(/\D/g, '').slice(0, 9))}
                className="w-full h-10 px-3 text-sm font-mono border border-[#C9DDD0] rounded-lg"
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="reg-name" className="block text-xs font-medium text-[#374B40] mb-1">
                Korxona yoki YATT nomi
              </label>
              <input
                id="reg-name"
                type="text"
                required
                placeholder="Masalan: Toshkent Osh Markazi MChJ"
                value={bizName}
                onChange={(e) => setBizName(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#C9DDD0] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="reg-contact" className="block text-xs font-medium text-[#374B40] mb-1">
                Mas’ul shaxs F.I.Sh.
              </label>
              <input
                id="reg-contact"
                type="text"
                required
                placeholder="Alimov Sardor"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#C9DDD0] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="reg-phone" className="block text-xs font-medium text-[#374B40] mb-1">
                Telefon raqami
              </label>
              <input
                id="reg-phone"
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#C9DDD0] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="reg-street" className="block text-xs font-medium text-[#374B40] mb-1">
                Mahalla va ko‘cha
              </label>
              <select
                id="reg-street"
                value={streetId}
                onChange={(e) => setStreetId(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#C9DDD0] rounded-lg"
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
            <div>
              <label htmlFor="reg-addr" className="block text-xs font-medium text-[#374B40] mb-1">
                Aniq bino / do‘kon manzili
              </label>
              <input
                id="reg-addr"
                type="text"
                placeholder="12-bino, 1-qavat"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#C9DDD0] rounded-lg"
              />
            </div>
            <div className="md:col-span-2 pt-2">
              <button
                type="submit"
                disabled={submittingBiz}
                className="px-6 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
              >
                {submittingBiz ? 'Saqlanmoqda...' : 'Korxonani ro‘yxatdan o‘tkazish'}
              </button>
            </div>
          </form>
        </section>
      )}

      {activeTab === 'special' && selectedBiz && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 bg-white border border-[#DCE7E0] rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-[#0F1F17] mb-1">
              Biznes maxsus chiqindi buyurtmasi
            </h2>
            <p className="text-xs text-[#42584C] mb-5">
              Qurilish ta’mir qoldiqlari yoki yirik savdo uskunalari uchun maxsus texnika buyurtma qiling.
            </p>
            <form onSubmit={handleSubmitSpecial} className="space-y-4">
              <div>
                <label htmlFor="bz-sp-type" className="block text-xs font-medium text-[#374B40] mb-1">
                  Chiqindi turi
                </label>
                <select
                  id="bz-sp-type"
                  value={specialType}
                  onChange={(e) => setSpecialType(e.target.value as SpecialWasteType)}
                  className="w-full h-10 px-3 text-sm bg-white border border-[#C9DDD0] rounded-lg"
                >
                  <option value="Qurilish">Qurilish chiqindisi</option>
                  <option value="YirikGabarit">Yirik gabaritli chiqindi</option>
                </select>
              </div>
              <div>
                <label htmlFor="bz-sp-kg" className="block text-xs font-medium text-[#374B40] mb-1">
                  Taxminiy vazn (kg)
                </label>
                <input
                  id="bz-sp-kg"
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
                <label htmlFor="bz-sp-desc" className="block text-xs font-medium text-[#374B40] mb-1">
                  Tavsif
                </label>
                <textarea
                  id="bz-sp-desc"
                  rows={3}
                  required
                  value={specialDesc}
                  onChange={(e) => setSpecialDesc(e.target.value)}
                  placeholder="Masalan: Ombor ta’miridan chiqqan qadoq va qurilish chiqindilari..."
                  className="w-full p-3 text-sm border border-[#C9DDD0] rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={submittingSpecial}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
              >
                <PackagePlus className="w-4 h-4" aria-hidden="true" />
                <span>Buyurtma yuborish</span>
              </button>
            </form>
          </section>

          <section className="lg:col-span-7 bg-white border border-[#DCE7E0] rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-[#0F1F17] mb-4">
              Korxona maxsus buyurtmalari
            </h2>
            {bizSpecialOrders.length === 0 ? (
              <p className="text-sm text-[#526B5D] py-6 text-center border border-dashed border-[#DCE7E0] rounded-lg">
                Hali maxsus buyurtma yuborilmagan.
              </p>
            ) : (
              <div className="divide-y divide-[#E7F0EA]">
                {bizSpecialOrders.map((o) => (
                  <div key={o.id} className="py-4 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold text-[#0F1F17]">
                          {o.wasteType === 'Qurilish' ? 'Qurilish chiqindisi' : 'Yirik gabaritli'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{formatKg(o.actualKg ?? o.estimatedKg)}</span>
                        <span aria-hidden="true">·</span>
                        <span className={statusTone(o.status)}>{SPECIAL_STATUS_LABELS[o.status]}</span>
                      </div>
                      <p className="text-xs text-[#42584C]">{o.description}</p>
                      {o.quotedPriceUzs && (
                        <p className="text-xs font-semibold text-[#14532D] tabular-nums">
                          Narx taklifi: {formatUzs(o.quotedPriceUzs)}
                        </p>
                      )}
                    </div>

                    {o.status === 'NarxTaklifQilindi' && (
                      <button
                        type="button"
                        onClick={() => void handleAcceptSpecial(o.id)}
                        disabled={busyId === o.id}
                        className="px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        Narx taklifini qabul qilish
                      </button>
                    )}
                    {o.status === 'Yakunlandi' && (
                      <button
                        type="button"
                        onClick={() => void handleConfirmSpecial(o.id)}
                        disabled={busyId === o.id}
                        className="px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        {busyId === o.id ? 'Tasdiqlanmoqda...' : 'Maxsus yig‘imni tasdiqlash'}
                      </button>
                    )}
                    {o.status === 'Tasdiqlangan' && (
                      <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
                        Tasdiqlangan · {formatDateTime(o.confirmedByCustomerAt)}
                      </span>
                    )}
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
