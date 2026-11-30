export const VALID_IID_LENGTHS = [50, 54, 63];

export const cleanDigits = (value) => String(value || '').replace(/\D/g, '');

export function splitIidBlocks(cleanIid) {
  if (cleanIid.length === 50) {
    const blocks = [];
    for (let i = 0; i < 48; i += 6) blocks.push(cleanIid.slice(i, i + 6));
    blocks.push(cleanIid.slice(48, 50));
    return blocks;
  }
  const size = cleanIid.length === 63 ? 7 : 6;
  const blocks = [];
  for (let i = 0; i < cleanIid.length; i += size) blocks.push(cleanIid.slice(i, i + size));
  return blocks;
}

function computeBlockCheckDigit(block, start = 0, end = block.length) {
  let sum = 0;
  for (let i = 0, limit = end - start - 1; i < limit; i += 1) {
    const d = block.charCodeAt(start + i) - 48;
    sum += i & 1 ? d * 2 : d;
  }
  return sum % 7;
}

export function isValidCleanIid(cleanIid) {
  const len = cleanIid.length;
  if (!VALID_IID_LENGTHS.includes(len) || /^0+$/.test(cleanIid)) return false;

  if (len === 50) {
    for (let s = 0; s < 48; s += 6) {
      if (computeBlockCheckDigit(cleanIid, s, s + 6) !== cleanIid.charCodeAt(s + 5) - 48) return false;
    }
    return computeBlockCheckDigit(cleanIid, 48, 50) === cleanIid.charCodeAt(49) - 48;
  }

  const size = len === 63 ? 7 : 6;
  for (let s = 0; s < len; s += size) {
    if (computeBlockCheckDigit(cleanIid, s, s + size) !== cleanIid.charCodeAt(s + size - 1) - 48) return false;
  }
  return true;
}

export function validateIid(rawIid) {
  const cleanIid = cleanDigits(rawIid);
  if (!cleanIid || /^0+$/.test(cleanIid)) {
    return { valid: false, message: 'Please enter a 50, 54, or 63-digit Installation ID, or paste/select an image.' };
  }
  if (!VALID_IID_LENGTHS.includes(cleanIid.length)) {
    return {
      valid: false,
      length: cleanIid.length,
      message: `You entered ${cleanIid.length} digits. This tool supports 50, 54, or 63-digit Installation IDs.`,
    };
  }

  const blocks = splitIidBlocks(cleanIid);
  const invalid = [];
  blocks.forEach((block, idx) => {
    const expected = computeBlockCheckDigit(block);
    const actual = Number(block[block.length - 1]);
    if (expected !== actual) invalid.push({ block: idx + 1, value: block, expected, actual });
  });

  if (invalid.length > 0) {
    const first = invalid[0];
    const message =
      invalid.length === 1
        ? `Invalid IID checksum in block ${first.block} (${first.value}: expected check digit ${first.expected}, got ${first.actual}).`
        : `Invalid IID checksum in blocks ${invalid.map((b) => b.block).join(', ')}.`;
    return { valid: false, cleanIid, message };
  }

  return { valid: true, cleanIid };
}

function findValidIidInLongRun(raw) {
  if (isValidCleanIid(raw)) return raw;
  for (let offset = 0; offset <= raw.length - 50; offset += 1) {
    for (const len of [63, 54, 50]) {
      if (offset + len <= raw.length) {
        const slice = raw.slice(offset, offset + len);
        if (isValidCleanIid(slice)) return slice;
      }
    }
  }
  return null;
}

function extractCleanTokens(segment) {
  const cleaned = segment.replace(/\b(?:step|group|box|part|block|row|line)\s*\d+\b\s*:?/gi, ' ');
  const tokens = cleaned.match(/\d+/g);
  if (!tokens) return [];

  const out = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    const next = tokens[i + 1];
    if (tok.length === 1 && tok >= '1' && tok <= '9' && next && next.length >= 2 && next.length <= 7) {
      continue;
    }
    out.push(tok);
  }
  return out;
}

function findIidInTokens(tokens) {
  for (let start = 0; start < tokens.length; start += 1) {
    const first = tokens[start];
    if (first.length >= 50) {
      const match = findValidIidInLongRun(first);
      if (match) return match;
      continue;
    }
    let acc = first;
    for (let end = start + 1; end < tokens.length && acc.length < 63; end += 1) {
      const next = tokens[end];
      if (next.length >= 50) break;
      acc += next;
      if (VALID_IID_LENGTHS.includes(acc.length) && isValidCleanIid(acc)) return acc;
    }
  }
  return null;
}

function findExactBlockedIid(tokens) {
  for (let start = 0; start <= tokens.length - 9; start += 1) {
    const firstLen = tokens[start].length;
    if (firstLen !== 6 && firstLen !== 7) continue;

    let same = true;
    for (let k = 1; k < 8; k += 1) {
      if (tokens[start + k].length !== firstLen) {
        same = false;
        break;
      }
    }
    if (!same) continue;

    const lastLen = tokens[start + 8].length;
    const validTail = firstLen === 7 ? lastLen === 7 : lastLen === 6 || lastLen === 2;
    if (!validTail) continue;

    const candidate = tokens.slice(start, start + 9).join('');
    if (isValidCleanIid(candidate)) return candidate;
  }
  return null;
}

// A numbered Installation ID layout can put all nine labels before their
// values (for example, a row of labels followed by a row of groups). Only
// discard single-digit tokens when the complete 1–9 label sequence is present.
function findNumberedSevenDigitIid(text) {
  const tokens = String(text).match(/\d+/g) || [];
  const labels = tokens.filter((token) => token.length === 1 && token >= '1' && token <= '9');
  if (labels.join('') !== '123456789') return null;

  const groups = tokens.filter((token) => !(token.length === 1 && token >= '1' && token <= '9'));
  for (let start = 0; start <= groups.length - 9; start += 1) {
    const candidateGroups = groups.slice(start, start + 9);
    if (!candidateGroups.every((group) => group.length === 7)) continue;
    const candidate = candidateGroups.join('');
    if (isValidCleanIid(candidate)) return candidate;
  }
  return null;
}

/**
 * Extracts and validates the first Mod-7 valid IID (50, 54, or 63 digits) from OCR text:
 * 1. Line-by-line scan (prevents adjacent rows from bleeding together).
 * 2. Cross-line exact 9-block layout ([7x9], [6x9], [6x8+2]).
 * 3. Cross-line token merge fallback.
 */
export function extractValidIidFromText(text) {
  if (!text || typeof text !== 'string') return null;

  for (const line of text.split(/\r?\n/)) {
    const match = findIidInTokens(extractCleanTokens(line));
    if (match) return match;
  }

  const allTokens = extractCleanTokens(text);
  return findExactBlockedIid(allTokens) || findNumberedSevenDigitIid(text) || findIidInTokens(allTokens);
}

export function parseIidToGroups(text) {
  const groups = Array(9).fill('');
  if (!text) return groups;

  const parts = String(text).trim().split(/[\s\-_,;]+/);
  if (parts.length === 9 && parts.every((p) => /^\d+$/.test(p))) {
    return parts.map((p) => p.slice(0, 7));
  }

  const clean = cleanDigits(text);
  if (clean.length === 50) {
    for (let i = 0; i < 8; i += 1) groups[i] = clean.slice(i * 6, (i + 1) * 6);
    groups[8] = clean.slice(48, 50);
    return groups;
  }

  const chunkSize = clean.length === 54 ? 6 : 7;
  for (let i = 0; i < 9; i += 1) {
    groups[i] = clean.slice(i * chunkSize, (i + 1) * chunkSize);
  }
  return groups;
}

export function splitCidIntoBlocks(cid) {
  const clean = cleanDigits(cid);
  const blocks = [];
  for (let i = 0; i < Math.ceil(clean.length / 6); i += 1) {
    blocks.push({ label: String.fromCharCode(65 + i), value: clean.slice(i * 6, (i + 1) * 6) });
  }
  return blocks;
}
