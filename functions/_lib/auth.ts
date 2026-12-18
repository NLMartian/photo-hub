import type { PagesContext, PagesEnv } from './types';

const COOKIE_NAME = 'photo_hub_admin';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const encoder = new TextEncoder();

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str: string): Uint8Array | null {
  try {
    const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

async function hmacSign(secret: string, data: string): Promise<Uint8Array> {
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(data));
  return new Uint8Array(sig);
}

function getSigningSecret(env: PagesEnv): string | null {
  const secret = (env.ADMIN_SESSION_SECRET || '').trim();
  if (secret) return secret;
  const pwd = (env.ADMIN_PASSWORD || '').trim();
  if (!pwd) return null;
  return `photo-hub-session-v1::${pwd}`;
}

export async function verifyPassword(env: PagesEnv, candidate: string): Promise<boolean> {
  const expected = (env.ADMIN_PASSWORD || '').trim();
  if (!expected || typeof candidate !== 'string') return false;

  // Constant-time comparison via HMAC-SHA256 with a static domain key
  const domain = 'photo-hub-password-check-v1';
  const [a, b] = await Promise.all([hmacSign(domain, expected), hmacSign(domain, candidate)]);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function createSessionCookie(request: Request, env: PagesEnv): Promise<string> {
  const secret = getSigningSecret(env);
  if (!secret) {
    throw new Error('ADMIN_PASSWORD is not configured');
  }

  const now = Math.floor(Date.now() / 1000);
  const payload = JSON.stringify({
    sub: 'admin',
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  });
  const payloadB64 = base64UrlEncode(encoder.encode(payload));
  const sigBytes = await hmacSign(secret, payloadB64);
  const token = `${payloadB64}.${base64UrlEncode(sigBytes)}`;

  const isHttps = new URL(request.url).protocol === 'https:';
  const parts = [
    `${COOKIE_NAME}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

export function createLogoutCookie(request: Request): string {
  const isHttps = new URL(request.url).protocol === 'https:';
  const parts = [`${COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

function getCookieValue(request: Request, name: string): string | null {
  const cookieHeader = request.headers.get('Cookie');
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eq = pair.indexOf('=');
    if (eq === -1) continue;
    const k = pair.slice(0, eq).trim();
    if (k === name) {
      return pair.slice(eq + 1).trim();
    }
  }
  return null;
}

export async function isAuthenticated(request: Request, env: PagesEnv): Promise<boolean> {
  const secret = getSigningSecret(env);
  if (!secret) return false;

  const token = getCookieValue(request, COOKIE_NAME);
  if (!token) return false;

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return false;

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  const providedSig = base64UrlDecode(sigB64);
  if (!providedSig) return false;

  const expectedSig = await hmacSign(secret, payloadB64);
  if (providedSig.length !== expectedSig.length) return false;

  let diff = 0;
  for (let i = 0; i < expectedSig.length; i++) {
    diff |= providedSig[i] ^ expectedSig[i];
  }
  if (diff !== 0) return false;

  const payloadBytes = base64UrlDecode(payloadB64);
  if (!payloadBytes) return false;

  try {
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as {
      sub?: string;
      exp?: number;
    };
    const now = Math.floor(Date.now() / 1000);
    return parsed.sub === 'admin' && typeof parsed.exp === 'number' && parsed.exp > now;
  } catch {
    return false;
  }
}

export async function requireAdmin(context: PagesContext): Promise<Response | null> {
  if (!(context.env.ADMIN_PASSWORD || '').trim()) {
    return new Response(
      JSON.stringify({ error: '服务端尚未配置 ADMIN_PASSWORD 环境变量' }),
      {
        status: 503,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }
    );
  }

  const ok = await isAuthenticated(context.request, context.env);
  if (!ok) {
    return new Response(JSON.stringify({ error: '未登录或会话已过期，请重新输入后台密码' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
  return null;
}
