import { requireAdmin } from '../../_lib/auth';
import { jsonResponse, readR2Manifest, writeR2Manifest } from '../../_lib/manifest';
import type { PagesContext } from '../../_lib/types';

export async function onRequestPatch(context: PagesContext): Promise<Response> {
  const authError = await requireAdmin(context);
  if (authError) return authError;

  if (!context.env.PHOTO_BUCKET) {
    return jsonResponse({ error: '尚未绑定 PHOTO_BUCKET R2 存储桶' }, 503);
  }

  let body: Record<string, unknown>;
  try {
    body = await context.request.json();
  } catch {
    return jsonResponse({ error: '无效的 JSON 请求' }, 400);
  }

  const tag = typeof body.tag === 'string' ? body.tag.replace(/^#+/, '').trim() : '';
  if (!tag) {
    return jsonResponse({ error: '缺少有效的标签名称' }, 400);
  }
  if (typeof body.hidden !== 'boolean') {
    return jsonResponse({ error: '缺少 hidden 布尔参数' }, 400);
  }

  const manifest = await readR2Manifest(context.env);
  const nextSet = new Set(manifest.hiddenTags);

  if (body.hidden) {
    nextSet.add(tag);
  } else {
    nextSet.delete(tag);
  }

  manifest.hiddenTags = [...nextSet];
  await writeR2Manifest(context.env, manifest);

  return jsonResponse({
    ok: true,
    tag,
    hidden: body.hidden,
    hiddenTags: manifest.hiddenTags,
  });
}
