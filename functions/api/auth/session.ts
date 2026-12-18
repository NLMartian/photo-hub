import { isAuthenticated } from '../../_lib/auth';
import { getPublicUrlBase, jsonResponse } from '../../_lib/manifest';
import type { PagesContext } from '../../_lib/types';

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const configured = Boolean((context.env.ADMIN_PASSWORD || '').trim());
  const hasBucket = Boolean(context.env.PHOTO_BUCKET);
  const authenticated = configured ? await isAuthenticated(context.request, context.env) : false;

  return jsonResponse({
    authenticated,
    configured,
    hasBucket,
    hasPublicUrl: Boolean(getPublicUrlBase(context.env)),
  });
}
