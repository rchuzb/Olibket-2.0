import crypto from 'node:crypto';

export interface TelegramAuthUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export interface TelegramValidationResult {
  valid: boolean;
  configured: boolean;
  errorUz?: string;
  user?: TelegramAuthUser;
  authDateIso?: string;
}

export function getTelegramIntegrationStatus(): {
  configured: boolean;
  botTokenPresent: boolean;
  statusMessageUz: string;
} {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const configured = Boolean(token && token.length >= 20 && token.includes(':'));
  return {
    configured,
    botTokenPresent: configured,
    statusMessageUz: configured
      ? 'Telegram Bot tokeni serverda sozlangan — Telegram WebApp HMAC-SHA256 autentifikatsiyasi faol.'
      : 'Telegram Bot integratsiyasi sozlanmagan (TELEGRAM_BOT_TOKEN muhit o‘zgaruvchisi kiritilmagan). Oddiy brauzer demo rejimi to‘liq ishlaydi.',
  };
}

/**
 * Cryptographically verifies Telegram Mini App `window.Telegram.WebApp.initData`
 * using official HMAC-SHA256 ("WebAppData") algorithm with constant-time comparison
 * and auth_date freshness enforcement.
 */
export function validateTelegramInitData(
  initDataRaw: string,
  botToken?: string,
  maxAgeSeconds = 86400,
  nowSec = Math.floor(Date.now() / 1000)
): TelegramValidationResult {
  const token = (botToken ?? process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  if (!token) {
    return {
      valid: false,
      configured: false,
      errorUz:
        'Telegram Bot tokeni serverda sozlanmagan (TELEGRAM_BOT_TOKEN). Autentifikatsiya tasdiqlanmadi.',
    };
  }

  if (typeof initDataRaw !== 'string' || !initDataRaw.trim()) {
    return {
      valid: false,
      configured: true,
      errorUz: 'Telegram initData bo‘sh yuborildi.',
    };
  }

  const params = new URLSearchParams(initDataRaw);
  const providedHash = params.get('hash');
  if (!providedHash || !/^[0-9a-f]{64}$/i.test(providedHash)) {
    return {
      valid: false,
      configured: true,
      errorUz: 'Telegram initData imzosi (hash) noto‘g‘ri yoki mavjud emas.',
    };
  }

  const authDateRaw = Number(params.get('auth_date'));
  if (!Number.isFinite(authDateRaw) || authDateRaw <= 0) {
    return {
      valid: false,
      configured: true,
      errorUz: 'Telegram auth_date maydoni yaroqsiz.',
    };
  }
  if (Math.abs(nowSec - authDateRaw) > maxAgeSeconds) {
    return {
      valid: false,
      configured: true,
      errorUz: 'Telegram sessiyasi eskirgan (auth_date muddati o‘tgan). Mini ilovani qayta oching.',
    };
  }

  const pairs: string[] = [];
  for (const [key, value] of params.entries()) {
    if (key === 'hash') continue;
    pairs.push(`${key}=${value}`);
  }
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  const expectedHex = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const a = Buffer.from(providedHash.toLowerCase(), 'hex');
  const b = Buffer.from(expectedHex.toLowerCase(), 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return {
      valid: false,
      configured: true,
      errorUz: 'Telegram WebApp kriptografik imzosi (HMAC-SHA256) mos kelmadi.',
    };
  }

  let user: TelegramAuthUser | undefined;
  const userStr = params.get('user');
  if (userStr) {
    try {
      const parsed = JSON.parse(userStr) as TelegramAuthUser;
      if (parsed && typeof parsed.id === 'number') {
        user = parsed;
      }
    } catch {
      return {
        valid: false,
        configured: true,
        errorUz: 'Telegram foydalanuvchi ma’lumotlari (user JSON) noto‘g‘ri.',
      };
    }
  }

  return {
    valid: true,
    configured: true,
    user,
    authDateIso: new Date(authDateRaw * 1000).toISOString(),
  };
}
