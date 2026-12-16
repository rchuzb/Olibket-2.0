import type {
  AppViewId,
  ComplaintStatus,
  ContractFrequency,
  ContractStatus,
  DataSourceTag,
  DisputeStatus,
  DriverAvailability,
  EnterpriseStaffRole,
  GeminiOperatingMode,
  MaintenanceRecordType,
  RequestStatus,
  RoleId,
  RouteStatus,
  SpecialOrderStatus,
  StopStatus,
  VehicleStatus,
  WasteImageCategory,
} from '../shared/types';

export function formatNumber(n: number): string {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function formatKg(kg: number): string {
  return `${formatNumber(kg)} kg`;
}

export function formatUzs(uzs: number): string {
  return `${formatNumber(uzs)} so‘m`;
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}.${mm}.${d.getFullYear()} ${hh}:${min}`;
}

export function formatTimeShort(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${min}`;
}

export const ROLE_LABELS: Record<RoleId, string> = {
  aholi: 'Aholi',
  haydovchi: 'Haydovchi',
  dispetcher: 'AI dispetcher',
  biznes: 'Biznes',
  admin: 'Administrator',
};

export const VIEW_LABELS: Record<AppViewId, string> = {
  ...ROLE_LABELS,
  simulator: 'AI samaradorlik simulyatori',
  forecast: 'Chiqindi to‘planish prognozi',
  heatmap: 'Mahalla issiqlik xaritasi',
  environment: 'Ekologik ta’sir paneli',
  regional: 'Hududiy monitoring',
  'control-tower': 'OlibKet boshqaruv minorasi',
  maintenance: 'Avtopark texnik xizmati',
  weighbridge: 'Poligon va tarozi nazorati',
  enterprise: 'Korxona boshqaruvi (SaaS)',
  telegram: 'Telegram Mini App',
  'gov-integration': 'Davlat tizimlari integratsiyasi',
  'roi-calculator': 'Korxona uchun iqtisodiy samaradorlik',
  'business-model': 'Biznes modeli',
  'pilot-evidence': 'Pilot va gipoteza natijalari',
  'hackathon-demo': 'Xakaton demo',
};

export const MAINTENANCE_TYPE_LABELS: Record<MaintenanceRecordType, string> = {
  RejaliTO: 'Rejali texnik xizmat (TO)',
  Tamirlash: 'Ta’mirlash',
  TexnikKorik: 'Texnik ko‘rik',
  ShinaGidravlika: 'Shina va gidravlika',
};

export const ENTERPRISE_ROLE_LABELS: Record<EnterpriseStaffRole, string> = {
  TashkilotAdmini: 'Tashkilot admini',
  Dispetcher: 'Dispetcher',
  Haydovchi: 'Haydovchi',
  Tahlilchi: 'Tahlilchi',
  Kuzatuvchi: 'Kuzatuvchi',
};

export const WASTE_IMAGE_CATEGORY_LABELS: Record<WasteImageCategory, string> = {
  Maishiy: 'Maishiy chiqindi',
  Qurilish: 'Qurilish chiqindisi',
  YirikGabarit: 'Yirik gabaritli chiqindi',
  QaytaIshlanadigan: 'Qayta ishlanadigan',
  NomalumTekshiruv: 'Noma’lum / tekshiruv talab etiladi',
};

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  Kutilmoqda: 'Kutilmoqda',
  Rejalashtirilgan: 'Rejalashtirilgan',
  YigibOlingan: 'Olib ketildi (tasdiq kutilmoqda)',
  Tasdiqlangan: 'Aholi tasdiqlagan',
  BekorQilingan: 'Bekor qilingan',
};

export const ROUTE_STATUS_LABELS: Record<RouteStatus, string> = {
  Taklif: 'AI taklifi',
  Tasdiqlangan: 'Tasdiqlangan',
  Jarayonda: 'Ijroda',
  Yakunlangan: 'Yakunlangan',
  Buzilgan: 'Texnika buzilgan',
  RadEtilgan: 'Rad etilgan',
};

export const STOP_STATUS_LABELS: Record<StopStatus, string> = {
  Kutilmoqda: 'Kutilmoqda',
  Olindi: 'Chiqindi olindi',
  ChiqindiYoq: 'Chiqindi yo‘q',
  Bajarilmadi: 'Saqlangan (keyingi reysga)',
};

export const VEHICLE_STATUS_LABELS: Record<VehicleStatus, string> = {
  Faol: 'Faol',
  Zaxira: 'Zaxira',
  Buzilgan: 'Buzilgan',
  Tamirda: 'Ta’mirda',
};

export const DRIVER_AVAIL_LABELS: Record<DriverAvailability, string> = {
  Bosh: 'Bo‘sh',
  Reysdagi: 'Reysdagi',
  DamOlishda: 'Dam olishda',
};

export const CONTRACT_FREQ_LABELS: Record<ContractFrequency, string> = {
  HarKuni: 'Har kuni',
  Haftada3Marta: 'Haftada 3 marta',
  Haftada2Marta: 'Haftada 2 marta',
};

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  Ariza: 'Ariza ko‘rib chiqilmoqda',
  Faol: 'Faol shartnoma',
  Toxtatilgan: 'To‘xtatilgan',
  RadEtilgan: 'Rad etilgan',
};

export const SPECIAL_STATUS_LABELS: Record<SpecialOrderStatus, string> = {
  Yangi: 'Yangi so‘rov',
  NarxTaklifQilindi: 'Narx taklifi yuborilgan',
  QabulQilindi: 'Mijoz qabul qilgan',
  Tayinlandi: 'Maxsus texnika tayinlangan',
  Yakunlandi: 'Olib ketildi (mijoz tasdig‘i kutilmoqda)',
  Tasdiqlangan: 'Mijoz tasdiqlagan',
  RadEtilgan: 'Rad etilgan',
};

export const COMPLAINT_STATUS_LABELS: Record<ComplaintStatus, string> = {
  Ochiq: 'Ochiq',
  KoribChiqilmoqda: 'Ko‘rib chiqilmoqda',
  HalQilindi: 'Hal qilindi',
};

export const DISPUTE_STATUS_LABELS: Record<DisputeStatus, string> = {
  Ochiq: 'Ochiq e’tiroz',
  DalilSoraldi: 'Haydovchidan dalil so‘raldi',
  TuzatuvchiReys: 'Qayta xizmat tayinlandi',
  HalQilindi: 'Hal qilindi',
};

export const GEMINI_MODE_LABELS: Record<GeminiOperatingMode, string> = {
  GEMINI_FAOL: 'Gemini AI faol',
  KVOTA_CHEKLANGAN: 'Gemini kvota cheklovi (429) — zaxira faol',
  DETERMINISTIK_ZAXIRA: 'Deterministik zaxira rejimi',
};

export const DATA_SOURCE_LABELS: Record<DataSourceTag, string> = {
  HAQIQIY: 'HAQIQIY — tasdiqlangan o‘lchov',
  TAXMINIY: 'TAXMINIY — hisoblangan baho',
  PROGNOZ: 'PROGNOZ — modellashtirilgan bashorat',
  DEMO: 'DEMO — sintetik sinov ma’lumoti',
  HAYDOVCHI_KIRITGAN: 'HAYDOVCHI KIRITGAN — tasdiq kutilmoqda',
  TASDIQLANGAN: 'TASDIQLANGAN — aholi / mijoz tasdiqlagan',
};

export function statusTone(status: string): string {
  switch (status) {
    case 'Tasdiqlangan':
    case 'Yakunlangan':
    case 'Faol':
    case 'Olindi':
    case 'HalQilindi':
    case 'Yakunlandi':
    case 'Bosh':
    case 'Qonuniy':
    case 'Normal':
      return 'text-emerald-700 font-medium';
    case 'Jarayonda':
    case 'Rejalashtirilgan':
    case 'YigibOlingan':
    case 'NarxTaklifQilindi':
    case 'QabulQilindi':
    case 'Tayinlandi':
    case 'Taklif':
    case 'Zaxira':
    case 'KoribChiqilmoqda':
    case 'Reysdagi':
    case 'Yaqinlashmoqda':
    case 'TaklifQilingan':
      return 'text-amber-700 font-medium';
    case 'DalilSoraldi':
    case 'TuzatuvchiReys':
    case 'KVOTA_CHEKLANGAN':
      return 'text-amber-700 font-medium';
    case 'GEMINI_FAOL':
      return 'text-emerald-700 font-medium';
    case 'Buzilgan':
    case 'Tamirda':
    case 'RadEtilgan':
    case 'BekorQilingan':
    case 'Bajarilmadi':
    case 'Ochiq':
    case 'Toxtatilgan':
    case 'MuddatiOtgan':
      return 'text-red-700 font-medium';
    default:
      return 'text-slate-600 font-medium';
  }
}
