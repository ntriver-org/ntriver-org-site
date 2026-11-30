import { recognizeText } from '@site/src/components/PaddleOCR';
import { extractValidIidFromText } from './iid.js';

const IMAGE_EXTENSION_REGEX = /\.(png|jpe?g|gif|webp|bmp|avif|heic|heif|tiff?|svg|ico)$/i;

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getImageFileFromClipboardData(clipboardData) {
  if (!clipboardData) return null;
  for (const item of clipboardData.items || []) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  for (const file of clipboardData.files || []) {
    if (file.type.startsWith('image/') || IMAGE_EXTENSION_REGEX.test(file.name || '')) {
      return file;
    }
  }
  return null;
}

export async function createImagePreview(file, fallbackName = 'Clipboard image') {
  if (!file) throw new Error('No image selected.');

  const mime = (file.type || '').toLowerCase();
  if (!mime.startsWith('image/') && !IMAGE_EXTENSION_REGEX.test(file.name || '')) {
    throw new Error('Please choose a valid image file (PNG, JPEG, WEBP, GIF, or BMP).');
  }

  const previewUrl = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = previewUrl;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) {
      throw new Error('Selected image appears empty or invalid.');
    }

    const format = mime.startsWith('image/')
      ? mime.replace('image/', '').replace('jpg', 'jpeg').toUpperCase()
      : (file.name?.split('.').pop() || 'IMG').toUpperCase();

    return {
      previewUrl,
      name: file.name || fallbackName,
      size: file.size || 0,
      width: img.naturalWidth,
      height: img.naturalHeight,
      format,
    };
  } catch (err) {
    URL.revokeObjectURL(previewUrl);
    if (err instanceof Error && err.message.includes('empty or invalid')) throw err;
    throw new Error('Unable to load image. Please try a PNG, JPEG, or WEBP file.');
  }
}

export async function extractIidFromImageFile(file) {
  const ocrResult = await recognizeText(file);
  const iid = extractValidIidFromText(ocrResult.text);
  if (iid) return { iid, ocrResult };

  // Fallback when pass 1 fails: downscale large moire-prone photos, or upscale small/low-res crops
  const maxSide = Math.max(ocrResult.image?.width || 0, ocrResult.image?.height || 0);
  if (maxSide > 0) {
    const preprocess = maxSide > 1024 ? { maxSideDimension: 1024 } : { minTargetSide: 1440 };
    const retryResult = await recognizeText(file, { preprocess });
    const retryIid = extractValidIidFromText(retryResult.text);
    if (retryIid) return { iid: retryIid, ocrResult: retryResult };
  }

  return { iid: null, ocrResult };
}
