import {
  DEFAULT_MODEL_BASE_URL,
  DEFAULT_OCR_RUNTIME_PARAMS,
  DEFAULT_ORT_WASM_PATHS,
  DEFAULT_PREPROCESS_OPTIONS,
  PP_OCRV6_SMALL_MODELS,
} from './constants.js';
import { prepareImageForOcr, rotatePreparedInput } from './image.js';
import { formatOcrResult, getBoundingBox, groupItemsIntoLines } from './postprocess.js';

const MODEL_CACHE_NAME = 'paddleocr-models-v1';

function createCachedFetch(baseFetch = fetch) {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input?.url || '';
    const isModelRequest = url.includes('.ocrdata') || url.includes('.tar');
    if (!isModelRequest || typeof caches === 'undefined') {
      return baseFetch(input, init);
    }
    try {
      const cache = await caches.open(MODEL_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached) return cached;
      const response = await baseFetch(input, init);
      if (response.ok) await cache.put(url, response.clone()).catch(() => {});
      return response;
    } catch {
      return baseFetch(input, init);
    }
  };
}

function resolveAsset(explicitAsset, modelName, defaultModel, modelBaseUrl, useBuiltinCdnModels) {
  if (explicitAsset) return explicitAsset;
  if (!useBuiltinCdnModels && modelName === defaultModel.modelName) {
    const base = String(modelBaseUrl || DEFAULT_MODEL_BASE_URL).replace(/\/+$/, '');
    return { url: `${base}/${defaultModel.fileName}` };
  }
  return undefined;
}

export function buildSdkCreateOptions(options = {}) {
  const {
    modelBaseUrl = DEFAULT_MODEL_BASE_URL,
    useBuiltinCdnModels = false,
    preprocess: _preprocess,
    postprocess: _postprocess,
    runtimeParams,
    ortOptions: userOrtOptions,
    ...rest
  } = options;

  const textDetectionModelName =
    rest.textDetectionModelName || PP_OCRV6_SMALL_MODELS.detection.modelName;
  const textRecognitionModelName =
    rest.textRecognitionModelName || PP_OCRV6_SMALL_MODELS.recognition.modelName;

  const textDetectionModelAsset = resolveAsset(
    rest.textDetectionModelAsset,
    textDetectionModelName,
    PP_OCRV6_SMALL_MODELS.detection,
    modelBaseUrl,
    useBuiltinCdnModels
  );
  const textRecognitionModelAsset = resolveAsset(
    rest.textRecognitionModelAsset,
    textRecognitionModelName,
    PP_OCRV6_SMALL_MODELS.recognition,
    modelBaseUrl,
    useBuiltinCdnModels
  );

  const worker = Boolean(rest.worker);
  const ortOptions = {
    backend: 'auto',
    simd: true,
    wasmPaths: worker ? DEFAULT_ORT_WASM_PATHS.worker : DEFAULT_ORT_WASM_PATHS.main,
    ...userOrtOptions,
  };

  return {
    ...DEFAULT_OCR_RUNTIME_PARAMS,
    ...runtimeParams,
    ...rest,
    textDetectionModelName,
    textRecognitionModelName,
    ...(textDetectionModelAsset ? { textDetectionModelAsset } : {}),
    ...(textRecognitionModelAsset ? { textRecognitionModelAsset } : {}),
    textDetectionBatchSize: rest.textDetectionBatchSize ?? 1,
    textRecognitionBatchSize: rest.textRecognitionBatchSize ?? 6,
    worker: rest.worker ?? false,
    ortOptions,
    ...(!worker ? { fetch: createCachedFetch(rest.fetch || fetch) } : {}),
    initialize: true,
  };
}

function getOrientationCandidates(rawResult) {
  const items = Array.isArray(rawResult?.items) ? rawResult.items : [];
  if (items.length === 0) return [];

  let verticalWeight = 0;
  let horizontalWeight = 0;

  for (const item of items) {
    const text = typeof item.text === 'string' ? item.text.trim() : '';
    const box = getBoundingBox(item.poly);
    const weight = Math.max(1, text.length);
    if (box.height > box.width * 1.3) verticalWeight += weight;
    else if (box.width > box.height * 1.3) horizontalWeight += weight;
  }

  const charScore = scoreRawResult(rawResult);

  if (verticalWeight > horizontalWeight) {
    // High char-weighted score on vertical boxes suggests 90° CW (270° fixes it);
    // lower score suggests 90° CCW (90° fixes it). Keep the other as fallback if < 0.85.
    return charScore >= 0.82 ? [270, 90] : [90, 270];
  }

  if (items.length >= 2 && charScore < 0.72) {
    return [180];
  }

  return [];
}

function scoreRawResult(rawResult) {
  const items = Array.isArray(rawResult?.items) ? rawResult.items : [];
  let charWeightedScore = 0;
  let totalChars = 0;
  for (const item of items) {
    const len = typeof item.text === 'string' ? item.text.trim().length : 0;
    const score = Number.isFinite(item.score) ? item.score : 0;
    charWeightedScore += score * Math.max(1, len);
    totalChars += Math.max(1, len);
  }
  return totalChars > 0 ? charWeightedScore / totalChars : 0;
}

export class PaddleOcrClient {
  constructor(options = {}) {
    this.options = options;
    this.preprocessDefaults = { ...DEFAULT_PREPROCESS_OPTIONS, ...options.preprocess };
    this.runtimeDefaults = { ...DEFAULT_OCR_RUNTIME_PARAMS, ...options.runtimeParams };
    this.postprocessDefaults = { ...options.postprocess };
    this.ocr = null;
    this.initPromise = null;
    this.disposed = false;
  }

  async initialize() {
    if (typeof window === 'undefined' && typeof self === 'undefined') {
      throw new Error('PaddleOCR requires a browser or Web Worker environment.');
    }
    if (this.disposed) {
      throw new Error('PaddleOcrClient has been disposed. Create a new instance.');
    }
    if (this.ocr) return this.ocr.getInitializationSummary();

    if (!this.initPromise) {
      this.initPromise = (async () => {
        const { PaddleOCR } = await import('@paddleocr/paddleocr-js');
        const instance = await PaddleOCR.create(buildSdkCreateOptions(this.options));
        if (this.disposed) {
          await instance.dispose();
          throw new Error('PaddleOcrClient was disposed during initialization.');
        }
        this.ocr = instance;
        return instance.getInitializationSummary();
      })().catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    return this.initPromise;
  }

  async recognize(source, callOptions = {}) {
    const [result] = await this.recognizeBatch([source], callOptions);
    return result;
  }

  async recognizeBatch(sources, callOptions = {}) {
    if (!Array.isArray(sources)) throw new Error('recognizeBatch expects an array of image sources.');
    if (sources.length === 0) return [];

    await this.initialize();

    const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const preprocessOpts = { ...this.preprocessDefaults, ...callOptions.preprocess };
    const runtimeParams = { ...this.runtimeDefaults, ...callOptions.runtimeParams };
    const postprocessOpts = { ...this.postprocessDefaults, ...callOptions.postprocess };
    const fetchImpl = this.options.fetch || fetch;

    const preparedList = [];
    const rotatedEntries = [];
    try {
      for (const source of sources) {
        preparedList.push(await prepareImageForOcr(source, preprocessOpts, fetchImpl));
      }
      const rawResults = await this.ocr.predict(
        preparedList.map((entry) => entry.input),
        runtimeParams
      );

      const finalPairs = rawResults.map((raw, idx) => ({ raw, prepared: preparedList[idx] }));

      if (preprocessOpts.autoRotate) {
        for (let idx = 0; idx < finalPairs.length; idx += 1) {
          const candidates = getOrientationCandidates(finalPairs[idx].raw);
          if (candidates.length === 0) continue;

          const baseScore = scoreRawResult(finalPairs[idx].raw);
          const isVertical = candidates[0] !== 180;
          let best = finalPairs[idx];
          let bestScore = baseScore;

          for (const angle of candidates) {
            const rotated = rotatePreparedInput(preparedList[idx], angle);
            rotatedEntries.push(rotated);
            const [candidateRaw] = await this.ocr.predict([rotated.input], runtimeParams);
            const candidateScore = scoreRawResult(candidateRaw);

            const better = isVertical
              ? candidateScore >= Math.max(0.7, bestScore - 0.08)
              : candidateScore > bestScore + 0.08;
            if (better) {
              best = { raw: candidateRaw, prepared: rotated };
              bestScore = candidateScore;
              if (candidateScore >= 0.85) break;
            }
          }
          finalPairs[idx] = best;
        }
      }

      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startTime;

      return finalPairs.map(({ raw, prepared }) =>
        formatOcrResult(raw, prepared.transform, {
          ...postprocessOpts,
          totalWithPreprocessMs: elapsed,
        })
      );
    } finally {
      for (const entry of [...rotatedEntries, ...preparedList]) {
        try {
          entry.dispose();
        } catch {
          // Best-effort cleanup
        }
      }
    }
  }

  async dispose() {
    if (this.disposed) return;
    this.disposed = true;
    const current = this.ocr;
    this.ocr = null;
    this.initPromise = null;
    if (current) await current.dispose();
  }
}

export function createPaddleOcrClient(options = {}) {
  return new PaddleOcrClient(options);
}

let defaultClient = null;

export async function recognizeText(source, options = {}) {
  const { clientOptions, ...callOptions } = options;
  if (!defaultClient) defaultClient = createPaddleOcrClient(clientOptions);
  return defaultClient.recognize(source, callOptions);
}

export async function recognizeTextBatch(sources, options = {}) {
  const { clientOptions, ...callOptions } = options;
  if (!defaultClient) defaultClient = createPaddleOcrClient(clientOptions);
  return defaultClient.recognizeBatch(sources, callOptions);
}

export async function disposeDefaultPaddleOcrClient() {
  if (!defaultClient) return;
  const current = defaultClient;
  defaultClient = null;
  await current.dispose();
}

export {
  PP_OCRV6_SMALL_MODELS,
  DEFAULT_OCR_RUNTIME_PARAMS,
  DEFAULT_ORT_WASM_PATHS,
  DEFAULT_PREPROCESS_OPTIONS,
  groupItemsIntoLines,
};
