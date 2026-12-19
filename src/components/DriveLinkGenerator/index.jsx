import React, { useState, useEffect, useRef } from 'react';
import useIsBrowser from '@docusaurus/useIsBrowser';
import { useLocation } from '@docusaurus/router';
import { useColorMode } from '@docusaurus/theme-common';
import styles from './styles.module.css';

/* ── Icon helpers ─────────────────────────────────────────────────────────── */

function SpinnerIcon() {
  return (
    <svg className={styles.spinner} width="20" height="20" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" strokeDasharray="32" strokeDashoffset="10" />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg className={styles.errorIcon} width="18" height="18" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  );
}

function FileIcon() {
  return (
    <svg className={styles.fileIcon} viewBox="0 0 24 24"
      fill="none" strokeWidth="1.75"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <polyline points="10 9 9 9 8 9" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="2.25"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg className={styles.expiryIcon} width="13" height="13" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

/* ── Utilities ────────────────────────────────────────────────────────────── */

function formatBytes(bytes) {
  if (typeof bytes !== 'number' || isNaN(bytes) || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(2)} ${units[i]}`;
}

const MONTHLY_ISO_RE = /[_-]updated[_-](?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[_-]\d{4}(?:[_.-]|$)/i;
const TURNSTILE_SITE_KEY = '0x4AAAAAAG4INEki3F4u3vWn';
const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let turnstilePromise = null;

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!turnstilePromise) {
    turnstilePromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = TURNSTILE_SCRIPT_SRC;
      script.async = true;
      script.onload = () => {
        if (window.turnstile) {
          resolve(window.turnstile);
        } else {
          script.remove();
          turnstilePromise = null;
          reject();
        }
      };
      script.onerror = () => {
        script.remove();
        turnstilePromise = null;
        reject();
      };
      document.head.appendChild(script);
    });
  }
  return turnstilePromise;
}

/* ── Component ────────────────────────────────────────────────────────────── */

export default function DriveLinkGenerator() {
  const isBrowser = useIsBrowser();
  const { search } = useLocation();
  const { colorMode } = useColorMode();
  const turnstileRef = useRef(null);

  const [outputUrl, setOutputUrl] = useState('');
  const [filename, setFilename] = useState('');
  const [fileDetails, setFileDetails] = useState(null);
  const [isChecking, setIsChecking] = useState(true);
  const [error, setError] = useState('');
  const [isConnectionError, setIsConnectionError] = useState(false);
  const [isVerified, setIsVerified] = useState(false);

  // Extract filename from URL query and reset state on navigation
  useEffect(() => {
    if (!isBrowser) return;

    const rawQuery = search.startsWith('?') ? search.slice(1) : search;
    const rawFilename = rawQuery.split(/[&=?#;]/)[0];
    let extractedFilename = rawFilename;
    try {
      extractedFilename = decodeURIComponent(rawFilename);
    } catch {
      // keep raw value if percent-encoding is malformed
    }

    if (!extractedFilename) {
      window.location.replace('/download-windows-office');
      return;
    }

    setFilename(extractedFilename);
    setOutputUrl('');
    setFileDetails(null);
    setError('');
    setIsConnectionError(false);
    setIsChecking(true);
    setIsVerified(false);
  }, [isBrowser, search]);

  // Render Turnstile (Managed) before requesting the download link
  useEffect(() => {
    if (!isBrowser || !filename || isVerified || error) return;

    let cancelled = false;
    let widgetId = null;

    loadTurnstile()
      .then((turnstile) => {
        if (cancelled || !turnstileRef.current) return;
        widgetId = turnstile.render(turnstileRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          action: 'drive_download',
          theme: colorMode === 'dark' ? 'dark' : 'light',
          callback: () => {
            if (!cancelled) setIsVerified(true);
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setError('Failed to load verification.');
          setIsConnectionError(true);
          setIsChecking(false);
        }
      });

    return () => {
      cancelled = true;
      if (widgetId !== null && window.turnstile) {
        window.turnstile.remove(widgetId);
      }
    };
  }, [isBrowser, filename, isVerified, error, colorMode]);

  // Fetch download link after Turnstile passes
  useEffect(() => {
    if (!isBrowser || !filename || !isVerified) return;

    setIsChecking(true);
    setError('');
    setIsConnectionError(false);

    const controller = new AbortController();

    const fetchLink = async () => {
      try {
        const response = await fetch(
          `https://ntriver.org/api/drive/generate-link?filename=${encodeURIComponent(filename)}`,
          {
            method: 'PUT',
            signal: controller.signal,
            headers: {
              'X-Original-Referrer':
                typeof document !== 'undefined' && document.referrer
                  ? document.referrer
                  : 'direct',
            },
          }
        );

        const data = await response.json().catch(() => null);

        if (response.status === 404 || (data && !data.success && data.error === 'File not found')) {
          setError('The requested file could not be found in our available downloads.');
          return;
        }

        if (!response.ok || !data?.success) {
          setError(data?.error || 'Failed to generate download link.');
          setIsConnectionError(true);
          return;
        }

        setOutputUrl(data.url);
        setFileDetails({ filename: data.filename, sha256: data.sha256, bytes: data.bytes });
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.error('Error generating link:', err);
          setError('Error connecting to link delivery service.');
          setIsConnectionError(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsChecking(false);
        }
      }
    };

    fetchLink();

    return () => controller.abort();
  }, [isBrowser, filename, isVerified]);

  /* ── SSR / Initial ── */
  if (!isBrowser) {
    return (
      <div className={styles.loadingBox}>
        <SpinnerIcon />
        <span>Loading...</span>
      </div>
    );
  }

  /* ── Turnstile ── */
  if (!isVerified && !error) {
    return (
      <div className={styles.container}>
        <div className={styles.card}>
          <div ref={turnstileRef} />
        </div>
      </div>
    );
  }

  /* ── Loading ── */
  if (isChecking) {
    return (
      <div className={styles.loadingBox}>
        <SpinnerIcon />
        <span>Preparing download link...</span>
      </div>
    );
  }

  /* ── Error ── */
  if (error) {
    const errorHeading = isConnectionError ? 'Unable to generate link' : 'File not found';
    const isMonthlyIso = !isConnectionError && MONTHLY_ISO_RE.test(filename);

    return (
      <div className={styles.errorBox}>
        <div className={styles.errorHeader}>
          <AlertIcon />
          <span className={styles.errorHeading}>{errorHeading}</span>
        </div>
        <p className={styles.errorMessage}>{error}</p>
        {filename && (
          <div className={styles.errorFileRow}>
            <span className={styles.errorFileLabel}>File</span>
            <span className={styles.errorFileColon}>:</span>
            <code className={styles.errorFileCode}>{filename}</code>
          </div>
        )}
        <p className={styles.errorSubtext}>
          {isConnectionError ? (
            <>
              Please report this issue on the <a href="/contact-us">Contact Us</a> page.
            </>
          ) : isMonthlyIso ? (
            <>
              Monthly ISOs are replaced each month, so older links stop working.
              <br />
              Check our <a href="/download-windows-office">download index</a> for the latest version.
            </>
          ) : (
            <>
              Please check the URL or browse our{' '}
              <a href="/download-windows-office">download index</a>.
            </>
          )}
        </p>
      </div>
    );
  }

  /* ── Success ── */
  const formattedSize = fileDetails?.bytes ? formatBytes(fileDetails.bytes) : '';

  return (
    <div className={styles.container}>
      {outputUrl && (
        <div className={styles.card}>
          <div className={styles.fileHeader}>
            <FileIcon />
            <div className={styles.fileNameWrapper}>
              <div className={styles.fileName}>{fileDetails?.filename || filename}</div>
            </div>
          </div>

          {(fileDetails?.bytes || fileDetails?.sha256) && (
            <div className={styles.metaBox}>
              <div className={styles.metaTable}>
                {fileDetails.bytes && (
                  <div className={styles.metaGridRow}>
                    <span className={styles.metaLabel}>File Size</span>
                    <span className={styles.metaColon}>:</span>
                    <span className={styles.metaValueWrap}>
                      <span className={styles.metaValue}>{formattedSize}</span>{' '}
                      <span className={styles.metaBytes}>
                        ({fileDetails.bytes.toLocaleString()} bytes)
                      </span>
                    </span>
                  </div>
                )}
                {fileDetails.sha256 && (
                  <div className={styles.metaGridRow}>
                    <span className={styles.metaLabel}>SHA-256</span>
                    <span className={styles.metaColon}>:</span>
                    <span className={styles.metaValueWrap}>
                      <code className={styles.metaCode}>{fileDetails.sha256}</code>
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className={styles.actionArea}>
            <a href={outputUrl} className={`download-button ${styles.downloadButton}`}>
              <DownloadIcon />
              Download {formattedSize ? `(${formattedSize})` : 'File'}
            </a>
            <div className={styles.expiryNotice}>
              <ClockIcon />
              <span>Download links are valid for 6 hours and may be IP-specific.</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
