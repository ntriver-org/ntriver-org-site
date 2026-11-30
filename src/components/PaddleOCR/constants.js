export const DEFAULT_MODEL_BASE_URL = '/models/paddleocr';

export const PP_OCRV6_SMALL_MODELS = Object.freeze({
  detection: Object.freeze({
    modelName: 'PP-OCRv6_small_det',
    fileName: 'PP-OCRv6_small_det_onnx_infer.ocrdata',
  }),
  recognition: Object.freeze({
    modelName: 'PP-OCRv6_small_rec',
    fileName: 'PP-OCRv6_small_rec_onnx_infer.ocrdata',
  }),
});

export const DEFAULT_ORT_WASM_PATHS = Object.freeze({
  main: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/',
  worker: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.24.3/dist/',
});

export const DEFAULT_OCR_RUNTIME_PARAMS = Object.freeze({
  textDetLimitSideLen: 64,
  textDetLimitType: 'min',
  textDetMaxSideLimit: 4000,
  textDetThresh: 0.2,
  textDetBoxThresh: 0.45,
  textDetUnclipRatio: 1.5,
  textRecScoreThresh: 0.2,
});

export const DEFAULT_PREPROCESS_OPTIONS = Object.freeze({
  autoPad: true,
  autoRotate: true,
  paddingPx: 16,
  upscaleSmallImages: true,
  minTargetSide: 640,
  maxSideDimension: 3840,
});
