import { unmapPolygon } from './image.js';

function makeBox(minX, minY, maxX, maxY) {
  if (!Number.isFinite(minX)) {
    return { x: 0, y: 0, width: 0, height: 0, minX: 0, minY: 0, maxX: 0, maxY: 0, cx: 0, cy: 0 };
  }
  const width = Math.max(0, maxX - minX);
  const height = Math.max(0, maxY - minY);
  return {
    x: minX,
    y: minY,
    width,
    height,
    minX,
    minY,
    maxX,
    maxY,
    cx: minX + width / 2,
    cy: minY + height / 2,
  };
}

export function getBoundingBox(poly) {
  if (!Array.isArray(poly) || poly.length === 0) return makeBox(Infinity, Infinity, -Infinity, -Infinity);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [rawX, rawY] of poly) {
    const x = Number(rawX) || 0;
    const y = Number(rawY) || 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return makeBox(minX, minY, maxX, maxY);
}

function mergeBoundingBoxes(boxes) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of boxes) {
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  return makeBox(minX, minY, maxX, maxY);
}

function isVerticalDominant(entries) {
  let horizontalWeight = 0;
  let verticalWeight = 0;
  for (const { bbox, text } of entries) {
    const w = bbox.width;
    const h = bbox.height;
    if (Math.max(w, h) < 1) continue;
    const weight = Math.max(1, text.length);
    if (h > w * 1.3) verticalWeight += weight;
    else if (w > h * 1.3) horizontalWeight += weight;
  }
  return verticalWeight > horizontalWeight;
}

function isSameVisualLine(group, box, vertical, threshold) {
  const minSpan = Math.max(1, Math.min(group.avgSpan, vertical ? box.width : box.height));
  const boxStart = vertical ? box.minX : box.minY;
  const boxEnd = vertical ? box.maxX : box.maxY;
  const boxCenter = vertical ? box.cx : box.cy;
  const overlap = Math.max(0, Math.min(group.maxCross, boxEnd) - Math.max(group.minCross, boxStart));
  return overlap / minSpan >= threshold || Math.abs(group.avgCenter - boxCenter) <= threshold * minSpan;
}

/**
 * Groups recognized items into visual reading-order lines.
 * Automatically adapts between horizontal lines (group by Y, sort left-to-right)
 * and vertical lines (group by X, sort top-to-bottom).
 */
export function groupItemsIntoLines(items, options = {}) {
  const minScore = typeof options.minScore === 'number' ? options.minScore : 0;
  const threshold = typeof options.lineOverlapThreshold === 'number' ? options.lineOverlapThreshold : 0.45;
  const wordSeparator = typeof options.wordSeparator === 'string' ? options.wordSeparator : ' ';

  const normalized = [];
  for (const item of items || []) {
    const text = typeof item.text === 'string' ? item.text.trim() : '';
    const score = Number.isFinite(item.score) ? item.score : 0;
    if (!text || score < minScore) continue;
    const poly = Array.isArray(item.poly) ? item.poly : [];
    normalized.push({ text, score, poly, bbox: item.bbox || getBoundingBox(poly) });
  }

  if (normalized.length === 0) {
    return { lines: [], items: [], text: '', confidence: 0 };
  }

  const vertical = isVerticalDominant(normalized);

  normalized.sort((a, b) =>
    vertical
      ? b.bbox.cx - a.bbox.cx || a.bbox.minY - b.bbox.minY
      : a.bbox.cy - b.bbox.cy || a.bbox.minX - b.bbox.minX
  );

  const groups = [];
  for (const entry of normalized) {
    const start = vertical ? entry.bbox.minX : entry.bbox.minY;
    const end = vertical ? entry.bbox.maxX : entry.bbox.maxY;
    const center = vertical ? entry.bbox.cx : entry.bbox.cy;
    const span = Math.max(1, vertical ? entry.bbox.width : entry.bbox.height);

    let target = null;
    for (let i = groups.length - 1; i >= 0; i -= 1) {
      if (isSameVisualLine(groups[i], entry.bbox, vertical, threshold)) {
        target = groups[i];
        break;
      }
    }

    if (!target) {
      groups.push({
        items: [entry],
        minCross: start,
        maxCross: end,
        avgCenter: center,
        avgSpan: span,
      });
    } else {
      target.items.push(entry);
      const count = target.items.length;
      target.minCross = Math.min(target.minCross, start);
      target.maxCross = Math.max(target.maxCross, end);
      target.avgCenter =
        target.items.reduce((sum, it) => sum + (vertical ? it.bbox.cx : it.bbox.cy), 0) / count;
      target.avgSpan = Math.max(
        1,
        target.items.reduce((sum, it) => sum + Math.max(1, vertical ? it.bbox.width : it.bbox.height), 0) / count
      );
    }
  }

  groups.sort((a, b) => (vertical ? b.avgCenter - a.avgCenter : a.avgCenter - b.avgCenter));

  const lines = [];
  const orderedItems = [];
  let totalScore = 0;

  for (const group of groups) {
    group.items.sort((a, b) =>
      vertical
        ? a.bbox.minY - b.bbox.minY || a.bbox.cx - b.bbox.cx
        : a.bbox.minX - b.bbox.minX || a.bbox.cy - b.bbox.cy
    );
    lines.push({
      text: group.items.map((it) => it.text).join(wordSeparator),
      score: group.items.reduce((sum, it) => sum + it.score, 0) / group.items.length,
      bbox: mergeBoundingBoxes(group.items.map((it) => it.bbox)),
      items: group.items,
    });
    for (const it of group.items) {
      orderedItems.push(it);
      totalScore += it.score;
    }
  }

  return {
    lines,
    items: orderedItems,
    text: lines.map((line) => line.text).join('\n'),
    confidence: orderedItems.length > 0 ? totalScore / orderedItems.length : 0,
  };
}

/**
 * Groups items in the inference (upright) coordinate space so reading order
 * is always preserved, then unmaps polygons and bounding boxes back to the
 * original input image's coordinate space.
 */
export function formatOcrResult(rawResult, transform, options = {}) {
  const rawItems = Array.isArray(rawResult?.items) ? rawResult.items : [];
  const inferenceItems = rawItems.map((item) => {
    const poly = Array.isArray(item.poly) ? item.poly : [];
    return {
      text: item.text || '',
      score: Number.isFinite(item.score) ? item.score : 0,
      poly,
      bbox: getBoundingBox(poly),
    };
  });

  const grouped = groupItemsIntoLines(inferenceItems, options);

  const mapItem = (item) => {
    const poly = transform ? unmapPolygon(item.poly, transform) : item.poly;
    return { text: item.text, score: item.score, poly, bbox: getBoundingBox(poly) };
  };

  const lines = grouped.lines.map((line) => {
    const items = line.items.map(mapItem);
    return {
      text: line.text,
      score: line.score,
      bbox: mergeBoundingBoxes(items.map((it) => it.bbox)),
      items,
    };
  });

  return {
    text: grouped.text,
    lines,
    items: lines.flatMap((line) => line.items),
    confidence: grouped.confidence,
    image: {
      width: transform ? transform.originalWidth : rawResult?.image?.width || 0,
      height: transform ? transform.originalHeight : rawResult?.image?.height || 0,
    },
    metrics: {
      ...(rawResult?.metrics || {}),
      ...(typeof options.totalWithPreprocessMs === 'number'
        ? { totalWithPreprocessMs: options.totalWithPreprocessMs }
        : {}),
    },
    runtime: {
      ...(rawResult?.runtime || {}),
      orientationApplied: transform?.rotation || 0,
    },
  };
}
