import type { PhotoItem } from '../../src/types/photo';

export interface R2ObjectLike {
  key: string;
  size: number;
  etag: string;
  httpEtag?: string;
  httpMetadata?: {
    contentType?: string;
    cacheControl?: string;
  };
  body: ReadableStream | null;
  text(): Promise<string>;
  json<T = unknown>(): Promise<T>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface R2BucketLike {
  get(key: string): Promise<R2ObjectLike | null>;
  head(key: string): Promise<R2ObjectLike | null>;
  put(
    key: string,
    value: ReadableStream | ArrayBuffer | ArrayBufferView | string | Blob,
    options?: {
      httpMetadata?: {
        contentType?: string;
        cacheControl?: string;
      };
    }
  ): Promise<R2ObjectLike | null>;
  delete(keys: string | string[]): Promise<void>;
}

export interface PagesEnv {
  PHOTO_BUCKET?: R2BucketLike;
  ADMIN_PASSWORD?: string;
  ADMIN_SESSION_SECRET?: string;
  R2_PUBLIC_URL?: string;
  R2_KEY_PREFIX?: string;
}

export interface PagesContext<
  Params extends Record<string, string | string[] | undefined> = Record<
    string,
    string | string[] | undefined
  >,
> {
  request: Request;
  env: PagesEnv;
  params: Params;
  waitUntil(promise: Promise<unknown>): void;
  next(): Promise<Response>;
}

export type PhotoOverridePatch = Partial<
  Pick<
    PhotoItem,
    | 'title'
    | 'caption'
    | 'location'
    | 'series'
    | 'tags'
    | 'featured'
    | 'hidden'
    | 'dateTaken'
    | 'year'
    | 'month'
    | 'day'
  >
>;

export interface R2PhotoManifest {
  version: 1;
  updatedAt: string;
  /** Photos uploaded via admin (or migrated to R2) */
  photos: PhotoItem[];
  /** Metadata overrides for static bundled photos (keyed by photo.id) */
  overrides: Record<string, PhotoOverridePatch>;
  /** Static photo IDs hidden/deleted via admin */
  deletedIds: string[];
  /** Tags whose photos are hidden from the public gallery */
  hiddenTags: string[];
}
