import React, { useState, useRef, useEffect, useId, useCallback } from 'react';
import useIsBrowser from '@docusaurus/useIsBrowser';
import styles from './GetCid.module.css';

/* ── Icon helpers ─────────────────────────────────────────────────────────── */

function KeyIcon({ size = 18, className }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="7.5" cy="12" r="4.5" />
      <path d="M12 12h9" />
      <path d="M18 12v3" />
      <path d="M21 12v2" />
    </svg>
  );
}

function SpinnerIcon({ size = 18 }) {
  return (
    <svg className={styles.spinner} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" strokeDasharray="32" strokeDashoffset="10" />
    </svg>
  );
}

function CheckIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function CopyIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function AlertIcon({ size = 20, className }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  );
}

function ClearIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

function ImageIcon({ size = 14, className }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <polyline points="21 15 16 10 5 21" />
    </svg>
  );
}

function UploadIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

function InfoIcon({ size = 18, className }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  );
}

function SuccessBadgeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#28a745" stroke="#28a745" />
      <polyline points="9 12 11.5 14.5 16 9.5" stroke="#fff" />
    </svg>
  );
}

/* ── Helpers ──────────────────────────────────────────────────────────────── */

const VALID_IID_LENGTHS = [50, 54, 63];
const ACCEPTED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/bmp',
]);
const IMAGE_EXTENSION_REGEX = /\.(png|jpe?g|gif|webp|bmp|avif|heic|heif|tiff?|svg|ico)$/i;
const API_ENDPOINT = 'https://ntriver.org/api/get-cid';
const MAX_IMAGE_BASE64_CHARS = 9_500_000;
const MAX_IMAGE_DIMENSION = 2400;

function cleanDigits(value) {
  return String(value || '').replace(/\D/g, '');
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readBlobAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read the selected image.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to load image. Please try a PNG, JPEG, or WEBP file.'));
    img.src = src;
  });
}

function getBase64CharLength(dataUri) {
  const commaIdx = dataUri.indexOf(',');
  return commaIdx === -1 ? dataUri.length : dataUri.length - commaIdx - 1;
}

/**
 * Extracts the first image File from a ClipboardEvent's DataTransfer if present.
 */
function getImageFileFromClipboardData(clipboardData) {
  if (!clipboardData) return null;
  if (clipboardData.items) {
    for (const item of clipboardData.items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) return file;
      }
    }
  }
  if (clipboardData.files) {
    for (const file of clipboardData.files) {
      if (file.type.startsWith('image/') || IMAGE_EXTENSION_REGEX.test(file.name || '')) {
        return file;
      }
    }
  }
  return null;
}

/**
 * Normalizes a pasted or selected image file into a worker-compatible data URI.
 */
async function processImageFile(file, fallbackName = 'Clipboard image') {
  if (!file) {
    throw new Error('No image selected.');
  }

  const rawType = (file.type || '').toLowerCase();
  const normalizedMime = rawType === 'image/jpg' ? 'image/jpeg' : rawType;
  const looksLikeImage = normalizedMime.startsWith('image/') || IMAGE_EXTENSION_REGEX.test(file.name || '');

  if (!looksLikeImage) {
    throw new Error('Please choose a valid image file (PNG, JPEG, WEBP, GIF, or BMP).');
  }

  const objectUrl = URL.createObjectURL(file);
  let img;
  try {
    img = await loadImageElement(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  const width = img.naturalWidth;
  const height = img.naturalHeight;
  if (!width || !height) {
    throw new Error('Selected image appears empty or invalid.');
  }

  if (ACCEPTED_IMAGE_MIMES.has(normalizedMime)) {
    const rawDataUrl = (await readBlobAsDataUrl(file)).replace(/^data:image\/jpg;/i, 'data:image/jpeg;');
    if (getBase64CharLength(rawDataUrl) <= MAX_IMAGE_BASE64_CHARS) {
      return {
        dataUri: rawDataUrl,
        name: file.name || fallbackName,
        size: file.size || Math.round((getBase64CharLength(rawDataUrl) * 3) / 4),
        width,
        height,
        format: normalizedMime.replace('image/', '').toUpperCase(),
      };
    }
  }

  // Fallback: normalize unsupported formats or oversized images via canvas
  const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(width, height));
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to process image in this browser.');
  }
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  let dataUri = canvas.toDataURL('image/png');
  let format = 'PNG';

  if (getBase64CharLength(dataUri) > MAX_IMAGE_BASE64_CHARS) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    for (const quality of [0.92, 0.8, 0.68]) {
      const candidate = canvas.toDataURL('image/jpeg', quality);
      if (getBase64CharLength(candidate) <= MAX_IMAGE_BASE64_CHARS) {
        dataUri = candidate;
        format = 'JPEG';
        break;
      }
    }
  }

  const b64Len = getBase64CharLength(dataUri);
  if (b64Len > MAX_IMAGE_BASE64_CHARS) {
    throw new Error('Image is too large even after resizing. Please choose a smaller screenshot.');
  }

  return {
    dataUri,
    name: file.name || fallbackName,
    size: Math.round((b64Len * 3) / 4),
    width: targetWidth,
    height: targetHeight,
    format,
  };
}

/**
 * Splits raw IID string into 9 group chunks based on length or delimiters.
 */
function parseIidToGroups(text) {
  const groups = Array(9).fill('');
  if (!text) return groups;

  // Check if string is split by common delimiters into 9 parts
  const rawParts = String(text).trim().split(/[\s\-_,;]+/);
  if (rawParts.length === 9 && rawParts.every((p) => /^\d+$/.test(p))) {
    return rawParts.map((p) => p.slice(0, 7));
  }

  // Otherwise, split continuous digits based on detected length
  const clean = cleanDigits(text);

  // 50 digits: 8 groups of 6 digits + 1 group of 2 digits (e.g. Office XP / Windows XP)
  if (clean.length === 50) {
    for (let i = 0; i < 8; i++) {
      groups[i] = clean.slice(i * 6, (i + 1) * 6);
    }
    groups[8] = clean.slice(48, 50);
    return groups;
  }

  const chunkSize = clean.length === 54 ? 6 : 7;
  for (let i = 0; i < 9; i++) {
    const start = i * chunkSize;
    groups[i] = clean.slice(start, start + chunkSize);
  }
  return groups;
}

/**
 * Splits CID into blocks of 6 digits (A through H or A through G for legacy).
 */
function splitCidIntoBlocks(cid) {
  const clean = cleanDigits(cid);
  const labels = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const blockCount = Math.ceil(clean.length / 6);
  const blocks = [];
  for (let i = 0; i < blockCount; i++) {
    blocks.push({
      label: labels[i] || String.fromCharCode(65 + i),
      value: clean.slice(i * 6, (i + 1) * 6),
    });
  }
  return blocks;
}

function MetadataRow({ label, children }) {
  return (
    <div className={styles.metaGridRow}>
      <span className={styles.metaLabel}>{label}</span>
      <span className={styles.metaColon}>:</span>
      <span className={styles.metaValueWrap}>{children}</span>
    </div>
  );
}

/**
 * Shared metadata rows displayed in both error and success result cards.
 */
function CidMetadataBox({ productDescription, pid, iid, cidElement, extraRows }) {
  return (
    <div className={styles.metaBox}>
      <div className={styles.metaTable}>
        {productDescription && (
          <MetadataRow label="Product">
            <span className={styles.metaValue}>{productDescription}</span>
          </MetadataRow>
        )}
        {pid && (
          <MetadataRow label="Product ID">
            <code className={styles.metaCode}>{pid}</code>
          </MetadataRow>
        )}
        {iid && (
          <MetadataRow label="Installation ID">
            <code className={styles.metaCode}>{parseIidToGroups(iid).join('-')}</code>
          </MetadataRow>
        )}
        {cidElement && (
          <MetadataRow label="Confirmation ID">{cidElement}</MetadataRow>
        )}
        {extraRows}
      </div>
    </div>
  );
}

/* ── Main Component ───────────────────────────────────────────────────────── */

export default function GetCid() {
  const isBrowser = useIsBrowser();
  const [groupedValues, setGroupedValues] = useState(Array(9).fill(''));
  const [selectedImage, setSelectedImage] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [errorData, setErrorData] = useState(null);
  const [validationError, setValidationError] = useState(null);
  const [copiedKey, setCopiedKey] = useState(null);
  const [gridLayout, setGridLayout] = useState(null);
  const [cidLayout, setCidLayout] = useState(null);

  const groupIdPrefix = useId();
  const inputCardRef = useRef(null);
  const digitMeasureRef = useRef(null);
  const groupInputRefs = useRef([]);
  const fileInputRef = useRef(null);
  const imageLoadIdRef = useRef(0);
  const abortControllerRef = useRef(null);
  const copyTimeoutRef = useRef(null);
  const resultRef = useRef(null);

  useEffect(() => {
    return () => {
      imageLoadIdRef.current += 1;
      const activeController = abortControllerRef.current;
      abortControllerRef.current = null;
      activeController?.abort();
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (result || errorData) {
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [result, errorData]);

  // Switch IID (9 -> 3x3) and CID (8 -> 4x2, or 2x4 on tiny screens) based on digit fit
  useEffect(() => {
    if (!isBrowser) return;

    const checkGridFit = () => {
      const cardEl = inputCardRef.current;
      const measureEl = digitMeasureRef.current;
      if (!cardEl || !measureEl) return;

      const cardStyle = window.getComputedStyle(cardEl);
      const horizontalPadding =
        parseFloat(cardStyle.paddingLeft) + parseFloat(cardStyle.paddingRight);
      const availableGridWidth = cardEl.clientWidth - horizontalPadding;

      // Measured width + horizontal padding (8px) + border (2px) + 6px breathing room
      const sevenDigitWidth = measureEl.getBoundingClientRect().width;
      const fullMinWidth = (sevenDigitWidth + 16) * 9 + 8 * 8;
      const cidFourMinWidth = ((sevenDigitWidth * 6) / 7 + 16) * 4 + 3 * 10;

      if (availableGridWidth >= fullMinWidth) {
        setGridLayout('full');
        setCidLayout('full');
      } else {
        setGridLayout('compact');
        setCidLayout(availableGridWidth >= cidFourMinWidth ? 'four' : 'two');
      }
    };

    let isMounted = true;
    checkGridFit();

    let observer;
    if (typeof ResizeObserver !== 'undefined' && inputCardRef.current) {
      observer = new ResizeObserver(checkGridFit);
      observer.observe(inputCardRef.current);
    } else {
      window.addEventListener('resize', checkGridFit);
    }
    document.fonts?.ready?.then(() => {
      if (isMounted) checkGridFit();
    });

    return () => {
      isMounted = false;
      observer?.disconnect();
      if (!observer) {
        window.removeEventListener('resize', checkGridFit);
      }
    };
  }, [isBrowser]);

  // Auto-dismiss validation tooltip after 4.5 seconds
  useEffect(() => {
    if (validationError) {
      const timer = setTimeout(() => {
        setValidationError(null);
      }, 4500);
      return () => clearTimeout(timer);
    }
  }, [validationError]);

  const cleanIid = groupedValues.join('');
  const isValidLength = VALID_IID_LENGTHS.includes(cleanIid.length);

  // Handle typing inside any group input
  const handleGroupChange = (index, value) => {
    const digitsOnly = cleanDigits(value);

    // If pasted or typed more than 7 digits into one box, distribute across all 9 groups
    if (digitsOnly.length > 7) {
      setGroupedValues(parseIidToGroups(value));
      setErrorData(null);
      setValidationError(null);
      return;
    }

    const newGroups = [...groupedValues];
    newGroups[index] = digitsOnly;
    setGroupedValues(newGroups);
    setErrorData(null);
    setValidationError(null);

    // Auto-advance focus to next box when reaching 7 digits
    if (digitsOnly.length >= 7 && index < 8) {
      groupInputRefs.current[index + 1]?.focus();
      groupInputRefs.current[index + 1]?.select();
    }
  };

  // Handle backspace and arrow key navigation between group boxes
  const handleGroupKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !groupedValues[index] && index > 0) {
      e.preventDefault();
      groupInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && e.target.selectionStart === 0 && index > 0) {
      e.preventDefault();
      const prevInput = groupInputRefs.current[index - 1];
      if (prevInput) {
        const end = prevInput.value.length;
        prevInput.focus();
        prevInput.setSelectionRange(end, end);
      }
    } else if (e.key === 'ArrowRight' && e.target.selectionEnd === groupedValues[index].length && index < 8) {
      e.preventDefault();
      const nextInput = groupInputRefs.current[index + 1];
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(0, 0);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    }
  };

  // Handle paste directly into any group box
  const handleGroupPaste = (index, e) => {
    if (getImageFileFromClipboardData(e.clipboardData)) {
      // Let document paste handler load the pasted image
      return;
    }

    const pasteText = e.clipboardData?.getData('text');
    if (!pasteText) return;
    const digits = cleanDigits(pasteText);

    if (digits.length > 7) {
      // Full or multi-group IID pasted: populate all 9 groups
      e.preventDefault();
      setGroupedValues(parseIidToGroups(pasteText));
      setErrorData(null);
      setValidationError(null);
    } else if (digits.length > 0) {
      // Single group pasted
      e.preventDefault();
      const newGroups = [...groupedValues];
      newGroups[index] = digits.slice(0, 7);
      setGroupedValues(newGroups);
      setErrorData(null);
      setValidationError(null);
      if ((digits.length === 6 || digits.length >= 7) && index < 8) {
        groupInputRefs.current[index + 1]?.focus();
      }
    }
  };

  // Process a selected, dropped, or pasted image file
  const handleImageSelected = useCallback(async (file, fallbackName) => {
    if (!file || isLoading) return;
    const loadId = ++imageLoadIdRef.current;
    setIsProcessingImage(true);
    setValidationError(null);
    setResult(null);
    setErrorData(null);

    try {
      const processed = await processImageFile(file, fallbackName);
      if (loadId !== imageLoadIdRef.current) return;
      setSelectedImage(processed);
    } catch (err) {
      if (loadId !== imageLoadIdRef.current) return;
      setValidationError(err?.message || 'Unable to process the selected image.');
    } finally {
      if (loadId === imageLoadIdRef.current) {
        setIsProcessingImage(false);
      }
    }
  }, [isLoading]);

  // Listen for Ctrl+V image pastes anywhere on the page (except external inputs)
  useEffect(() => {
    if (!isBrowser) return;

    const handleDocumentPaste = (e) => {
      const activeEl = document.activeElement;
      const isInsideCard = inputCardRef.current?.contains(activeEl);
      const isExternalEditable =
        activeEl &&
        !isInsideCard &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          activeEl.isContentEditable);
      if (isExternalEditable) return;

      const imageFile = getImageFileFromClipboardData(e.clipboardData);
      if (imageFile) {
        e.preventDefault();
        handleImageSelected(imageFile, 'Pasted screenshot');
      }
    };

    document.addEventListener('paste', handleDocumentPaste);
    return () => document.removeEventListener('paste', handleDocumentPaste);
  }, [isBrowser, handleImageSelected]);

  const handleRemoveImage = () => {
    if (isLoading) return;
    imageLoadIdRef.current += 1;
    setSelectedImage(null);
    setIsProcessingImage(false);
    setValidationError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Clear inputs
  const handleClear = () => {
    if (isLoading) return;
    const hadImage = Boolean(selectedImage);
    setResult(null);
    setErrorData(null);
    setValidationError(null);
    handleRemoveImage();
    setGroupedValues(Array(9).fill(''));
    if (!hadImage) {
      groupInputRefs.current[0]?.focus();
    }
  };

  // Copy to clipboard helper
  const copyToClipboard = async (text, key) => {
    if (!isBrowser || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return;
    }

    if (copyTimeoutRef.current) {
      clearTimeout(copyTimeoutRef.current);
    }
    setCopiedKey(key);
    copyTimeoutRef.current = setTimeout(() => {
      setCopiedKey(null);
      copyTimeoutRef.current = null;
    }, 2000);
  };

  // Submit to API
  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (isLoading || isProcessingImage) return;

    const hasImage = Boolean(selectedImage?.dataUri);

    if (!hasImage) {
      if (!cleanIid || cleanIid.length === 0) {
        setValidationError('Please enter a 50, 54, or 63-digit Installation ID, or paste/select an image.');
        setResult(null);
        setErrorData(null);
        groupInputRefs.current[0]?.focus();
        return;
      }

      if (!isValidLength) {
        setValidationError(`You entered ${cleanIid.length} digits. This tool supports 50, 54, or 63-digit Installation IDs.`);
        setResult(null);
        setErrorData(null);
        const firstEmptyIndex = groupedValues.findIndex((g) => !g || g.length < 6);
        if (firstEmptyIndex !== -1) {
          groupInputRefs.current[firstEmptyIndex]?.focus();
        } else {
          groupInputRefs.current[8]?.focus();
        }
        return;
      }
    }

    setValidationError(null);
    setIsLoading(true);
    setResult(null);
    setErrorData(null);

    const requestBody = hasImage ? { image: selectedImage.dataUri } : { IID: cleanIid };
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, hasImage ? 45000 : 20000);

    const apiUrl =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
        ? API_ENDPOINT
        : '/api/get-cid';

    const fetchOptions = {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    };

    try {
      let response = await fetch(apiUrl, fetchOptions).catch(async (fetchErr) => {
        // Fallback to absolute URL if relative failed (e.g. static hosting)
        if (apiUrl !== API_ENDPOINT) {
          return await fetch(API_ENDPOINT, fetchOptions);
        }
        throw fetchErr;
      });

      const data = await response.json().catch(() => null);
      if (abortControllerRef.current !== controller) return;

      if (hasImage && data?.iid) {
        setGroupedValues(parseIidToGroups(data.iid));
      }

      if (!response.ok || !data?.success) {
        setErrorData({
          errorCode: data?.errorCode || String(response.status),
          errorMessage:
            data?.errorMessage ||
            data?.error ||
            (hasImage
              ? 'Failed to generate Confirmation ID from this image.'
              : 'Failed to generate Confirmation ID. Please check your Installation ID.'),
          iid: data?.iid || (!hasImage ? cleanIid : null),
          pid: data?.pid || null,
          productDescription: data?.productDescription || null,
        });
        return;
      }

      setResult(data);
    } catch (err) {
      if ((err.name === 'AbortError' && !timedOut) || abortControllerRef.current !== controller) {
        return;
      }
      console.error('CID Retrieval Error:', err);
      if (err.name === 'AbortError') {
        setErrorData({
          errorCode: 'Timeout',
          errorMessage: 'Request timed out while contacting activation service. Please try again.',
          iid: !hasImage ? cleanIid : null,
        });
      } else {
        setErrorData({
          errorCode: 'Network Error',
          errorMessage: 'Unable to reach the activation service. Please check your connection or try again later.',
          iid: !hasImage ? cleanIid : null,
        });
      }
    } finally {
      clearTimeout(timeoutId);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsLoading(false);
      }
    }
  };

  const cidBlocks = result?.cid ? splitCidIntoBlocks(result.cid) : [];
  const continuousCid = result?.cid ? cleanDigits(result.cid) : '';
  const dashedCid = cidBlocks.map((b) => b.value).join('-');

  const isFileDrag = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');

  const imageDragProps = {
    onDragEnter: (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      if (!isLoading) setIsDragging(true);
    },
    onDragOver: (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      if (!isLoading) setIsDragging(true);
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) {
        setIsDragging(false);
      }
    },
    onDragEnd: () => {
      setIsDragging(false);
    },
    onDrop: (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      setIsDragging(false);
      if (isLoading) return;
      const file = e.dataTransfer?.files?.[0];
      if (file) {
        handleImageSelected(file, file.name);
      }
    },
  };

  const hasImage = Boolean(selectedImage);
  const showClearButton = hasImage || cleanIid.length > 0;

  return (
    <div className={styles.container}>
      {/* ── Input Card ── */}
      <div
        ref={inputCardRef}
        className={`${styles.card} ${isDragging ? styles.cardDragging : ''}`}
        {...imageDragProps}
      >
        {isDragging && (
          <div className={styles.dragOverlay} aria-hidden="true">
            <div className={styles.dragOverlayContent}>
              <ImageIcon size={24} className={styles.dragOverlayIcon} />
              <span>Drop image to extract Installation ID</span>
            </div>
          </div>
        )}

        <span ref={digitMeasureRef} className={styles.digitMeasure} aria-hidden="true">
          8888888
        </span>
        <div className={styles.header}>
          <div className={styles.titleRow}>
            <KeyIcon size={24} className={styles.titleIcon} />
            <h2 className={styles.title}>CID Tool</h2>
          </div>

          <button
            type="button"
            className={`${styles.secondaryButton} ${styles.headerActionButton}`}
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoading || isProcessingImage}
            title="Select an image containing the Installation ID"
          >
            <UploadIcon size={14} />
            <span>{isProcessingImage ? 'Loading image...' : 'Select Image'}</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className={styles.hiddenFileInput}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              handleImageSelected(file, file.name);
            }
            e.target.value = '';
          }}
        />

        <div className={styles.inputSectionHeader}>
          <span className={styles.inputSectionTitle}>
            {hasImage
              ? 'Selected Installation ID (IID) image'
              : 'Enter your Installation ID (IID), or drop/paste an image'}
          </span>
        </div>

        {hasImage ? (
          <div className={styles.imagePreviewCard}>
            <div className={styles.previewThumbFrame}>
              <img
                src={selectedImage.dataUri}
                alt="Selected Installation ID image"
                className={styles.previewThumb}
              />
            </div>
            <div className={styles.previewDetails}>
              <div className={styles.previewFileName} title={selectedImage.name}>
                {selectedImage.name}
              </div>
              <div className={styles.previewMeta}>
                {selectedImage.width} &times; {selectedImage.height} &middot;{' '}
                {formatBytes(selectedImage.size)} &middot; {selectedImage.format}
              </div>
              <div className={styles.previewActions}>
                <button
                  type="button"
                  className={`${styles.secondaryButton} ${styles.compactButton} ${styles.removeImageButton}`}
                  onClick={handleRemoveImage}
                  disabled={isLoading}
                >
                  <ClearIcon />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* 9 Grouped Inputs */
          <div className={styles.groupedGrid} data-layout={gridLayout || undefined}>
            {groupedValues.map((val, idx) => (
              <div key={idx} className={styles.groupItem}>
                <label htmlFor={`${groupIdPrefix}-${idx}`} className={styles.groupLabel}>
                  {idx + 1}
                </label>
                <input
                  id={`${groupIdPrefix}-${idx}`}
                  ref={(el) => (groupInputRefs.current[idx] = el)}
                  type="text"
                  inputMode="numeric"
                  maxLength={7}
                  className={styles.groupInput}
                  value={val}
                  placeholder=""
                  onChange={(e) => handleGroupChange(idx, e.target.value)}
                  onKeyDown={(e) => handleGroupKeyDown(idx, e)}
                  onPaste={(e) => handleGroupPaste(idx, e)}
                  aria-label={`Group ${idx + 1}`}
                />
              </div>
            ))}
          </div>
        )}

        {/* Action Buttons */}
        <div className={styles.actionsBar}>
          <div
            className={styles.primaryButtonWrapper}
            onMouseLeave={() => {
              if (validationError) setValidationError(null);
            }}
          >
            {validationError && (
              <div className={styles.validationTooltip} role="alert">
                <AlertIcon size={14} className={styles.tooltipIcon} />
                <span>{validationError}</span>
                <div className={styles.tooltipArrow} />
              </div>
            )}
            <button
              type="button"
              className={styles.primaryButton}
              onClick={handleSubmit}
              disabled={isLoading || isProcessingImage}
            >
              {isLoading ? (
                <>
                  <SpinnerIcon size={16} />
                  <span>
                    {hasImage ? 'Reading image & retrieving CID...' : 'Retrieving CID...'}
                  </span>
                </>
              ) : (
                <>
                  <KeyIcon size={16} className={styles.buttonIcon} />
                  <span>Get Confirmation ID (CID)</span>
                </>
              )}
            </button>
          </div>

          {showClearButton && (
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={handleClear}
              disabled={isLoading}
              title="Clear input"
            >
              <ClearIcon />
              <span>Clear</span>
            </button>
          )}
        </div>

        <div className={styles.buttonNotice}>
          <InfoIcon size={13} className={styles.buttonNoticeIcon} />
          <span>Generating a CID consumes an activation slot.</span>
        </div>
      </div>

      <div ref={resultRef} />

      {/* ── Error Output ── */}
      {errorData && (
        <div className={`${styles.card} ${styles.errorCard}`}>
          <div className={styles.titleRow}>
            <AlertIcon className={styles.errorTitleIcon} />
            <h3 className={styles.title}>Failed!</h3>
          </div>

          <CidMetadataBox
            productDescription={errorData.productDescription}
            pid={errorData.pid}
            iid={errorData.iid}
            cidElement={<span className={styles.badgeFailed}>FAILED</span>}
            extraRows={
              <>
                {errorData.errorCode && errorData.errorCode !== 'N/A' && (
                  <MetadataRow label="Error Code">
                    <code className={styles.metaCode}>{errorData.errorCode}</code>
                  </MetadataRow>
                )}
                {errorData.errorMessage && errorData.errorMessage !== 'N/A' && (
                  <MetadataRow label="Error Detail">
                    <span className={styles.errorDetailValue}>{errorData.errorMessage}</span>
                  </MetadataRow>
                )}
              </>
            }
          />

          <p className={styles.errorSubtext}>
            If you need assistance or want to report an issue, reach out on{' '}
            <a href="https://discord.gg/476fzQ3mV3" target="_blank" rel="noopener noreferrer">
              Discord
            </a>.
          </p>
        </div>
      )}

      {/* ── Success Output ── */}
      {result && result.success && (
        <div className={`${styles.card} ${styles.successCard}`}>
          <div className={styles.successHeader}>
            <div className={styles.titleRow}>
              <SuccessBadgeIcon />
              <h3 className={styles.title}>Success!</h3>
            </div>
            <span className={styles.headerSeparator} aria-hidden="true">&middot;</span>
            <span className={styles.cidSectionTitle}>Confirmation ID (CID)</span>
          </div>

          <div className={styles.cidGrid} data-layout={cidLayout || undefined}>
            {cidBlocks.map((block) => (
              <div key={block.label} className={styles.groupItem}>
                <span className={styles.groupLabel}>{block.label}</span>
                <button
                  type="button"
                  className={`${styles.cidOutputBox} ${copiedKey === `block-${block.label}` ? styles.cidOutputBoxCopied : ''}`}
                  onClick={() => copyToClipboard(block.value, `block-${block.label}`)}
                  title={copiedKey === `block-${block.label}` ? 'Copied!' : `Click to copy block ${block.label} (${block.value})`}
                >
                  {copiedKey === `block-${block.label}` ? (
                    <span className={styles.copiedBadgeText}>Copied!</span>
                  ) : (
                    block.value
                  )}
                </button>
              </div>
            ))}
          </div>

          <div className={styles.copyCidContainer}>
            <button
              type="button"
              className={styles.copyCidButton}
              onClick={() => copyToClipboard(continuousCid, 'cid')}
            >
              {copiedKey === 'cid' ? (
                <>
                  <CheckIcon size={15} />
                  <span>CID Copied!</span>
                </>
              ) : (
                <>
                  <CopyIcon size={15} />
                  <span>Copy CID</span>
                </>
              )}
            </button>
          </div>

          {/* Metadata Box */}
          {(result.productDescription || result.pid || result.iid || result.cid) && (
            <CidMetadataBox
              productDescription={result.productDescription}
              pid={result.pid}
              iid={result.iid}
              cidElement={
                result.cid ? (
                  <code className={`${styles.metaCode} ${styles.metaCodeSuccess}`}>
                    {dashedCid}
                  </code>
                ) : null
              }
            />
          )}
        </div>
      )}
    </div>
  );
}
