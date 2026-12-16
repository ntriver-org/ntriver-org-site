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

const OCR_CHAR_CANDIDATES = {
  O: ['0'],
  o: ['0'],
  D: ['0'],
  Q: ['0'],
  C: ['0', '6'],
  I: ['1', '7'],
  l: ['1', '7'],
  i: ['1'],
  '|': ['1'],
  '!': ['1'],
  Z: ['2'],
  z: ['2'],
  A: ['4'],
  S: ['5', '8'],
  s: ['5', '8'],
  G: ['6', '9'],
  b: ['6'],
  T: ['7'],
  B: ['8', '3'],
  g: ['9', '8'],
  q: ['9'],
};

function normalizeUnicodeDigits(text) {
  return String(text || '').replace(/[\uFF10-\uFF19]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

const SHORT_TOKEN_CHAR_MAP = {
  O: '0',
  o: '0',
  D: '0',
  Q: '0',
  I: '1',
  l: '1',
  i: '1',
  '|': '1',
  '!': '1',
  Z: '2',
  z: '2',
  S: '5',
  s: '5',
  B: '8',
};

function buildDigitVariants(rawToken) {
  if (/^\d+$/.test(rawToken)) return [rawToken];

  if (rawToken.length >= 50) {
    let digitCount = 0;
    let mapped = '';
    for (const ch of rawToken) {
      if (ch >= '0' && ch <= '9') {
        digitCount += 1;
        mapped += ch;
      } else if (OCR_CHAR_CANDIDATES[ch]) {
        mapped += OCR_CHAR_CANDIDATES[ch][0];
      } else {
        return null;
      }
    }
    return digitCount >= Math.floor(rawToken.length * 0.7) ? [mapped] : null;
  }

  if (rawToken.length >= 2 && rawToken.length <= 4) {
    let digitCount = 0;
    let mapped = '';
    for (const ch of rawToken) {
      if (ch >= '0' && ch <= '9') {
        digitCount += 1;
        mapped += ch;
      } else if (SHORT_TOKEN_CHAR_MAP[ch]) {
        mapped += SHORT_TOKEN_CHAR_MAP[ch];
      } else {
        return null;
      }
    }
    return digitCount >= rawToken.length - 1 ? [mapped] : null;
  }

  if (rawToken.length < 5 || rawToken.length > 7) return null;

  let digitCount = 0;
  const slots = [];
  for (const ch of rawToken) {
    if (ch >= '0' && ch <= '9') {
      digitCount += 1;
      slots.push([ch]);
    } else if (OCR_CHAR_CANDIDATES[ch]) {
      slots.push(OCR_CHAR_CANDIDATES[ch]);
    } else {
      return null;
    }
  }
  if (digitCount < Math.max(4, rawToken.length - 2)) return null;

  let variants = [''];
  for (const choices of slots) {
    const next = [];
    for (const prefix of variants) {
      for (const ch of choices) {
        next.push(prefix + ch);
        if (next.length >= 16) break;
      }
      if (next.length >= 16) break;
    }
    variants = next;
  }
  return variants;
}

function tokenizeOcrSegment(segment) {
  const rawTokens = normalizeUnicodeDigits(segment).match(/[0-9A-Za-z|!]+/g);
  if (!rawTokens) return [];

  const tokens = [];
  for (const raw of rawTokens) {
    const variants = buildDigitVariants(raw);
    if (variants && variants.length > 0) {
      tokens.push({ primary: variants[0], variants });
    }
  }
  return tokens;
}

function stripPrefixedIndexDigits(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i].primary;
    const next = tokens[i + 1]?.primary;
    if (tok.length === 1 && tok >= '1' && tok <= '9' && next && next.length >= 2 && next.length <= 7) {
      continue;
    }
    out.push(tokens[i]);
  }
  return out;
}

function stripStandaloneIndexDigits(tokens) {
  return tokens.filter((tok) => !(tok.primary.length === 1 && tok.primary >= '1' && tok.primary <= '9'));
}

function findMatchingBlockVariant(token, expectedLength) {
  for (const variant of token.variants) {
    if (variant.length !== expectedLength) continue;
    if (computeBlockCheckDigit(variant) === variant.charCodeAt(expectedLength - 1) - 48) {
      return variant;
    }
  }
  return null;
}

function findIidInTokens(tokens) {
  for (let start = 0; start < tokens.length; start += 1) {
    const first = tokens[start].primary;
    if (first.length >= 50) {
      const match = findValidIidInLongRun(first);
      if (match) return match;
      continue;
    }
    let acc = first;
    for (let end = start + 1; end < tokens.length && acc.length < 63; end += 1) {
      const next = tokens[end].primary;
      if (next.length >= 50) break;
      acc += next;
      if (VALID_IID_LENGTHS.includes(acc.length) && isValidCleanIid(acc)) return acc;
    }
  }
  return null;
}

function matchUniformBlockWindow(windowTokens, blockSize, allowTrailingShortBlock) {
  const resolved = [];

  for (let i = 0; i < 9; i += 1) {
    const tok = windowTokens[i];
    const valid = findMatchingBlockVariant(tok, blockSize);
    if (valid) {
      resolved.push(valid);
      continue;
    }
    if (allowTrailingShortBlock && i === 8 && tok.primary.length === blockSize - 1) {
      resolved.push(`${tok.primary}${computeBlockCheckDigit(`${tok.primary}0`)}`);
      continue;
    }
    return null;
  }

  const candidate = resolved.join('');
  return isValidCleanIid(candidate) ? candidate : null;
}

function matchFiftyDigitWindow(windowTokens) {
  const resolved = [];
  for (let i = 0; i < 8; i += 1) {
    const valid = findMatchingBlockVariant(windowTokens[i], 6);
    if (!valid) return null;
    resolved.push(valid);
  }
  const tail = findMatchingBlockVariant(windowTokens[8], 2);
  if (!tail) return null;
  resolved.push(tail);
  const candidate = resolved.join('');
  return isValidCleanIid(candidate) ? candidate : null;
}

function expandMergedBlockTokens(tokens, blockSize) {
  const out = [];
  let expanded = false;
  for (const tok of tokens) {
    const p = tok.primary;
    if (/^\d+$/.test(p) && p.length > blockSize && p.length <= blockSize * 9 && p.length % blockSize === 0) {
      expanded = true;
      for (let i = 0; i < p.length; i += blockSize) {
        const chunk = p.slice(i, i + blockSize);
        out.push({ primary: chunk, variants: [chunk] });
      }
    } else {
      out.push(tok);
    }
  }
  return expanded ? out : null;
}

function scanBlockedWindows(tokens, allowTrailingShortBlock) {
  for (let start = 0; start <= tokens.length - 9; start += 1) {
    const win = tokens.slice(start, start + 9);
    const match63 = matchUniformBlockWindow(win, 7, allowTrailingShortBlock);
    if (match63) return match63;
    const match54 = matchUniformBlockWindow(win, 6, allowTrailingShortBlock);
    if (match54) return match54;
    if (!allowTrailingShortBlock) {
      const match50 = matchFiftyDigitWindow(win);
      if (match50) return match50;
    }
  }
  return null;
}

function findBlockedIid(tokens) {
  const candidateLists = [tokens];
  const expanded7 = expandMergedBlockTokens(tokens, 7);
  if (expanded7) candidateLists.push(expanded7);
  const expanded6 = expandMergedBlockTokens(tokens, 6);
  if (expanded6) candidateLists.push(expanded6);

  for (const list of candidateLists) {
    const exact = scanBlockedWindows(list, false);
    if (exact) return exact;
  }

  // Fallback: recover the final edge block (block 9) if OCR dropped its trailing check digit
  // and all 8 preceding blocks pass Mod-7 at full block width.
  for (const list of candidateLists) {
    const repaired = scanBlockedWindows(list, true);
    if (repaired) return repaired;
  }

  return null;
}

function findSegmentedBlocksInDigitStream(digits, blockSize, maxSkips = 3) {
  function search(pos, blocks, skipsLeft) {
    if (blocks.length === 9) {
      const candidate = blocks.join('');
      return isValidCleanIid(candidate) ? candidate : null;
    }
    if (pos + blockSize > digits.length) return null;

    const chunk = digits.slice(pos, pos + blockSize);
    if (computeBlockCheckDigit(chunk) === chunk.charCodeAt(blockSize - 1) - 48) {
      const found = search(pos + blockSize, [...blocks, chunk], skipsLeft);
      if (found) return found;
    }

    if (blocks.length > 0 && skipsLeft > 0) {
      return search(pos + 1, blocks, skipsLeft - 1);
    }
    return null;
  }

  for (let start = 0; start <= digits.length - blockSize * 9; start += 1) {
    const chunk = digits.slice(start, start + blockSize);
    if (computeBlockCheckDigit(chunk) !== chunk.charCodeAt(blockSize - 1) - 48) continue;
    const found = search(start + blockSize, [chunk], maxSkips);
    if (found) return found;
  }
  return null;
}

function findLineMatch(lineTokens) {
  const unprefixed = stripPrefixedIndexDigits(lineTokens);
  const lineDigits = lineTokens.map((t) => t.primary).join('');
  const unprefixedDigits = unprefixed.map((t) => t.primary).join('');
  return (
    findBlockedIid(lineTokens) ||
    findBlockedIid(unprefixed) ||
    findIidInTokens(lineTokens) ||
    findIidInTokens(unprefixed) ||
    findSegmentedBlocksInDigitStream(lineDigits, 7) ||
    findSegmentedBlocksInDigitStream(unprefixedDigits, 7) ||
    findSegmentedBlocksInDigitStream(lineDigits, 6) ||
    findSegmentedBlocksInDigitStream(unprefixedDigits, 6)
  );
}

/**
 * Extracts and validates the first Mod-7 valid IID (50, 54, or 63 digits) from OCR text:
 * 1. Line-by-line scan (prevents adjacent rows from bleeding together).
 * 2. Cross-line 9-block layout ([7x9], [6x9], [6x8+2]), including with standalone 1-9 labels stripped.
 * 3. Cross-line token merge fallback.
 */
export function extractValidIidFromText(text) {
  if (!text || typeof text !== 'string') return null;

  for (const line of text.split(/\r?\n/)) {
    const match = findLineMatch(tokenizeOcrSegment(line));
    if (match) return match;
  }

  const allTokens = tokenizeOcrSegment(text);
  const unprefixed = stripPrefixedIndexDigits(allTokens);
  const noIndexLabels = stripStandaloneIndexDigits(allTokens);
  const noIndexDigits = noIndexLabels.map((t) => t.primary).join('');

  return (
    findBlockedIid(allTokens) ||
    findBlockedIid(unprefixed) ||
    findBlockedIid(noIndexLabels) ||
    findIidInTokens(allTokens) ||
    findIidInTokens(unprefixed) ||
    findIidInTokens(noIndexLabels) ||
    findSegmentedBlocksInDigitStream(noIndexDigits, 7) ||
    findSegmentedBlocksInDigitStream(noIndexDigits, 6)
  );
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
