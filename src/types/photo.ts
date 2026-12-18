export interface PhotoGps {
  latitude: number;
  longitude: number;
  altitude?: number;
}

export interface PhotoExif {
  make?: string;
  model?: string;
  camera?: string; // Formatted display camera name e.g. "Leica M11"
  lens?: string;
  focalLength?: number; // Actual focal length in mm
  focalLength35mm?: number; // 35mm equivalent in mm
  fNumber?: number; // Aperture e.g. 2.0
  exposureTime?: number; // Raw seconds e.g. 0.002
  exposureTimeFormatted?: string; // e.g. "1/500s"
  iso?: number;
  exposureBias?: number; // EV e.g. -0.33
  exposureBiasFormatted?: string; // e.g. "-0.3 EV"
  exposureProgram?: string;
  meteringMode?: string;
  whiteBalance?: string;
  flash?: string;
  colorSpace?: string;
  software?: string;
  artist?: string;
  copyright?: string;
  gps?: PhotoGps;
}

export interface PhotoAssets {
  thumb: string; // ~800px WebP
  medium: string; // ~1600px WebP
  full: string; // ~2600px WebP
  lqip: string; // Inline base64 WebP blur placeholder
}

export interface PhotoItem {
  id: string;
  slug: string;
  sourcePath: string; // Relative path under photos/
  title: string;
  caption?: string;
  location?: string;
  series?: string; // Folder name or custom collection
  tags: string[];
  featured?: boolean;
  hidden?: boolean;
  dateTaken: string; // ISO 8601 timestamp
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  width: number;
  height: number;
  aspectRatio: number; // width / height
  fileSizeBytes: number;
  format: string;
  palette: string[]; // Dominant pigment hex swatches
  histogram: number[]; // 32 normalized luminance bins (0-100)
  exif: PhotoExif;
  assets: PhotoAssets;
}

export interface PhotoManifest {
  generatedAt: string;
  storageMode: 'local' | 'r2';
  total: number;
  photos: PhotoItem[];
}
