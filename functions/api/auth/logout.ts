import { createLogoutCookie } from '../../_lib/auth';
import { jsonResponse } from '../../_lib/manifest';
import type { PagesContext } from '../../_lib/types';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  return jsonResponse({ ok: true, authenticated: false }, 200, {
    'Set-Cookie': createLogoutCookie(context.request),
  });
}
