import crypto from 'node:crypto';
import { AppError } from '../middleware/errorHandler.ts';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type DetectedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export function detectImageMagicBytes(buffer: Buffer): DetectedImageMime | null {
  if (buffer.length < 12) {
    return null;
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export async function uploadValidatedImage(
  buffer: Buffer
): Promise<{ url: string; mimeType: DetectedImageMime; storage: 'cloudinary' | 'inline_verified' }> {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, 'EMPTY_UPLOAD', 'Uploaded image file is empty.');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new AppError(400, 'FILE_TOO_LARGE', 'Image exceeds 5 MB maximum size.');
  }

  const mimeType = detectImageMagicBytes(buffer);
  if (!mimeType) {
    throw new AppError(
      400,
      'INVALID_IMAGE_FORMAT',
      'Only valid JPEG, PNG, or WebP images are permitted.'
    );
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

  if (cloudName && apiKey && apiSecret) {
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = 'campusone_issues';
    const signaturePayload = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto
      .createHash('sha1')
      .update(signaturePayload)
      .digest('hex');

    const formData = new FormData();
    formData.append(
      'file',
      `data:${mimeType};base64,${buffer.toString('base64')}`
    );
    formData.append('api_key', apiKey);
    formData.append('timestamp', String(timestamp));
    formData.append('folder', folder);
    formData.append('signature', signature);

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
      { method: 'POST', body: formData }
    );
    if (!response.ok) {
      throw new AppError(
        502,
        'CLOUD_UPLOAD_FAILED',
        'Cloud image storage failed. Please try again.'
      );
    }
    const payload = (await response.json()) as { secure_url?: string };
    if (!payload.secure_url) {
      throw new AppError(
        502,
        'CLOUD_UPLOAD_FAILED',
        'Cloud storage did not return a secure URL.'
      );
    }
    return { url: payload.secure_url, mimeType, storage: 'cloudinary' };
  }

  // Fallback for preview environments without Cloudinary credentials (zero local disk writes)
  if (buffer.length > 900 * 1024) {
    throw new AppError(
      400,
      'IMAGE_TOO_LARGE_FOR_PREVIEW',
      'Without cloud storage configured, images must be under 900 KB.'
    );
  }
  return {
    url: `data:${mimeType};base64,${buffer.toString('base64')}`,
    mimeType,
    storage: 'inline_verified',
  };
}
