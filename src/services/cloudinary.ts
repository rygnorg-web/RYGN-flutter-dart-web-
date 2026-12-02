const ENV_CLOUD_NAME =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_CLOUDINARY_CLOUD_NAME
    ? String(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME).trim()
    : '';
const ENV_UPLOAD_PRESET =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_CLOUDINARY_UPLOAD_PRESET
    ? String(import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET).trim()
    : '';

export const CLOUDINARY_CLOUD_NAME = ENV_CLOUD_NAME || 'gyr7ffxm';
export const CLOUDINARY_UPLOAD_PRESET =
  ENV_UPLOAD_PRESET || 'Rohingya Young Generation network';
export const CLOUDINARY_ASSET_FOLDER = 'rygn bucket';
export const CLOUDINARY_IMAGE_UPLOAD_URL = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`;
export const CLOUDINARY_VIDEO_UPLOAD_URL = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/video/upload`;

export const CLOUDINARY_CHUNKED_THRESHOLD_BYTES = 100 * 1024 * 1024; // 100 MB Cloudinary single-POST threshold
export const CLOUDINARY_DEFAULT_CHUNK_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB per chunk

function parseOptionalPositiveBytesEnv(mbKey: string, bytesKey: string): number | null {
  if (typeof import.meta === 'undefined' || !import.meta.env) return null;
  const envObj = import.meta.env as Record<string, unknown>;

  const rawBytesVal = envObj[bytesKey];
  if (rawBytesVal !== undefined && rawBytesVal !== null && String(rawBytesVal).trim() !== '') {
    const rawBytes = Number(rawBytesVal);
    if (Number.isFinite(rawBytes) && rawBytes > 0) {
      return Math.floor(rawBytes);
    }
  }

  const rawMbVal = envObj[mbKey];
  if (rawMbVal !== undefined && rawMbVal !== null && String(rawMbVal).trim() !== '') {
    const rawMb = Number(rawMbVal);
    if (Number.isFinite(rawMb) && rawMb > 0) {
      return Math.floor(rawMb * 1024 * 1024);
    }
  }

  return null;
}

export const CLOUDINARY_MAX_IMAGE_BYTES = parseOptionalPositiveBytesEnv(
  'VITE_CLOUDINARY_MAX_IMAGE_MB',
  'VITE_CLOUDINARY_MAX_IMAGE_BYTES'
);

export const CLOUDINARY_MAX_VIDEO_BYTES = parseOptionalPositiveBytesEnv(
  'VITE_CLOUDINARY_MAX_VIDEO_MB',
  'VITE_CLOUDINARY_MAX_VIDEO_BYTES'
);

export const SUPPORTED_IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);
export const SUPPORTED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export const SUPPORTED_VIDEO_EXTENSIONS = new Set(['mp4', 'mov', 'webm']);
export const SUPPORTED_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
]);

export interface CloudinaryUploadLimits {
  maxImageBytes: number | null;
  maxVideoBytes: number | null;
  chunkSizeBytes: number;
  chunkedThresholdBytes: number;
}

export interface CloudinaryUploadResult {
  secure_url: string;
  public_id: string;
  resource_type?: 'image' | 'video' | 'raw' | string;
  asset_folder?: string;
  display_name?: string;
  original_filename?: string;
  format?: string;
  width?: number;
  height?: number;
  bytes?: number;
  chunked?: boolean;
  chunk_count?: number;
}

export interface UploadToCloudinaryOptions {
  onProgress?: (percent: number, stage: string) => void;
  signal?: AbortSignal;
  allowVideo?: boolean;
  maxImageBytes?: number | null;
  maxVideoBytes?: number | null;
  chunkSizeBytes?: number;
  folder?: string;
}

export interface MediaValidationResult {
  valid: boolean;
  mediaKind?: 'image' | 'video';
  maxBytes?: number | null;
  requiresChunkedUpload?: boolean;
  error?: string;
}

export function getCloudinaryUploadLimits(
  options: Pick<UploadToCloudinaryOptions, 'maxImageBytes' | 'maxVideoBytes' | 'chunkSizeBytes'> = {}
): CloudinaryUploadLimits {
  const maxImageBytes =
    typeof options.maxImageBytes === 'number' &&
    Number.isFinite(options.maxImageBytes) &&
    options.maxImageBytes > 0
      ? Math.floor(options.maxImageBytes)
      : CLOUDINARY_MAX_IMAGE_BYTES;
  const maxVideoBytes =
    typeof options.maxVideoBytes === 'number' &&
    Number.isFinite(options.maxVideoBytes) &&
    options.maxVideoBytes > 0
      ? Math.floor(options.maxVideoBytes)
      : CLOUDINARY_MAX_VIDEO_BYTES;
  const rawChunkSize =
    typeof options.chunkSizeBytes === 'number' &&
    Number.isFinite(options.chunkSizeBytes) &&
    options.chunkSizeBytes > 0
      ? Math.floor(options.chunkSizeBytes)
      : CLOUDINARY_DEFAULT_CHUNK_SIZE_BYTES;
  // Cloudinary requires chunk sizes of at least 5 MB (except the final chunk)
  const chunkSizeBytes = Math.max(5 * 1024 * 1024, rawChunkSize);

  return {
    maxImageBytes,
    maxVideoBytes,
    chunkSizeBytes,
    chunkedThresholdBytes: CLOUDINARY_CHUNKED_THRESHOLD_BYTES,
  };
}

function getFileExtension(fileName: string): string {
  const clean = (fileName || '').trim().toLowerCase();
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx < 0 || dotIdx === clean.length - 1) return '';
  return clean.slice(dotIdx + 1);
}

function formatByteLimit(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (Number.isInteger(mb)) return `${mb} MB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function computeAdaptiveTimeoutMs(byteSize: number, isVideo: boolean): number {
  // Allow generous time for slow connections (~40 KB/s baseline) and large files, clamped 2–30 minutes.
  const minimumMs = isVideo ? 300_000 : 120_000;
  const estimatedMs = Math.ceil((byteSize / (40 * 1024)) * 1000);
  return Math.min(1_800_000, Math.max(minimumMs, estimatedMs));
}

export function validateCloudinaryMediaFile(
  file: File,
  options: Pick<
    UploadToCloudinaryOptions,
    'allowVideo' | 'maxImageBytes' | 'maxVideoBytes' | 'chunkSizeBytes'
  > = {}
): MediaValidationResult {
  if (!file) {
    return { valid: false, error: 'No media file selected.' };
  }

  const { allowVideo = false } = options;
  const limits = getCloudinaryUploadLimits(options);
  const mime = (file.type || '').trim().toLowerCase().split(';')[0];
  const ext = getFileExtension(file.name);

  const hasValidImageMime = SUPPORTED_IMAGE_MIME_TYPES.has(mime);
  const hasValidImageExt = SUPPORTED_IMAGE_EXTENSIONS.has(ext);
  const hasValidVideoMime = SUPPORTED_VIDEO_MIME_TYPES.has(mime);
  const hasValidVideoExt = SUPPORTED_VIDEO_EXTENSIONS.has(ext);

  const isGenericOrEmptyMime = !mime || mime === 'application/octet-stream';
  const isImage =
    (hasValidImageMime && (!ext || hasValidImageExt)) ||
    (isGenericOrEmptyMime && hasValidImageExt);
  const isVideo =
    (hasValidVideoMime && (!ext || hasValidVideoExt)) ||
    (isGenericOrEmptyMime && hasValidVideoExt);

  if (!isImage && !(allowVideo && isVideo)) {
    if (isVideo && !allowVideo) {
      return {
        valid: false,
        error: 'This slot only accepts photos (JPG, JPEG, PNG, WEBP, or GIF).',
      };
    }
    return {
      valid: false,
      error: allowVideo
        ? 'Unsupported file format. Allowed photos: JPG, JPEG, PNG, WEBP, GIF. Allowed videos: MP4, MOV, WEBM.'
        : 'Unsupported image format. Allowed formats: JPG, JPEG, PNG, WEBP, GIF.',
    };
  }

  if (file.size <= 0) {
    return { valid: false, error: 'The selected file appears to be empty.' };
  }

  const mediaKind: 'image' | 'video' = isVideo ? 'video' : 'image';
  const maxBytes = mediaKind === 'video' ? limits.maxVideoBytes : limits.maxImageBytes;

  if (typeof maxBytes === 'number' && Number.isFinite(maxBytes) && maxBytes > 0 && file.size > maxBytes) {
    return {
      valid: false,
      mediaKind,
      maxBytes,
      error:
        mediaKind === 'video'
          ? `Video exceeds the ${formatByteLimit(maxBytes)} upload limit. Please select a smaller video.`
          : `Image exceeds the ${formatByteLimit(maxBytes)} upload limit. Please select a smaller image.`,
    };
  }

  return {
    valid: true,
    mediaKind,
    maxBytes,
    requiresChunkedUpload:
      mediaKind === 'video' && file.size > limits.chunkedThresholdBytes,
  };
}

export function isVideoMediaUrl(url: string): boolean {
  const lower = (url || '').trim().toLowerCase();
  if (!lower) return false;
  if (lower.startsWith('data:video/')) return true;
  if (lower.includes('/video/upload/')) return true;
  return /\.(mp4|webm|mov|m4v|ogv|ogg)(\?.*)?$/i.test(lower);
}

function parseCloudinarySuccessPayload(
  parsed: Record<string, unknown> | null,
  mediaLabel: 'image' | 'video',
  extra?: { chunked?: boolean; chunkCount?: number }
): CloudinaryUploadResult {
  const rawSecureUrl = typeof parsed?.secure_url === 'string' ? parsed.secure_url.trim() : '';
  const secureUrl = rawSecureUrl.replace(/\s/g, '%20');
  if (!secureUrl || !/^https:\/\/[^\s]+$/i.test(secureUrl)) {
    throw new Error('Cloudinary did not return a valid HTTPS secure_url.');
  }

  const publicId = typeof parsed?.public_id === 'string' ? parsed.public_id.trim() : '';
  if (!publicId) {
    throw new Error('Cloudinary did not return a valid public_id.');
  }

  return {
    secure_url: secureUrl,
    public_id: publicId,
    resource_type: typeof parsed?.resource_type === 'string' ? parsed.resource_type : mediaLabel,
    asset_folder:
      typeof parsed?.asset_folder === 'string'
        ? parsed.asset_folder
        : CLOUDINARY_ASSET_FOLDER,
    display_name: typeof parsed?.display_name === 'string' ? parsed.display_name : undefined,
    original_filename:
      typeof parsed?.original_filename === 'string' ? parsed.original_filename : undefined,
    format: typeof parsed?.format === 'string' ? parsed.format : undefined,
    width: typeof parsed?.width === 'number' ? parsed.width : undefined,
    height: typeof parsed?.height === 'number' ? parsed.height : undefined,
    bytes: typeof parsed?.bytes === 'number' ? parsed.bytes : undefined,
    chunked: extra?.chunked,
    chunk_count: extra?.chunkCount,
  };
}

function formatCloudinaryApiError(
  status: number,
  parsed: Record<string, unknown> | null,
  mediaLabel: 'image' | 'video'
): Error {
  const rawMsg =
    parsed &&
    typeof parsed.error === 'object' &&
    parsed.error !== null &&
    typeof (parsed.error as { message?: unknown }).message === 'string'
      ? (parsed.error as { message: string }).message.trim()
      : '';

  if (status === 413 || /file size too large/i.test(rawMsg)) {
    return new Error(
      rawMsg
        ? `Cloudinary rejected this ${mediaLabel}: ${rawMsg}`
        : `Cloudinary account limit reached for this ${mediaLabel} (HTTP ${status}).`
    );
  }
  if (rawMsg) {
    return new Error(`Cloudinary error: ${rawMsg}`);
  }
  return new Error(`Cloudinary upload failed (HTTP ${status}).`);
}

function sendChunkXhr(params: {
  uploadUrl: string;
  chunk: Blob;
  fileName: string;
  folder: string;
  start: number;
  end: number;
  totalSize: number;
  uniqueUploadId: string;
  signal?: AbortSignal;
  onChunkProgress: (loadedBytes: number) => void;
}): Promise<Record<string, unknown> | null> {
  const {
    uploadUrl,
    chunk,
    fileName,
    folder,
    start,
    end,
    totalSize,
    uniqueUploadId,
    signal,
    onChunkProgress,
  } = params;

  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', chunk, fileName);
    formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
    if (folder) {
      formData.append('folder', folder);
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl, true);
    xhr.timeout = computeAdaptiveTimeoutMs(chunk.size, true);
    xhr.setRequestHeader('X-Unique-Upload-Id', uniqueUploadId);
    xhr.setRequestHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);

    let settled = false;
    const cleanupAbort = () => {
      if (signal) {
        signal.removeEventListener('abort', handleAbort);
      }
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      xhr.abort();
      cleanupAbort();
      reject(new Error('Selected video upload was canceled.'));
    };

    if (signal) {
      if (signal.aborted) {
        settled = true;
        reject(new Error('Selected video upload was canceled.'));
        return;
      }
      signal.addEventListener('abort', handleAbort);
    }

    xhr.upload.addEventListener('progress', event => {
      if (!event.lengthComputable) return;
      onChunkProgress(Math.min(chunk.size, event.loaded));
    });

    xhr.addEventListener('load', () => {
      if (settled) return;
      settled = true;
      cleanupAbort();

      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(xhr.responseText) as Record<string, unknown>;
      } catch {
        reject(new Error(`Unexpected response from Cloudinary (HTTP ${xhr.status}).`));
        return;
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        reject(formatCloudinaryApiError(xhr.status, parsed, 'video'));
        return;
      }

      resolve(parsed);
    });

    xhr.addEventListener('error', () => {
      if (settled) return;
      settled = true;
      cleanupAbort();
      reject(new Error('Network error while uploading video. Check your internet connection and retry.'));
    });

    xhr.addEventListener('timeout', () => {
      if (settled) return;
      settled = true;
      cleanupAbort();
      reject(new Error('Upload timed out for video chunk. Please check your connection and retry.'));
    });

    xhr.send(formData);
  });
}

async function uploadVideoChunkedToCloudinary(
  file: File,
  chunkSizeBytes: number,
  options: UploadToCloudinaryOptions
): Promise<CloudinaryUploadResult> {
  const { onProgress, signal, folder = CLOUDINARY_ASSET_FOLDER } = options;
  const totalSize = file.size;
  const totalChunks = Math.ceil(totalSize / chunkSizeBytes);
  const uniqueUploadId = `rygn_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  let finalPayload: Record<string, unknown> | null = null;
  onProgress?.(0, `Starting chunked video upload (0/${totalChunks})...`);

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
    if (signal?.aborted) {
      throw new Error('Selected video upload was canceled.');
    }

    const start = chunkIndex * chunkSizeBytes;
    const end = Math.min(start + chunkSizeBytes, totalSize) - 1;
    const chunk = file.slice(start, end + 1, file.type || 'video/mp4');

    const startPct = Math.min(95, Math.max(1, Math.round((start / totalSize) * 95)));
    onProgress?.(
      startPct,
      `Uploading video chunk ${chunkIndex + 1} of ${totalChunks}...`
    );

    finalPayload = await sendChunkXhr({
      uploadUrl: CLOUDINARY_VIDEO_UPLOAD_URL,
      chunk,
      fileName: file.name || 'video.mp4',
      folder,
      start,
      end,
      totalSize,
      uniqueUploadId,
      signal,
      onChunkProgress: loadedInChunk => {
        const uploadedBytes = start + loadedInChunk;
        const percent = Math.min(98, Math.max(1, Math.round((uploadedBytes / totalSize) * 98)));
        onProgress?.(
          percent,
          `Uploading video chunk ${chunkIndex + 1}/${totalChunks} (${percent}%)...`
        );
      },
    });
  }

  onProgress?.(99, 'Finalizing chunked video upload...');
  const result = parseCloudinarySuccessPayload(finalPayload, 'video', {
    chunked: true,
    chunkCount: totalChunks,
  });
  onProgress?.(100, 'Video upload complete');
  return result;
}

export function uploadMediaToCloudinary(
  file: File,
  options: UploadToCloudinaryOptions = {}
): Promise<CloudinaryUploadResult> {
  const { onProgress, signal, folder = CLOUDINARY_ASSET_FOLDER } = options;
  const validation = validateCloudinaryMediaFile(file, options);

  if (!validation.valid || !validation.mediaKind) {
    return Promise.reject(new Error(validation.error || 'Invalid media file selected.'));
  }

  const isVideo = validation.mediaKind === 'video';
  const limits = getCloudinaryUploadLimits(options);

  if (validation.requiresChunkedUpload) {
    return uploadVideoChunkedToCloudinary(file, limits.chunkSizeBytes, options);
  }

  return new Promise((resolve, reject) => {
    const uploadUrl = isVideo ? CLOUDINARY_VIDEO_UPLOAD_URL : CLOUDINARY_IMAGE_UPLOAD_URL;
    const mediaLabel = validation.mediaKind!;

    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
    if (folder) {
      formData.append('folder', folder);
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl, true);
    xhr.timeout = computeAdaptiveTimeoutMs(file.size, isVideo);

    let settled = false;
    const cleanupAbort = () => {
      if (signal) {
        signal.removeEventListener('abort', handleAbort);
      }
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanupAbort();
      reject(err);
    };

    const handleAbort = () => {
      xhr.abort();
      fail(new Error(`Selected ${mediaLabel} upload was canceled.`));
    };

    if (signal) {
      if (signal.aborted) {
        fail(new Error(`Selected ${mediaLabel} upload was canceled.`));
        return;
      }
      signal.addEventListener('abort', handleAbort);
    }

    onProgress?.(0, `Preparing ${mediaLabel} upload...`);

    xhr.upload.addEventListener('progress', event => {
      if (!event.lengthComputable) return;
      const ratio = event.total > 0 ? event.loaded / event.total : 0;
      const percent = Math.min(98, Math.max(1, Math.round(ratio * 98)));
      onProgress?.(percent, `Uploading ${mediaLabel} (${percent}%)...`);
    });

    xhr.upload.addEventListener('load', () => {
      onProgress?.(99, `Processing ${mediaLabel} on Cloudinary...`);
    });

    xhr.addEventListener('load', () => {
      if (settled) return;

      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(xhr.responseText) as Record<string, unknown>;
      } catch {
        fail(new Error(`Unexpected response from Cloudinary (HTTP ${xhr.status}).`));
        return;
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        fail(formatCloudinaryApiError(xhr.status, parsed, mediaLabel));
        return;
      }

      try {
        const result = parseCloudinarySuccessPayload(parsed, mediaLabel, {
          chunked: false,
          chunkCount: 1,
        });
        settled = true;
        cleanupAbort();
        onProgress?.(100, `Uploaded ${mediaLabel} to Cloudinary`);
        resolve(result);
      } catch (err) {
        fail(
          err instanceof Error
            ? err
            : new Error('Cloudinary did not return a valid HTTPS secure_url and public_id.')
        );
      }
    });

    xhr.addEventListener('error', () => {
      fail(
        new Error(
          `Network error while uploading ${mediaLabel}. Check your internet connection and retry.`
        )
      );
    });

    xhr.addEventListener('timeout', () => {
      fail(new Error(`Upload timed out for ${mediaLabel}. Please check your connection and retry.`));
    });

    xhr.send(formData);
  });
}

export function uploadImageToCloudinary(
  file: File,
  options: UploadToCloudinaryOptions = {}
): Promise<CloudinaryUploadResult> {
  return uploadMediaToCloudinary(file, { ...options, allowVideo: false });
}
