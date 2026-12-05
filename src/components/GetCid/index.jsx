import React, { useState, useRef, useEffect, useCallback } from 'react';
import Link from '@docusaurus/Link';
import useIsBrowser from '@docusaurus/useIsBrowser';
import styles from './styles.module.css';
import {
  cleanDigits,
  parseIidToGroups,
  splitCidIntoBlocks,
  validateIid,
} from './iid';
import {
  createImagePreview,
  extractIidFromImageFile,
  formatBytes,
  getImageFileFromClipboardData,
} from './imageOcr';
import { requestConfirmationId } from './cidApi';
import {
  AlertIcon,
  CheckIcon,
  ClearIcon,
  CopyIcon,
  ImageIcon,
  InfoIcon,
  KeyIcon,
  SpinnerIcon,
  UploadIcon,
} from './icons';

function MetadataRow({ label, children }) {
  return (
    <div className={styles.metaGridRow}>
      <span className={styles.metaLabel}>{label}</span>
      <span className={styles.metaColon}>:</span>
      <span className={styles.metaValueWrap}>{children}</span>
    </div>
  );
}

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
        {cidElement && <MetadataRow label="Confirmation ID">{cidElement}</MetadataRow>}
        {extraRows}
      </div>
    </div>
  );
}

export default function GetCid() {
  const isBrowser = useIsBrowser();
  const [groupedValues, setGroupedValues] = useState(Array(9).fill(''));
  const [selectedImage, setSelectedImage] = useState(null);
  const [isImagePreviewOpen, setIsImagePreviewOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [errorData, setErrorData] = useState(null);
  const [imageError, setImageError] = useState(null);
  const [validationError, setValidationError] = useState(null);
  const [copiedKey, setCopiedKey] = useState(null);
  const [gridLayout, setGridLayout] = useState(null);
  const [cidLayout, setCidLayout] = useState(null);

  const inputCardRef = useRef(null);
  const imagePreviewDialogRef = useRef(null);
  const digitMeasureRef = useRef(null);
  const groupInputRefs = useRef([]);
  const fileInputRef = useRef(null);
  const imageLoadIdRef = useRef(0);
  const previewUrlRef = useRef(null);
  const abortControllerRef = useRef(null);
  const copyTimeoutRef = useRef(null);
  const resultRef = useRef(null);

  const clearPreviewUrl = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      imageLoadIdRef.current += 1;
      clearPreviewUrl();
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (result || errorData) {
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [result, errorData]);

  useEffect(() => {
    const dialog = imagePreviewDialogRef.current;
    if (!dialog) return;
    if (isImagePreviewOpen && !dialog.open) dialog.showModal();
    if (!isImagePreviewOpen && dialog.open) dialog.close();
  }, [isImagePreviewOpen]);

  useEffect(() => {
    if (!isBrowser) return;
    const checkGridFit = () => {
      const cardEl = inputCardRef.current;
      const measureEl = digitMeasureRef.current;
      if (!cardEl || !measureEl) return;

      const cardStyle = window.getComputedStyle(cardEl);
      const pad = parseFloat(cardStyle.paddingLeft) + parseFloat(cardStyle.paddingRight);
      const available = cardEl.clientWidth - pad;
      const w7 = measureEl.getBoundingClientRect().width;
      const fullMin = (w7 + 16) * 9 + 100;
      const cidFourMin = ((w7 * 6) / 7 + 16) * 4 + 30;

      if (available >= fullMin) {
        setGridLayout('full');
        setCidLayout('full');
      } else {
        setGridLayout('compact');
        setCidLayout(available >= cidFourMin ? 'four' : 'two');
      }
    };

    let mounted = true;
    checkGridFit();
    let observer;
    if (typeof ResizeObserver !== 'undefined' && inputCardRef.current) {
      observer = new ResizeObserver(checkGridFit);
      observer.observe(inputCardRef.current);
    } else {
      window.addEventListener('resize', checkGridFit);
    }
    document.fonts?.ready?.then(() => mounted && checkGridFit());

    return () => {
      mounted = false;
      observer?.disconnect();
      if (!observer) window.removeEventListener('resize', checkGridFit);
    };
  }, [isBrowser]);

  useEffect(() => {
    if (!validationError) return;
    const timer = setTimeout(() => setValidationError(null), 4500);
    return () => clearTimeout(timer);
  }, [validationError]);

  const cleanIid = groupedValues.join('');

  const handleGroupChange = (index, value) => {
    const digits = cleanDigits(value);
    if (digits.length > 7) {
      setGroupedValues(parseIidToGroups(value));
      setErrorData(null);
      setValidationError(null);
      if (!selectedImage) setImageError(null);
      return;
    }
    const next = [...groupedValues];
    next[index] = digits;
    setGroupedValues(next);
    setErrorData(null);
    setValidationError(null);
    if (!selectedImage) setImageError(null);
    if (digits.length >= 7 && index < 8) {
      groupInputRefs.current[index + 1]?.focus();
      groupInputRefs.current[index + 1]?.select();
    }
  };

  const handleGroupKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !groupedValues[index] && index > 0) {
      e.preventDefault();
      groupInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && e.target.selectionStart === 0 && index > 0) {
      e.preventDefault();
      const prev = groupInputRefs.current[index - 1];
      if (prev) {
        const end = prev.value.length;
        prev.focus();
        prev.setSelectionRange(end, end);
      }
    } else if (e.key === 'ArrowRight' && e.target.selectionEnd === groupedValues[index].length && index < 8) {
      e.preventDefault();
      const next = groupInputRefs.current[index + 1];
      if (next) {
        next.focus();
        next.setSelectionRange(0, 0);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleGroupPaste = (index, e) => {
    if (getImageFileFromClipboardData(e.clipboardData)) return;
    const pasteText = e.clipboardData?.getData('text');
    if (!pasteText) return;
    const digits = cleanDigits(pasteText);
    if (digits.length > 7) {
      e.preventDefault();
      setGroupedValues(parseIidToGroups(pasteText));
      setErrorData(null);
      setValidationError(null);
    } else if (digits.length > 0) {
      e.preventDefault();
      const next = [...groupedValues];
      next[index] = digits.slice(0, 7);
      setGroupedValues(next);
      setErrorData(null);
      setValidationError(null);
      if (digits.length >= 6 && index < 8) {
        groupInputRefs.current[index + 1]?.focus();
      }
    }
  };

  const handleImageSelected = useCallback(
    async (file, fallbackName) => {
      if (!file || isLoading) return;
      const loadId = ++imageLoadIdRef.current;
      clearPreviewUrl();
      setSelectedImage(null);
      setGroupedValues(Array(9).fill(''));
      setIsProcessingImage(true);
      setImageError(null);
      setValidationError(null);
      setResult(null);
      setErrorData(null);

      try {
        const preview = await createImagePreview(file, fallbackName);
        if (loadId !== imageLoadIdRef.current) {
          URL.revokeObjectURL(preview.previewUrl);
          return;
        }
        clearPreviewUrl();
        previewUrlRef.current = preview.previewUrl;
        setSelectedImage(preview);

        const { iid } = await extractIidFromImageFile(file);
        if (loadId !== imageLoadIdRef.current) return;

        if (!iid) {
          setImageError('Could not extract a valid 50, 54, or 63-digit Installation ID from this image.');
          return;
        }

        setGroupedValues(parseIidToGroups(iid));
      } catch (err) {
        if (loadId !== imageLoadIdRef.current) return;
        setImageError(err?.message || 'Unable to extract Installation ID from the selected image.');
      } finally {
        if (loadId === imageLoadIdRef.current) setIsProcessingImage(false);
      }
    },
    [isLoading]
  );

  useEffect(() => {
    if (!isBrowser) return;
    const onPaste = (e) => {
      const el = document.activeElement;
      const isExternalEditable =
        el &&
        !inputCardRef.current?.contains(el) &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable);
      if (isExternalEditable) return;

      const file = getImageFileFromClipboardData(e.clipboardData);
      if (file) {
        e.preventDefault();
        handleImageSelected(file, 'Pasted screenshot');
      }
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [isBrowser, handleImageSelected]);

  const handleRemoveImage = () => {
    if (isLoading) return;
    imageLoadIdRef.current += 1;
    clearPreviewUrl();
    setSelectedImage(null);
    setIsImagePreviewOpen(false);
    setIsProcessingImage(false);
    setImageError(null);
    setValidationError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClear = () => {
    if (isLoading) return;
    const hadImage = Boolean(selectedImage);
    setResult(null);
    setErrorData(null);
    handleRemoveImage();
    setGroupedValues(Array(9).fill(''));
    if (!hadImage) groupInputRefs.current[0]?.focus();
  };

  const copyToClipboard = async (text, key) => {
    if (!isBrowser || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return;
    }
    if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
    setCopiedKey(key);
    copyTimeoutRef.current = setTimeout(() => {
      setCopiedKey(null);
      copyTimeoutRef.current = null;
    }, 2000);
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (isLoading || isProcessingImage) return;

    const validation = validateIid(cleanIid);
    if (!validation.valid) {
      setValidationError(validation.message);
      setResult(null);
      setErrorData(null);
      const targetIdx = !cleanIid ? 0 : groupedValues.findIndex((g) => !g || g.length < 6);
      groupInputRefs.current[targetIdx === -1 ? 8 : targetIdx]?.focus();
      return;
    }

    setValidationError(null);
    setIsLoading(true);
    setResult(null);
    setErrorData(null);

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 20000);

    try {
      const { ok, status, data } = await requestConfirmationId(validation.cleanIid, controller.signal);
      if (abortControllerRef.current !== controller) return;

      if (!ok || !data?.success) {
        setErrorData({
          errorCode: data?.errorCode || String(status),
          errorMessage:
            data?.errorMessage ||
            data?.error ||
            'Failed to generate Confirmation ID. Please check your Installation ID.',
          iid: data?.iid || validation.cleanIid,
          pid: data?.pid || null,
          productDescription: data?.productDescription || null,
        });
        return;
      }
      setResult(data);
    } catch (err) {
      if ((err.name === 'AbortError' && !timedOut) || abortControllerRef.current !== controller) return;
      console.error('CID Retrieval Error:', err);
      setErrorData({
        errorCode: err.name === 'AbortError' ? 'Timeout' : 'Network Error',
        errorMessage:
          err.name === 'AbortError'
            ? 'Request timed out while contacting activation service. Please try again.'
            : 'Unable to reach the activation service. Please check your connection or try again later.',
        iid: validation.cleanIid,
      });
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
      if (!e.currentTarget.contains(e.relatedTarget)) setIsDragging(false);
    },
    onDragEnd: () => setIsDragging(false),
    onDrop: (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      setIsDragging(false);
      const file = !isLoading && e.dataTransfer?.files?.[0];
      if (file) handleImageSelected(file, file.name);
    },
  };

  const hasImage = Boolean(selectedImage);
  const showClearButton = hasImage || cleanIid.length > 0;

  return (
    <div className={styles.container}>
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

        <div className={styles.cardHeader}>
          <KeyIcon size={20} className={styles.cardHeaderIcon} />
          <h2 className={styles.cardHeaderTitle}>CID Tool</h2>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className={styles.hiddenFileInput}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleImageSelected(file, file.name);
            e.target.value = '';
          }}
        />

        {!hasImage && (
          <button
            type="button"
            className={`${styles.dropzone} ${isDragging ? styles.dropzoneDragging : ''}`}
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoading || isProcessingImage}
            title="Select, drop, or paste an image containing the Installation ID"
          >
            <span className={styles.dropzoneLeft}>
              <ImageIcon size={18} className={styles.dropzoneIcon} />
              <span className={styles.dropzoneHint}>
                Drop an IID screenshot here, or press <kbd className={styles.dropzoneKbd}>Ctrl+V</kbd> to paste
              </span>
            </span>
            <span className={styles.dropzoneButton}>
              <UploadIcon size={14} />
              <span>{isProcessingImage ? 'Reading image...' : 'Select Image'}</span>
            </span>
          </button>
        )}

        {hasImage && (
          <div className={styles.imagePreviewCard}>
            <button
              type="button"
              className={styles.previewImageButton}
              onClick={() => setIsImagePreviewOpen(true)}
              aria-label={`View ${selectedImage.name} larger`}
              title="View image larger"
            >
              <span className={styles.previewThumbFrame}>
                <img
                  src={selectedImage.previewUrl}
                  alt=""
                  className={styles.previewThumb}
                />
              </span>
            </button>
            <div className={styles.previewDetails}>
              <div className={styles.previewFileName} title={selectedImage.name}>
                {selectedImage.name}
              </div>
              <div className={styles.previewMeta}>
                {selectedImage.width} &times; {selectedImage.height} &middot;{' '}
                {formatBytes(selectedImage.size)} &middot; {selectedImage.format}
              </div>
              {imageError && (
                <div className={styles.imageErrorInline} role="alert">
                  <AlertIcon size={14} />
                  <span>{imageError}</span>
                </div>
              )}
            </div>
            <div className={styles.previewActions}>
              <button
                type="button"
                className={`${styles.secondaryButton} ${styles.compactButton} ${styles.removeImageButton}`}
                onClick={handleRemoveImage}
                disabled={isLoading}
              >
                <ClearIcon />
                <span>{isProcessingImage ? 'Cancel' : 'Remove'}</span>
              </button>
            </div>
          </div>
        )}

        {selectedImage && (
          <dialog
            ref={imagePreviewDialogRef}
            className={styles.imagePreviewDialog}
            aria-label={`Image preview: ${selectedImage.name}`}
            onClose={() => setIsImagePreviewOpen(false)}
            onClick={(event) => {
              if (event.target === event.currentTarget) setIsImagePreviewOpen(false);
            }}
          >
            <div className={styles.imagePreviewDialogHeader}>
              <span className={styles.imagePreviewDialogTitle}>{selectedImage.name}</span>
              <button
                type="button"
                className={styles.imagePreviewCloseButton}
                onClick={() => setIsImagePreviewOpen(false)}
                autoFocus
              >
                <ClearIcon />
                <span>Close</span>
              </button>
            </div>
            <img
              src={selectedImage.previewUrl}
              alt={`Full preview of ${selectedImage.name}`}
              className={styles.imagePreviewLarge}
            />
          </dialog>
        )}

        {!hasImage && imageError && (
          <div className={styles.imageErrorBanner} role="alert">
            <AlertIcon size={15} />
            <span>{imageError}</span>
          </div>
        )}

        <div className={styles.inputSectionHeader}>
          {isProcessingImage && <SpinnerIcon size={16} className={styles.spinner} />}
          <span className={styles.inputSectionTitle}>
            {isProcessingImage
              ? 'Extracting Installation ID (IID) from image...'
              : 'Enter your Installation ID (IID)'}
          </span>
        </div>

        {(!hasImage || !isProcessingImage) && (
          <div className={styles.groupedGrid} data-layout={gridLayout || undefined}>
            {groupedValues.map((val, idx) => (
              <div key={idx} className={styles.groupItem}>
                <input
                  ref={(el) => (groupInputRefs.current[idx] = el)}
                  type="text"
                  inputMode="numeric"
                  maxLength={7}
                  className={styles.groupInput}
                  data-filled={val.length > 0 ? 'true' : undefined}
                  value={val}
                  placeholder={String(idx + 1)}
                  onChange={(e) => handleGroupChange(idx, e.target.value)}
                  onKeyDown={(e) => handleGroupKeyDown(idx, e)}
                  onPaste={(e) => handleGroupPaste(idx, e)}
                  aria-label={`Group ${idx + 1}`}
                />
              </div>
            ))}
          </div>
        )}

        <div className={styles.actionsBar}>
          <div
            className={styles.primaryButtonWrapper}
            onMouseLeave={() => validationError && setValidationError(null)}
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
                  <SpinnerIcon size={16} className={styles.spinner} />
                  <span>Retrieving CID...</span>
                </>
              ) : (
                <>
                  <KeyIcon size={16} />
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

      {errorData && (
        <div ref={resultRef} className={`${styles.card} ${styles.errorCard}`}>
          <div className={styles.errorBox}>
            <div className={styles.errorSectionHeader}>
              <AlertIcon size={16} className={styles.errorTitleIcon} />
              <h3 className={styles.errorSectionTitle}>Failed</h3>
            </div>
            {errorData.errorMessage && errorData.errorMessage !== 'N/A' && (
              <p className={styles.errorMessageText}>{errorData.errorMessage}</p>
            )}
          </div>

          <CidMetadataBox
            productDescription={errorData.productDescription}
            pid={errorData.pid}
            iid={errorData.iid}
            cidElement={<code className={styles.metaCode}>FAILED</code>}
            extraRows={
              <>
                {errorData.errorCode && errorData.errorCode !== 'N/A' && (
                  <MetadataRow label="Error Code">
                    <code className={styles.metaCode}>{errorData.errorCode}</code>
                  </MetadataRow>
                )}
                {errorData.errorMessage && errorData.errorMessage !== 'N/A' && (
                  <MetadataRow label="Error Detail">
                    <span className={styles.metaValue}>{errorData.errorMessage}</span>
                  </MetadataRow>
                )}
              </>
            }
          />

          <p className={styles.errorSubtext}>
            If you need assistance or want to report an issue, check the{' '}
            <Link to="/contact-us">Contact Us</Link> page.
          </p>
        </div>
      )}

      {result && result.success && (
        <div ref={resultRef} className={styles.card}>
          <div className={styles.cidBox}>
            <div className={styles.cidSectionHeader}>
              <CheckIcon size={16} className={styles.successTitleIcon} />
              <h3 className={styles.cidSectionTitle}>Confirmation ID (CID)</h3>
            </div>

            <div className={styles.cidGrid} data-layout={cidLayout || undefined}>
              {cidBlocks.map((block) => (
                <div key={block.label} className={styles.groupItem}>
                  <span className={styles.cidBlockLabel} aria-hidden="true">
                    {block.label}
                  </span>
                  <button
                    type="button"
                    className={`${styles.cidOutputBox} ${copiedKey === `block-${block.label}` ? styles.cidOutputBoxCopied : ''}`}
                    onClick={() => copyToClipboard(block.value, `block-${block.label}`)}
                    aria-label={`Block ${block.label}: ${block.value}`}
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
          </div>

          <div className={styles.copyCidActions}>
            <button
              type="button"
              className={styles.copyCidButton}
              onClick={() => copyToClipboard(continuousCid, 'cid')}
            >
              {copiedKey === 'cid' ? (
                <>
                  <CheckIcon size={15} />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <CopyIcon size={15} />
                  <span>Copy CID</span>
                </>
              )}
            </button>
          </div>

          {(result.productDescription || result.pid || result.iid || result.cid) && (
            <CidMetadataBox
              productDescription={result.productDescription}
              pid={result.pid}
              iid={result.iid}
              cidElement={
                result.cid ? (
                  <code className={styles.metaCode}>{dashedCid}</code>
                ) : null
              }
            />
          )}
        </div>
      )}
    </div>
  );
}
