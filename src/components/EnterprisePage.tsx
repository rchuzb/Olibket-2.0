import { useMemo, useState, type FormEvent } from 'react';
import { Building2, ShieldAlert, UserCheck, UserPlus, UserX } from 'lucide-react';
import type { AppState, EnterpriseStaffRole } from '../shared/types';
import { computeEnterpriseSummary } from '../shared/enterprise';
import { api, type StateEnvelope } from '../lib/api';
import {
  ENTERPRISE_ROLE_LABELS,
  formatDateTime,
  formatUzs,
  statusTone,
} from '../lib/format';

interface EnterprisePageProps {
  state: AppState;
  onSync: (env: StateEnvelope, message?: string) => void;
  onError: (msg: string) => void;
}

export function EnterprisePage({ state, onSync, onError }: EnterprisePageProps) {
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('ALL');

  // New organization form
  const [orgName, setOrgName] = useState('');
  const [orgDistrict, setOrgDistrict] = useState('Mirzo Ulug‘bek tumani');
  const [orgLicense, setOrgLicense] = useState('');
  const [orgPhone, setOrgPhone] = useState('+998 71 268 44 00');
  const [orgPlan, setOrgPlan] = useState<'Pilot' | 'Standart' | 'Korporativ'>('Standart');
  const [orgSaasFee, setOrgSaasFee] = useState<number>(6500000);
  const [orgCommPct, setOrgCommPct] = useState<number>(8);
  const [submittingOrg, setSubmittingOrg] = useState(false);

  // Staff invitation form
  const [inviteCompanyId, setInviteCompanyId] = useState<string>(
    state.sanitationCompanies[0]?.id ?? ''
  );
  const [inviteName, setInviteName] = useState('');
  const [inviteContact, setInviteContact] = useState('');
  const [inviteRole, setInviteRole] = useState<EnterpriseStaffRole>('Dispetcher');
  const [submittingInvite, setSubmittingInvite] = useState(false);
  const [busyStaffId, setBusyStaffId] = useState<string | null>(null);

  const filterId = selectedCompanyId === 'ALL' ? null : selectedCompanyId;
  const enterprise = useMemo(
    () => computeEnterpriseSummary(state, filterId),
    [state, filterId]
  );

  // Company-level data isolation for staff list
  const isolatedStaff = useMemo(
    () =>
      filterId
        ? state.enterpriseStaff.filter((s) => s.companyId === filterId)
        : state.enterpriseStaff,
    [state.enterpriseStaff, filterId]
  );

  const handleCreateOrg = async (e: FormEvent) => {
    e.preventDefault();
    setSubmittingOrg(true);
    try {
      const env = await api.createEnterpriseOrg({
        name: orgName,
        district: orgDistrict,
        licenseCode: orgLicense || `TSH-SAN-${Date.now().toString().slice(-3)}`,
        contactPhone: orgPhone,
        slaTargetPercent: 95,
        subscriptionPlan: orgPlan,
        monthlySaasFeeUzs: orgSaasFee,
        commercialFeePerSpecialOrderPercent: orgCommPct,
      });
      setOrgName('');
      setOrgLicense('');
      onSync(env, 'Yangi sanitar korxona tizimga ulandi va alohida ma’lumot izolyatsiyasi yaratildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Korxona qo‘shishda xatolik');
    } finally {
      setSubmittingOrg(false);
    }
  };

  const handleInviteStaff = async (e: FormEvent) => {
    e.preventDefault();
    setSubmittingInvite(true);
    try {
      const env = await api.inviteEnterpriseStaff({
        companyId: filterId ?? inviteCompanyId,
        fullName: inviteName,
        contact: inviteContact,
        role: inviteRole,
      });
      setInviteName('');
      setInviteContact('');
      onSync(env, 'Xodimga taklifnoma yaratildi.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Xodim taklif qilishda xatolik');
    } finally {
      setSubmittingInvite(false);
    }
  };

  const handleStaffUpdate = async (
    staffId: string,
    payload: { role?: EnterpriseStaffRole; status?: 'TaklifQilingan' | 'Faol' | 'BekorQilingan' },
    msg: string
  ) => {
    setBusyStaffId(staffId);
    try {
      const env = await api.updateEnterpriseStaff(staffId, payload);
      onSync(env, msg);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Xodim huquqini yangilashda xatolik');
    } finally {
      setBusyStaffId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Company Isolation Selector */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#DCE7E0]">
        <div>
          <p className="text-xs font-medium text-[#15803D] mb-1">
            Korporativ SaaS boshqaruvi · Tashkilotlar, rollar va moliyaviy ajratish
          </p>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
            Korxona boshqaruvi (SaaS)
          </h1>
          <p className="text-sm text-[#42584C] mt-1">
            Har bir korxona o‘z xodimlari, texnikalari va xarajatlari bo‘yicha izolyatsiya qilingan
            ko‘rinishda boshqariladi.
          </p>
        </div>

        <div className="w-full sm:w-auto">
          <label htmlFor="ent-company-filter" className="block text-xs font-medium text-[#42584C] mb-1">
            Korxona izolyatsiyasi filtri
          </label>
          <select
            id="ent-company-filter"
            value={selectedCompanyId}
            onChange={(e) => setSelectedCompanyId(e.target.value)}
            className="h-10 w-full sm:w-72 px-3 text-sm bg-white border border-[#C9DDD0] rounded-lg"
          >
            <option value="ALL">Barcha sanitar korxonalar ({state.sanitationCompanies.length})</option>
            {state.sanitationCompanies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.district})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Strict Financial Separation Banner */}
      <div className="p-4 bg-[#ECFDF3] border border-[#BBF7D0] rounded-xl text-xs text-[#14532D] flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#15803D]" aria-hidden="true" />
        <p>{enterprise.separationDisclosureUz}</p>
      </div>

      {/* Strictly Separated Revenue & Cost KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <p className="text-xs font-medium text-[#15803D]">OlibKet platforma (SaaS + tijorat) daromadi</p>
          <p className="font-display text-2xl font-bold text-[#14532D] mt-1 tabular-nums">
            {formatUzs(enterprise.totals.olibketTotalPlatformRevenueUzs)}
          </p>
          <p className="text-[11px] text-[#526B5D] mt-1">
            Faqat SaaS obuna va maxsus buyurtma komissiyasi (rasmiy tarifdan alohida).
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <p className="text-xs font-medium text-[#526B5D]">Rasmiy davlat sanitar tarif tushumi (oylik)</p>
          <p className="font-display text-2xl font-bold text-[#0F1F17] mt-1 tabular-nums">
            {formatUzs(enterprise.totals.officialTotalSanitationTariffRevenueUzs)}
          </p>
          <p className="text-[11px] text-[#526B5D] mt-1">
            Aholi va faol YATT/MChJ shartnomalari bo‘yicha sanitar korxona tushumi.
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <p className="text-xs font-medium text-[#526B5D]">Korxona operatsion xarajatlari</p>
          <p className="font-display text-2xl font-bold text-[#0F1F17] mt-1 tabular-nums">
            {formatUzs(enterprise.totals.totalCompanyOperatingCostUzs)}
          </p>
          <p className="text-[11px] text-[#526B5D] mt-1">
            Texnik xizmat / ta’mir va taxminiy yoqilg‘i xarajatlari yig‘indisi.
          </p>
        </div>
      </div>

      {/* Per-Company Financial & Isolation Table */}
      <section className="bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Building2 className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
          <h2 className="font-display text-lg font-bold text-[#0F1F17]">
            Korxonalar kesimida SaaS, rasmiy tariflar va xarajatlar
          </h2>
        </div>

        <div className="overflow-x-auto border border-[#E7F0EA] rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7FAF8] text-[#526B5D] border-b border-[#E7F0EA]">
              <tr>
                <th className="py-2.5 px-3 font-medium">Korxona / Tarif rejasi</th>
                <th className="py-2.5 px-3 font-medium text-right">Resurslar</th>
                <th className="py-2.5 px-3 font-medium text-right">OlibKet SaaS + komissiya</th>
                <th className="py-2.5 px-3 font-medium text-right">Rasmiy sanitar tarif</th>
                <th className="py-2.5 px-3 font-medium text-right">Operatsion xarajat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7F0EA]">
              {enterprise.companies.map((c) => (
                <tr key={c.companyId} className="hover:bg-[#FAFCFB]">
                  <td className="py-3 px-3">
                    <p className="font-semibold text-[#0F1F17]">{c.companyName}</p>
                    <p className="text-[11px] text-[#526B5D]">
                      {c.district} · Reja: <strong>{c.subscriptionPlan}</strong> · Xodimlar:{' '}
                      {c.activeStaffCount} faol / {c.revokedStaffCount} bekor qilingan
                    </p>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#42584C]">
                    {c.vehiclesCount} texnika · {c.mahallasCount} mahalla · {c.householdsCount} uy
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-[#14532D] tabular-nums">
                    {formatUzs(c.olibketTotalPlatformRevenueUzs)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0F1F17]">
                    {formatUzs(c.officialTotalSanitationTariffRevenueUzs)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#42584C]">
                    {formatUzs(c.totalCompanyOperatingCostUzs)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Staff Management + Onboarding Forms */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Staff Directory & Access Revocation */}
        <section className="lg:col-span-7 bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-[#0F1F17]">
            Xodimlar va kirish huquqlari ({isolatedStaff.length})
          </h2>

          <div className="divide-y divide-[#E7F0EA]">
            {isolatedStaff.map((member) => {
              const cmp = state.sanitationCompanies.find((c) => c.id === member.companyId);
              return (
                <div
                  key={member.id}
                  className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#0F1F17] text-sm">{member.fullName}</span>
                      <span className={statusTone(member.status)}>{member.status}</span>
                    </div>
                    <p className="text-[#42584C]">
                      {cmp?.name} · {member.contact} · Taklif kodi:{' '}
                      <span className="font-mono">{member.inviteCode}</span>
                    </p>
                    {member.revokedAt && (
                      <p className="text-[11px] text-red-700 font-mono">
                        Kirish bekor qilingan: {formatDateTime(member.revokedAt)}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label={`${member.fullName} roli`}
                      value={member.role}
                      disabled={busyStaffId === member.id}
                      onChange={(e) =>
                        void handleStaffUpdate(
                          member.id,
                          { role: e.target.value as EnterpriseStaffRole },
                          `${member.fullName} roli yangilandi.`
                        )
                      }
                      className="h-8 px-2 text-xs bg-white border border-[#C9DDD0] rounded-md"
                    >
                      {(Object.keys(ENTERPRISE_ROLE_LABELS) as EnterpriseStaffRole[]).map((r) => (
                        <option key={r} value={r}>
                          {ENTERPRISE_ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>

                    {member.status !== 'Faol' && (
                      <button
                        type="button"
                        disabled={busyStaffId === member.id}
                        onClick={() =>
                          void handleStaffUpdate(
                            member.id,
                            { status: 'Faol' },
                            `${member.fullName} kirishi faollashtirildi.`
                          )
                        }
                        className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Faollashtirish</span>
                      </button>
                    )}

                    {member.status !== 'BekorQilingan' && (
                      <button
                        type="button"
                        disabled={busyStaffId === member.id}
                        onClick={() =>
                          void handleStaffUpdate(
                            member.id,
                            { status: 'BekorQilingan' },
                            `${member.fullName} kirish huquqi bekor qilindi.`
                          )
                        }
                        className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md cursor-pointer"
                      >
                        <UserX className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Bekor qilish</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Invite Staff & Onboard Organization */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
              <h3 className="font-display text-base font-bold text-[#0F1F17]">
                Xodimni taklif qilish
              </h3>
            </div>
            <form onSubmit={handleInviteStaff} className="space-y-3">
              {!filterId && (
                <select
                  aria-label="Korxona"
                  value={inviteCompanyId}
                  onChange={(e) => setInviteCompanyId(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-white border border-[#C9DDD0] rounded-lg"
                >
                  {state.sanitationCompanies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
              <input
                type="text"
                required
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Xodim F.I.Sh."
                className="w-full h-9 px-3 text-xs border border-[#C9DDD0] rounded-lg"
              />
              <input
                type="text"
                required
                value={inviteContact}
                onChange={(e) => setInviteContact(e.target.value)}
                placeholder="Telefon yoki korporativ pochta"
                className="w-full h-9 px-3 text-xs border border-[#C9DDD0] rounded-lg"
              />
              <select
                aria-label="Xodim roli"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as EnterpriseStaffRole)}
                className="w-full h-9 px-3 text-xs bg-white border border-[#C9DDD0] rounded-lg"
              >
                {(Object.keys(ENTERPRISE_ROLE_LABELS) as EnterpriseStaffRole[]).map((r) => (
                  <option key={r} value={r}>
                    {ENTERPRISE_ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={submittingInvite}
                className="w-full py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
              >
                {submittingInvite ? 'Yuborilmoqda...' : 'Taklifnoma yaratish'}
              </button>
            </form>
          </section>

          <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-[#0F1F17]">
              Yangi sanitar korxonani ulash
            </h3>
            <form onSubmit={handleCreateOrg} className="space-y-2.5">
              <input
                type="text"
                required
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="Korxona nomi (masalan: Mirzo Ulug‘bek Eko Trans MChJ)"
                className="w-full h-9 px-3 text-xs border border-[#C9DDD0] rounded-lg"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={orgDistrict}
                  onChange={(e) => setOrgDistrict(e.target.value)}
                  placeholder="Tuman"
                  className="h-9 px-3 text-xs border border-[#C9DDD0] rounded-lg"
                />
                <input
                  type="text"
                  value={orgPhone}
                  onChange={(e) => setOrgPhone(e.target.value)}
                  placeholder="Telefon"
                  className="h-9 px-3 text-xs border border-[#C9DDD0] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select
                  aria-label="SaaS rejasi"
                  value={orgPlan}
                  onChange={(e) => {
                    const p = e.target.value as 'Pilot' | 'Standart' | 'Korporativ';
                    setOrgPlan(p);
                    setOrgSaasFee(p === 'Korporativ' ? 12500000 : p === 'Standart' ? 6500000 : 2900000);
                  }}
                  className="h-9 px-2 text-xs bg-white border border-[#C9DDD0] rounded-lg"
                >
                  <option value="Pilot">Pilot</option>
                  <option value="Standart">Standart</option>
                  <option value="Korporativ">Korporativ</option>
                </select>
                <input
                  type="number"
                  min={500000}
                  value={orgSaasFee}
                  onChange={(e) => setOrgSaasFee(Number(e.target.value))}
                  aria-label="Oylik SaaS to‘lovi"
                  className="h-9 px-2 text-xs font-mono border border-[#C9DDD0] rounded-lg"
                />
                <input
                  type="number"
                  min={0}
                  max={25}
                  value={orgCommPct}
                  onChange={(e) => setOrgCommPct(Number(e.target.value))}
                  aria-label="Tijorat komissiya foizi"
                  className="h-9 px-2 text-xs font-mono border border-[#C9DDD0] rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={submittingOrg}
                className="w-full py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
              >
                {submittingOrg ? 'Saqlanmoqda...' : 'Korxonani ro‘yxatga olish'}
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
