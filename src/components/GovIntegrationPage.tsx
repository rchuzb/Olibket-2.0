import { useEffect, useState, type FormEvent } from 'react';
import { Download, FileJson, Globe2, ShieldAlert, Upload } from 'lucide-react';
import type { AppState } from '../shared/types';
import { api, type StateEnvelope } from '../lib/api';
import { formatDateTime } from '../lib/format';

interface GovIntegrationPageProps {
  state: AppState;
  onSync: (env: StateEnvelope, message?: string) => void;
  onError: (msg: string) => void;
}

const SAMPLE_IMPORT_JSON = JSON.stringify(
  {
    disposalFacilities: [
      {
        name: 'Toshkent viloyati Zangiota saralash punkti',
        district: 'Zangiota tumani',
        licenseCode: 'POL-ZNG-2026',
        weighbridgeModel: 'CAS RW-60T',
        dailyCapacityTons: 180,
      },
    ],
  },
  null,
  2
);

export function GovIntegrationPage({ state, onSync, onError }: GovIntegrationPageProps) {
  const [status, setStatus] = useState<{
    tozaMakonConfigured: boolean;
    endpointConfigured: boolean;
    tokenConfigured: boolean;
    connectionState: 'SOZLANMAGAN' | 'ULANISHGA_TAYYOR';
    disclosureUz: string;
    documentedAdapters: Array<{
      id: string;
      name: string;
      protocol: string;
      direction: 'Eksport' | 'Import' | 'IkkiTomonlama';
      authMechanism: string;
      payloadSchema: string;
      status: string;
    }>;
  } | null>(null);

  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    void api.getGovIntegrationStatus().then(setStatus).catch(() => {});
  }, []);

  const handleImport = async (e: FormEvent) => {
    e.preventDefault();
    setImporting(true);
    try {
      const parsed = JSON.parse(importText) as Record<string, unknown>;
      const res = await api.importGovJson(parsed);
      setImportText('');
      onSync(res, `Tekshirilgan JSON import muvaffaqiyatli bajarildi (${res.importedCount} yozuv).`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'JSON formati noto‘g‘ri yoki import xatosi.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#DCE7E0]">
        <p className="text-xs font-medium text-[#15803D] mb-1">
          Davlat tizimlari integratsiyasi · Toza Makon API adapterlari va xavfsiz eksport/import
        </p>
        <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
          Davlat tizimlari integratsiyasi
        </h1>
        <p className="text-sm text-[#42584C] mt-1">
          Hujjatlashtirilgan API adapter interfeyslari hamda rasmiy integratsiya yoqilmaguncha
          qo‘llaniladigan xavfsiz JSON/CSV almashinuv mexanizmlari.
        </p>
      </div>

      {/* Honest Disclosure Banner */}
      <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950 flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold">
            Toza Makon integratsiya holati:{' '}
            {status?.connectionState === 'ULANISHGA_TAYYOR' ? 'Ulanishga tayyor' : 'Sozlanmagan'}
          </p>
          <p>
            {status?.disclosureUz ??
              'Tashqi davlat tizimlariga jonli ulanish sozlanmagan. OlibKet soxta integratsiya ko‘rsatmaydi va maxfiy fuqarolar ma’lumotlariga ulanmaydi.'}
          </p>
        </div>
      </div>

      {/* Documented API Adapters */}
      <section className="bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Globe2 className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
          <h2 className="font-display text-lg font-bold text-[#0F1F17]">
            Hujjatlashtirilgan rasmiy API adapterlar spetsifikatsiyasi
          </h2>
        </div>

        <div className="overflow-x-auto border border-[#E7F0EA] rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7FAF8] text-[#526B5D] border-b border-[#E7F0EA]">
              <tr>
                <th className="py-2.5 px-3 font-medium">Adapter va sxema</th>
                <th className="py-2.5 px-3 font-medium">Yo‘nalish</th>
                <th className="py-2.5 px-3 font-medium">Protokol / Autentifikatsiya</th>
                <th className="py-2.5 px-3 font-medium">Holat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7F0EA]">
              {(status?.documentedAdapters ?? []).map((ad) => (
                <tr key={ad.id}>
                  <td className="py-3 px-3">
                    <p className="font-semibold text-[#0F1F17]">{ad.name}</p>
                    <p className="text-[11px] font-mono text-[#526B5D] mt-0.5">{ad.payloadSchema}</p>
                  </td>
                  <td className="py-3 px-3 text-[#42584C] whitespace-nowrap">{ad.direction}</td>
                  <td className="py-3 px-3 text-[11px] text-[#374B40]">
                    <p className="font-mono text-[#14532D]">{ad.protocol}</p>
                    <p className="text-[#526B5D]">{ad.authMechanism}</p>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className="text-amber-700 font-semibold">{ad.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Safe Export & Validated Import */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Download className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[#0F1F17]">
              Xavfsiz hisobot eksporti (JSON / CSV)
            </h2>
          </div>
          <p className="text-xs text-[#42584C]">
            Eksport fayllari shaxsiy telefon raqamlarisiz va CSV formula xavfsizligi bilan
            shakllantiriladi.
          </p>

          <div className="space-y-3">
            {[
              {
                scope: 'compliance' as const,
                title: 'VMQ 95 / 648 Qonuniy muvofiqlik reyestri',
                desc: 'Har bir xonadon va yig‘ish punkti bo‘yicha muddat va holat',
              },
              {
                scope: 'routes' as const,
                title: 'Yig‘im reyslari va yuk tushirish hisoboti',
                desc: 'Rejalashtirilgan va haqiqiy kg, masofa va poligon tushiruvlari',
              },
              {
                scope: 'weighbridge' as const,
                title: 'Poligon tarozi kvitansiyalari reyestri',
                desc: 'Brutto, tara, netto vaznlar va kvitansiya raqamlari',
              },
            ].map((item) => (
              <div
                key={item.scope}
                className="p-3.5 bg-[#F7FAF8] border border-[#DCE7E0] rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-xs">
                  <p className="font-semibold text-[#0F1F17]">{item.title}</p>
                  <p className="text-[#526B5D]">{item.desc}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={api.exportGovDataUrl(item.scope, 'json')}
                    className="px-3 py-1.5 text-xs font-semibold text-[#14532D] bg-[#ECFDF3] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-md whitespace-nowrap"
                  >
                    JSON
                  </a>
                  <a
                    href={api.exportGovDataUrl(item.scope, 'csv')}
                    className="px-3 py-1.5 text-xs font-semibold text-[#374B40] bg-white hover:bg-[#EEF5F0] border border-[#DCE7E0] rounded-md whitespace-nowrap"
                  >
                    CSV
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-6 bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileJson className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-[#0F1F17]">
                Tekshirilgan JSON import
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setImportText(SAMPLE_IMPORT_JSON)}
              className="text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
            >
              Namuna sxemani yuklash
            </button>
          </div>

          <form onSubmit={handleImport} className="space-y-3">
            <textarea
              rows={7}
              required
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder='{"disposalFacilities": [...], "tariffs": [...]}'
              className="w-full p-3 text-xs font-mono border border-[#C9DDD0] rounded-lg"
            />
            <button
              type="submit"
              disabled={importing}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{importing ? 'Tekshirilmoqda...' : 'Importni tasdiqlash'}</span>
            </button>
          </form>

          {state.govSyncAudit.length > 0 && (
            <div className="pt-3 border-t border-[#E7F0EA] space-y-2">
              <h3 className="text-xs font-bold text-[#0F1F17]">
                Eksport / Import audit jurnali ({state.govSyncAudit.length})
              </h3>
              <div className="divide-y divide-[#E7F0EA]">
                {state.govSyncAudit.slice(0, 5).map((entry) => (
                  <div key={entry.id} className="py-2 text-xs flex items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-[#14532D]">{entry.direction}</span> ·{' '}
                      <span className="text-[#374B40]">{entry.summary}</span>
                    </div>
                    <span className="font-mono text-[11px] text-[#526B5D] shrink-0">
                      {formatDateTime(entry.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
