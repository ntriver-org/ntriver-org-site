import { DEFAULT_PREPROCESS_OPTIONS } from './constants.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function createCanvas(width, height) {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return { canvas, isOffscreen: false };
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    return { canvas: new OffscreenCanvas(width, height), isOffscreen: true };
  }
  throw new Error('Canvas support is required to preprocess OCR images.');
}

function finalizeCanvasOutput(canvas, isOffscreen, transform) {
  if (isOffscreen) {
    const bitmap = canvas.transferToImageBitmap();
    return { input: bitmap, transform, dispose: () => bitmap.close() };
  }
  return {
    input: canvas,
    transform,
    dispose: () => {
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}

async function decodeDrawable(source, fetchImpl = fetch) {
  if (source == null) {
    throw new Error('Image source cannot be null or undefined.');
  }
  if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) {
    return { drawable: source, width: source.width, height: source.height, dispose: () => {} };
  }
  if (
    (typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement) ||
    (typeof OffscreenCanvas !== 'undefined' && source instanceof OffscreenCanvas)
  ) {
    return { drawable: source, width: source.width, height: source.height, dispose: () => {} };
  }
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    if (!source.complete || !source.naturalWidth) {
      await source.decode();
    }
    return {
      drawable: source,
      width: source.naturalWidth || source.width,
      height: source.naturalHeight || source.height,
      dispose: () => {},
    };
  }
  if (source instanceof ArrayBuffer || ArrayBuffer.isView(source)) {
    return decodeDrawable(new Blob([source]), fetchImpl);
  }
  if (
    (typeof Blob !== 'undefined' && source instanceof Blob) ||
    (typeof ImageData !== 'undefined' && source instanceof ImageData)
  ) {
    const bitmap = await createImageBitmap(source);
    return {
      drawable: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      dispose: () => bitmap.close(),
    };
  }
  if (typeof source === 'string') {
    const trimmed = source.trim();
    if (!trimmed) throw new Error('Image URL or data URI cannot be empty.');
    const response = await fetchImpl(trimmed);
    if (!response.ok) {
      throw new Error(`Failed to fetch image "${trimmed}": HTTP ${response.status}`);
    }
    return decodeDrawable(await response.blob(), fetchImpl);
  }

  throw new Error(
    'Unsupported image source. Expected Blob, File, ImageBitmap, ImageData, Canvas, HTMLImageElement, ArrayBuffer, TypedArray, or URL/data URI.'
  );
}

function replicateBorders(ctx, pad, w, h) {
  const rx = pad + w - 1;
  const by = pad + h - 1;
  ctx.drawImage(ctx.canvas, pad, pad, w, 1, pad, 0, w, pad);
  ctx.drawImage(ctx.canvas, pad, by, w, 1, pad, pad + h, w, pad);
  ctx.drawImage(ctx.canvas, pad, pad, 1, h, 0, pad, pad, h);
  ctx.drawImage(ctx.canvas, rx, pad, 1, h, pad + w, pad, pad, h);
  ctx.drawImage(ctx.canvas, pad, pad, 1, 1, 0, 0, pad, pad);
  ctx.drawImage(ctx.canvas, rx, pad, 1, 1, pad + w, 0, pad, pad);
  ctx.drawImage(ctx.canvas, pad, by, 1, 1, 0, pad + h, pad, pad);
  ctx.drawImage(ctx.canvas, rx, by, 1, 1, pad + w, pad + h, pad, pad);
}

export async function prepareImageForOcr(source, options = {}, fetchImpl = fetch) {
  const opts = { ...DEFAULT_PREPROCESS_OPTIONS, ...options };
  const decoded = await decodeDrawable(source, fetchImpl);

  try {
    const origW = decoded.width;
    const origH = decoded.height;
    if (!origW || !origH) throw new Error('Image has invalid zero dimensions.');

    const maxSide = Math.max(origW, origH);
    let scale = 1;
    if (opts.upscaleSmallImages && maxSide < opts.minTargetSide) {
      scale = Math.min(3, opts.minTargetSide / maxSide);
    } else if (maxSide > opts.maxSideDimension) {
      scale = opts.maxSideDimension / maxSide;
    }

    const scaledW = Math.max(1, Math.round(origW * scale));
    const scaledH = Math.max(1, Math.round(origH * scale));
    const pad = opts.autoPad ? Math.max(0, Math.round(opts.paddingPx)) : 0;
    const width = scaledW + pad * 2;
    const height = scaledH + pad * 2;

    const { canvas, isOffscreen } = createCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Failed to create 2D canvas context for OCR preprocessing.');

    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded.drawable, pad, pad, scaledW, scaledH);
    if (pad > 0) replicateBorders(ctx, pad, scaledW, scaledH);
    decoded.dispose();

    return finalizeCanvasOutput(canvas, isOffscreen, {
      originalWidth: origW,
      originalHeight: origH,
      preWidth: width,
      preHeight: height,
      scaleX: scaledW / origW,
      scaleY: scaledH / origH,
      offsetX: pad,
      offsetY: pad,
      rotation: 0,
    });
  } catch (err) {
    decoded.dispose();
    throw err;
  }
}

/**
 * Produces a rotated copy (90, 180, or 270 degrees clockwise) of an already
 * prepared OCR input so rotated/upside-down images can be re-read upright.
 */
export function rotatePreparedInput(prepared, angleDeg) {
  const angle = ((angleDeg % 360) + 360) % 360;
  if (angle === 0) return prepared;

  const { preWidth, preHeight } = prepared.transform;
  const swap = angle === 90 || angle === 270;
  const dstW = swap ? preHeight : preWidth;
  const dstH = swap ? preWidth : preHeight;

  const { canvas, isOffscreen } = createCanvas(dstW, dstH);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Failed to create 2D canvas context for rotation.');

  ctx.translate(dstW / 2, dstH / 2);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.drawImage(prepared.input, -preWidth / 2, -preHeight / 2);

  return finalizeCanvasOutput(canvas, isOffscreen, {
    ...prepared.transform,
    rotation: angle,
  });
}

export function unmapPolygon(poly, transform) {
  if (!Array.isArray(poly)) return [];
  const {
    originalWidth,
    originalHeight,
    preWidth,
    preHeight,
    scaleX,
    scaleY,
    offsetX,
    offsetY,
    rotation = 0,
  } = transform;

  return poly.map(([rx, ry]) => {
    let px = rx;
    let py = ry;
    if (rotation === 90) {
      px = ry;
      py = preHeight - rx;
    } else if (rotation === 180) {
      px = preWidth - rx;
      py = preHeight - ry;
    } else if (rotation === 270) {
      px = preWidth - ry;
      py = rx;
    }
    return [
      clamp(Math.round((px - offsetX) / scaleX), 0, originalWidth),
      clamp(Math.round((py - offsetY) / scaleY), 0, originalHeight),
    ];
  });
}
