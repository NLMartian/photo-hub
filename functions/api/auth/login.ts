import { createSessionCookie, verifyPassword } from '../../_lib/auth';
import { jsonResponse } from '../../_lib/manifest';
import type { PagesContext } from '../../_lib/types';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  if (!(context.env.ADMIN_PASSWORD || '').trim()) {
    return jsonResponse(
      { error: '尚未配置后台密码，请在 Cloudflare Pages 环境变量中设置 ADMIN_PASSWORD。' },
      503
    );
  }

  let body: { password?: unknown } = {};
  try {
    body = await context.request.json();
  } catch {
    return jsonResponse({ error: '请求格式错误' }, 400);
  }

  const password = typeof body.password === 'string' ? body.password : '';
  const valid = await verifyPassword(context.env, password);

  if (!valid) {
    // Small constant delay on failure to deter brute-force attempts
    await new Promise((resolve) => setTimeout(resolve, 260));
    return jsonResponse({ error: '后台密码错误' }, 401);
  }

  const cookie = await createSessionCookie(context.request, context.env);
  return jsonResponse({ ok: true, authenticated: true }, 200, {
    'Set-Cookie': cookie,
  });
}
