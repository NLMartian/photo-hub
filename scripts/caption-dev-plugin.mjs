import fs from 'node:fs/promises';
import path from 'node:path';

function humanizeFilename(relPath) {
  const base = path.basename(relPath, path.extname(relPath));
  return (
    base
      .replace(/^\d{4}[-_]\d{2}[-_]\d{2}[-_]?/, '')
      .replace(/[-_]+/g, ' ')
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase()) || base
  );
}

function parseYearMonthDay(dateStr) {
  const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  }
  const d = new Date(dateStr);
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
}

async function readJsonSafe(targetPath, fallback) {
  try {
    const raw = await fs.readFile(targetPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function sanitizeOverride(input) {
  const clean = {};
  if (typeof input.title === 'string' && input.title.trim()) {
    clean.title = input.title.trim();
  }
  if (typeof input.caption === 'string' && input.caption.trim()) {
    clean.caption = input.caption.trim();
  }
  if (typeof input.location === 'string' && input.location.trim()) {
    clean.location = input.location.trim();
  }
  if (typeof input.series === 'string' && input.series.trim()) {
    clean.series = input.series.trim();
  }
  if (Array.isArray(input.tags)) {
    const tags = [...new Set(input.tags.map((t) => String(t).trim()).filter(Boolean))];
    if (tags.length > 0) clean.tags = tags;
  }
  if (input.featured === true) {
    clean.featured = true;
  }
  if (typeof input.dateTaken === 'string' && input.dateTaken.trim()) {
    clean.dateTaken = input.dateTaken.trim();
  }
  return clean;
}

/**
 * Vite dev-only middleware that enables visual editing of photos/captions.json
 * and keeps src/data/photos.json synchronized immediately without re-encoding images.
 * Never included in production builds.
 */
export function captionDevPlugin() {
  return {
    name: 'photo-hub-caption-editor',
    apply: 'serve',
    configureServer(server) {
      const rootDir = server.config.root;
      const captionsPath = path.join(rootDir, 'photos', 'captions.json');
      const manifestPath = path.join(rootDir, 'src', 'data', 'photos.json');
      const cachePath = path.join(rootDir, '.photo-cache.json');

      server.middlewares.use('/__api/captions', async (req, res, next) => {
        if (req.method === 'GET') {
          const captions = await readJsonSafe(captionsPath, {});
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(captions));
          return;
        }

        if (req.method === 'POST') {
          try {
            const chunks = [];
            for await (const chunk of req) {
              chunks.push(chunk);
            }
            const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            const { sourcePath, data } = body || {};

            if (typeof sourcePath !== 'string' || !sourcePath.trim()) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: 'Missing sourcePath' }));
              return;
            }

            // 1. Update photos/captions.json cleanly
            const captions = await readJsonSafe(captionsPath, {});
            const basenameKey = path.basename(sourcePath);
            if (basenameKey !== sourcePath && captions[basenameKey]) {
              delete captions[basenameKey];
            }

            const cleaned = sanitizeOverride(data || {});
            if (Object.keys(cleaned).length > 0) {
              captions[sourcePath] = cleaned;
            } else {
              delete captions[sourcePath];
            }

            await fs.mkdir(path.dirname(captionsPath), { recursive: true });
            await fs.writeFile(captionsPath, JSON.stringify(captions, null, 2) + '\n', 'utf8');

            // 2. Immediately reflect in src/data/photos.json (zero image re-encoding)
            const manifest = await readJsonSafe(manifestPath, null);
            const cache = await readJsonSafe(cachePath, {});
            let updatedPhoto = null;

            if (manifest && Array.isArray(manifest.photos)) {
              const idx = manifest.photos.findIndex((p) => p.sourcePath === sourcePath);
              if (idx >= 0) {
                const current = manifest.photos[idx];
                const cacheEntry =
                  cache[`${sourcePath}::${manifest.storageMode || 'local'}`] ||
                  cache[`${sourcePath}::local`] ||
                  cache[`${sourcePath}::r2`];
                const baseDate = cacheEntry?.data?.dateTaken || current.dateTaken;
                const finalDate = cleaned.dateTaken || baseDate;
                const { year, month, day } = parseYearMonthDay(finalDate);
                const folderSegment = sourcePath.includes('/')
                  ? sourcePath.split('/')[0]
                  : undefined;
                const series = cleaned.series ?? folderSegment;

                const nextPhoto = {
                  ...current,
                  title: cleaned.title || humanizeFilename(sourcePath),
                  tags: cleaned.tags || [],
                  dateTaken: finalDate,
                  year,
                  month,
                  day,
                };

                if (cleaned.caption) nextPhoto.caption = cleaned.caption;
                else delete nextPhoto.caption;

                if (cleaned.location) nextPhoto.location = cleaned.location;
                else delete nextPhoto.location;

                if (series) nextPhoto.series = series;
                else delete nextPhoto.series;

                if (cleaned.featured) nextPhoto.featured = true;
                else delete nextPhoto.featured;

                manifest.photos[idx] = nextPhoto;
                manifest.photos.sort(
                  (a, b) => new Date(b.dateTaken).getTime() - new Date(a.dateTaken).getTime()
                );
                manifest.generatedAt = new Date().toISOString();
                updatedPhoto = nextPhoto;

                await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
              }
            }

            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ ok: true, entry: cleaned, photo: updatedPhoto }));
          } catch (err) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ error: err.message }));
          }
          return;
        }

        next();
      });
    },
  };
}
