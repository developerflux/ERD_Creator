// Orthogonal obstacle-avoiding router + Bezier/straight fallback + port spreading

import { getCrowsFootGeometry } from './crowsfoot.js';

const MIN_STUB_LENGTH = 34;
const OBSTACLE_PAD = 14;
const CORNER_RADIUS = 8;

/**
 * Chooses the best side ('left' | 'right') for source and target tables when set to 'auto'.
 */
export function resolveAttachmentSides(srcRect, tgtRect, sourceSide = 'auto', targetSide = 'auto', isSelf = false) {
  if (isSelf) {
    const s = sourceSide === 'auto' ? 'right' : sourceSide;
    const t = targetSide === 'auto' ? s : targetSide;
    return { srcSide: s, tgtSide: t };
  }

  let sSide = sourceSide;
  let tSide = targetSide;

  if (sSide === 'auto' && tSide === 'auto') {
    const gapLR = tgtRect.x - (srcRect.x + srcRect.width);
    const gapRL = srcRect.x - (tgtRect.x + tgtRect.width);

    if (gapLR >= 68) {
      sSide = 'right';
      tSide = 'left';
    } else if (gapRL >= 68) {
      sSide = 'left';
      tSide = 'right';
    } else {
      // Tables overlap horizontally or are vertically stacked: compare left-to-left vs right-to-right C-routing
      const srcRight = srcRect.x + srcRect.width;
      const tgtRight = tgtRect.x + tgtRect.width;
      const rightSpan = Math.max(srcRight, tgtRight) - Math.min(srcRight, tgtRight);
      const leftSpan = Math.max(srcRect.x, tgtRect.x) - Math.min(srcRect.x, tgtRect.x);
      if (rightSpan <= leftSpan) {
        sSide = 'right';
        tSide = 'right';
      } else {
        sSide = 'left';
        tSide = 'left';
      }
    }
  } else if (sSide === 'auto') {
    const tgtX = tSide === 'left' ? tgtRect.x : tgtRect.x + tgtRect.width;
    const srcCenter = srcRect.x + srcRect.width / 2;
    sSide = tgtX >= srcCenter ? 'right' : 'left';
  } else if (tSide === 'auto') {
    const srcX = sSide === 'left' ? srcRect.x : srcRect.x + srcRect.width;
    const tgtCenter = tgtRect.x + tgtRect.width / 2;
    tSide = srcX <= tgtCenter ? 'left' : 'right';
  }

  return { srcSide: sSide, tgtSide: tSide };
}

/**
 * Checks whether an axis-aligned segment intersects a rectangle.
 */
function segmentIntersectsRect(a, b, rect) {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);

  const rx1 = rect.x;
  const ry1 = rect.y;
  const rx2 = rect.x + rect.width;
  const ry2 = rect.y + rect.height;

  // Vertical segment
  if (Math.abs(a.x - b.x) < 0.5) {
    const x = a.x;
    return x > rx1 && x < rx2 && maxY > ry1 && minY < ry2;
  }
  // Horizontal segment
  if (Math.abs(a.y - b.y) < 0.5) {
    const y = a.y;
    return y > ry1 && y < ry2 && maxX > rx1 && minX < rx2;
  }
  return false;
}

function pathHitsAnyObstacle(points, paddedRects) {
  for (let i = 0; i < points.length - 1; i++) {
    for (const r of paddedRects) {
      if (segmentIntersectsRect(points[i], points[i + 1], r)) {
        return true;
      }
    }
  }
  return false;
}

export function simplifyOrthogonalPath(points) {
  if (points.length < 3) return points;
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = points[i];
    const next = points[i + 1];
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) < 0.5) continue;
    const sameX = Math.abs(prev.x - curr.x) < 0.5 && Math.abs(curr.x - next.x) < 0.5;
    const sameY = Math.abs(prev.y - curr.y) < 0.5 && Math.abs(curr.y - next.y) < 0.5;
    if (!sameX && !sameY) {
      out.push(curr);
    }
  }
  const last = points[points.length - 1];
  const prev = out[out.length - 1];
  if (Math.hypot(last.x - prev.x, last.y - prev.y) >= 0.5) {
    out.push(last);
  }
  return out;
}

function dedupeSorted(nums, minGap = 2) {
  const sorted = [...nums].sort((a, b) => a - b);
  const res = [];
  for (const v of sorted) {
    if (res.length === 0 || v - res[res.length - 1] > minGap) {
      res.push(v);
    }
  }
  return res;
}

/**
 * Compact A* orthogonal pathfinder over Hanan visibility grid lines around all table boxes.
 */
function findOrthogonalPathAStar(start, end, paddedRects) {
  const xsRaw = [start.x, end.x, (start.x + end.x) / 2];
  const ysRaw = [start.y, end.y, (start.y + end.y) / 2];

  for (const r of paddedRects) {
    xsRaw.push(r.x - 4, r.x + r.width + 4);
    ysRaw.push(r.y - 4, r.y + r.height + 4);
  }

  const xs = dedupeSorted(xsRaw);
  const ys = dedupeSorted(ysRaw);

  const findIdx = (arr, val) => {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < arr.length; i++) {
      const d = Math.abs(arr[i] - val);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  };

  const sx = findIdx(xs, start.x);
  const sy = findIdx(ys, start.y);
  const gx = findIdx(xs, end.x);
  const gy = findIdx(ys, end.y);

  // State key: ix,iy,dir (0=none, 1=horiz, 2=vert)
  const key = (ix, iy, dir) => `${ix},${iy},${dir}`;
  const open = [{ ix: sx, iy: sy, dir: 0, g: 0, f: Math.abs(xs[sx] - xs[gx]) + Math.abs(ys[sy] - ys[gy]) }];
  const gScore = new Map([[key(sx, sy, 0), 0]]);
  const cameFrom = new Map();
  const closed = new Set();

  const dirs = [
    { dx: 1, dy: 0, dir: 1 },
    { dx: -1, dy: 0, dir: 1 },
    { dx: 0, dy: 1, dir: 2 },
    { dx: 0, dy: -1, dir: 2 },
  ];

  let iterations = 0;
  while (open.length > 0 && iterations < 1600) {
    iterations += 1;
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const curr = open.splice(bestIdx, 1)[0];
    const cKey = key(curr.ix, curr.iy, curr.dir);
    if (closed.has(cKey)) continue;
    closed.add(cKey);

    if (curr.ix === gx && curr.iy === gy) {
      const pts = [];
      let trace = cKey;
      while (trace) {
        const [ixStr, iyStr] = trace.split(',');
        pts.push({ x: xs[Number(ixStr)], y: ys[Number(iyStr)] });
        trace = cameFrom.get(trace);
      }
      pts.reverse();
      pts[0] = start;
      pts[pts.length - 1] = end;
      return simplifyOrthogonalPath(pts);
    }

    const pA = { x: xs[curr.ix], y: ys[curr.iy] };
    for (const d of dirs) {
      const nix = curr.ix + d.dx;
      const niy = curr.iy + d.dy;
      if (nix < 0 || nix >= xs.length || niy < 0 || niy >= ys.length) continue;
      const nKey = key(nix, niy, d.dir);
      if (closed.has(nKey)) continue;

      const pB = { x: xs[nix], y: ys[niy] };
      const dist = Math.abs(pB.x - pA.x) + Math.abs(pB.y - pA.y);
      const turnPenalty = curr.dir !== 0 && curr.dir !== d.dir ? 48 : 0;
      const hitObstacle = paddedRects.some((r) => segmentIntersectsRect(pA, pB, r));
      const obstaclePenalty = hitObstacle ? 12000 : 0;

      const tentativeG = curr.g + dist + turnPenalty + obstaclePenalty;
      if (tentativeG < (gScore.get(nKey) ?? Infinity)) {
        gScore.set(nKey, tentativeG);
        cameFrom.set(nKey, cKey);
        const h = Math.abs(pB.x - xs[gx]) + Math.abs(pB.y - ys[gy]);
        open.push({ ix: nix, iy: niy, dir: d.dir, g: tentativeG, f: tentativeG + h });
      }
    }
  }

  // Safe deterministic Z-route fallback if grid exhausted
  const midX = (start.x + end.x) / 2;
  return simplifyOrthogonalPath([start, { x: midX, y: start.y }, { x: midX, y: end.y }, end]);
}

export function createRoundedOrthogonalPath(points, radius = CORNER_RADIUS) {
  if (!points || points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];

    const d1 = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const d2 = Math.hypot(next.x - curr.x, next.y - curr.y);
    const r = Math.min(radius, d1 / 2, d2 / 2);

    if (r < 1) {
      d += ` L ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
      continue;
    }

    const ux1 = (curr.x - prev.x) / d1;
    const uy1 = (curr.y - prev.y) / d1;
    const ux2 = (next.x - curr.x) / d2;
    const uy2 = (next.y - curr.y) / d2;

    const entryX = curr.x - ux1 * r;
    const entryY = curr.y - uy1 * r;
    const exitX = curr.x + ux2 * r;
    const exitY = curr.y + uy2 * r;

    d += ` L ${entryX.toFixed(1)} ${entryY.toFixed(1)}`;
    d += ` Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${exitX.toFixed(1)} ${exitY.toFixed(1)}`;
  }

  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

export function getPolylineMidpoint(points) {
  if (!points || points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];

  let total = 0;
  const segs = [];
  for (let i = 0; i < points.length - 1; i++) {
    const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    segs.push({ a: points[i], b: points[i + 1], len });
    total += len;
  }

  let half = total / 2;
  for (const s of segs) {
    if (half <= s.len || s === segs[segs.length - 1]) {
      const t = s.len > 0 ? half / s.len : 0.5;
      return {
        x: s.a.x + (s.b.x - s.a.x) * t,
        y: s.a.y + (s.b.y - s.a.y) * t,
      };
    }
    half -= s.len;
  }
  return points[0];
}

function getColumnAnchorY(rect, colId) {
  const colRect = rect.colRects?.[colId];
  if (colRect) {
    return rect.y + colRect.offsetY + colRect.height / 2;
  }
  return rect.y + Math.min(54, rect.height / 2);
}

/**
 * Computes routed geometry, Crow's Foot end markers, and label coordinates for all relations.
 */
export function computeAllRelationRoutes(tableRects, relations, routeStyle = 'orthogonal') {
  const paddedRects = Object.values(tableRects).map((r) => ({
    x: r.x - OBSTACLE_PAD,
    y: r.y - OBSTACLE_PAD,
    width: r.width + OBSTACLE_PAD * 2,
    height: r.height + OBSTACLE_PAD * 2,
  }));

  // Track usage per (tableId, side) to spread parallel stubs and avoid overlapping lines
  const sideSlotCounter = new Map();
  const colSlotCounter = new Map();

  const nextSideSlot = (tableId, side) => {
    const k = `${tableId}:${side}`;
    const val = sideSlotCounter.get(k) || 0;
    sideSlotCounter.set(k, val + 1);
    return val;
  };

  const nextColSlot = (tableId, side, colId) => {
    const k = `${tableId}:${side}:${colId}`;
    const val = colSlotCounter.get(k) || 0;
    colSlotCounter.set(k, val + 1);
    return val;
  };

  const results = [];

  for (const rel of relations) {
    const srcRect = tableRects[rel.sourceTableId];
    const tgtRect = tableRects[rel.targetTableId];
    if (!srcRect || !tgtRect) continue;

    const isSelf = rel.sourceTableId === rel.targetTableId;
    const { srcSide, tgtSide } = resolveAttachmentSides(
      srcRect,
      tgtRect,
      rel.sourceSide,
      rel.targetSide,
      isSelf
    );

    const srcSlot = nextSideSlot(srcRect.id, srcSide);
    const tgtSlot = nextSideSlot(tgtRect.id, tgtSide);
    const srcColSlot = nextColSlot(srcRect.id, srcSide, rel.sourceColId);
    const tgtColSlot = nextColSlot(tgtRect.id, tgtSide, rel.targetColId);

    const spreadY = (slot) => (slot === 0 ? 0 : (slot % 2 === 1 ? 1 : -1) * Math.ceil(slot / 2) * 7);

    const srcTip = {
      x: srcSide === 'left' ? srcRect.x : srcRect.x + srcRect.width,
      y: getColumnAnchorY(srcRect, rel.sourceColId) + spreadY(srcColSlot),
    };
    const tgtTip = {
      x: tgtSide === 'left' ? tgtRect.x : tgtRect.x + tgtRect.width,
      y: getColumnAnchorY(tgtRect, rel.targetColId) + spreadY(tgtColSlot),
    };

    const srcDir = srcSide === 'left' ? -1 : 1;
    const tgtDir = tgtSide === 'left' ? -1 : 1;

    const srcGeom = getCrowsFootGeometry(rel.sourceCard, srcTip, srcSide);
    const tgtGeom = getCrowsFootGeometry(rel.targetCard, tgtTip, tgtSide);

    const srcStubLen = MIN_STUB_LENGTH + (srcSlot % 4) * 16;
    const tgtStubLen = MIN_STUB_LENGTH + (tgtSlot % 4) * 16;

    const startStub = { x: srcTip.x + srcDir * srcStubLen, y: srcTip.y };
    const endStub = { x: tgtTip.x + tgtDir * tgtStubLen, y: tgtTip.y };

    let middlePoints;
    let svgPath;
    let labelPoint;

    if (isSelf) {
      const loopX =
        srcSide === 'right'
          ? Math.max(srcTip.x, tgtTip.x) + 52 + (srcSlot % 3) * 14
          : Math.min(srcTip.x, tgtTip.x) - 52 - (srcSlot % 3) * 14;
      const yOffset = Math.abs(srcTip.y - tgtTip.y) < 12 ? 26 : 0;
      const adjEndY = tgtTip.y + yOffset;
      const adjTgtTip = { x: tgtTip.x, y: adjEndY };
      const adjTgtGeom = getCrowsFootGeometry(rel.targetCard, adjTgtTip, tgtSide);

      const pts = simplifyOrthogonalPath([
        srcGeom.stemPoint,
        { x: loopX, y: srcTip.y },
        { x: loopX, y: adjEndY },
        adjTgtGeom.stemPoint,
      ]);
      svgPath = createRoundedOrthogonalPath(pts, CORNER_RADIUS);
      labelPoint = { x: loopX, y: (srcTip.y + adjEndY) / 2 };
      const selfDir = srcSide === 'right' ? 1 : -1;
      const srcTextPos = { x: srcTip.x + selfDir * 24, y: srcTip.y - 12 };
      const tgtTextPos = { x: adjTgtTip.x + selfDir * 24, y: adjTgtTip.y + 16 };

      results.push({
        relation: rel,
        srcSide,
        tgtSide,
        srcTip,
        tgtTip: adjTgtTip,
        srcGeom,
        tgtGeom: adjTgtGeom,
        srcTextPos,
        tgtTextPos,
        points: pts,
        svgPath,
        labelPoint,
      });
      continue;
    }

    if (routeStyle === 'curved') {
      const p0 = srcGeom.stemPoint;
      const p3 = tgtGeom.stemPoint;
      const c1 = { x: srcTip.x + srcDir * Math.max(46, Math.abs(p3.x - p0.x) * 0.42), y: p0.y };
      const c2 = { x: tgtTip.x + tgtDir * Math.max(46, Math.abs(p3.x - p0.x) * 0.42), y: p3.y };
      svgPath = `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} L ${startStub.x.toFixed(1)} ${startStub.y.toFixed(
        1
      )} C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)}, ${c2.x.toFixed(1)} ${c2.y.toFixed(1)}, ${endStub.x.toFixed(
        1
      )} ${endStub.y.toFixed(1)} L ${p3.x.toFixed(1)} ${p3.y.toFixed(1)}`;
      middlePoints = [p0, startStub, endStub, p3];
      labelPoint = {
        x: 0.125 * startStub.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * endStub.x,
        y: 0.125 * startStub.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * endStub.y,
      };
    } else if (routeStyle === 'straight') {
      const pts = [srcGeom.stemPoint, startStub, endStub, tgtGeom.stemPoint];
      svgPath = pts
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' ');
      middlePoints = pts;
      labelPoint = {
        x: (startStub.x + endStub.x) / 2,
        y: (startStub.y + endStub.y) / 2,
      };
    } else {
      // Orthogonal route: try simple Z / U route first, else A* around obstacles
      let candidate;
      if (srcSide !== tgtSide) {
        const canDirectZ =
          (srcSide === 'right' && startStub.x <= endStub.x) ||
          (srcSide === 'left' && startStub.x >= endStub.x);
        if (canDirectZ) {
          const minS = Math.min(startStub.x, endStub.x);
          const maxS = Math.max(startStub.x, endStub.x);
          const laneShift = ((srcSlot - tgtSlot) % 3) * 14;
          const midX = Math.min(maxS, Math.max(minS, (startStub.x + endStub.x) / 2 + laneShift));
          candidate = simplifyOrthogonalPath([
            startStub,
            { x: midX, y: startStub.y },
            { x: midX, y: endStub.y },
            endStub,
          ]);
        }
      } else {
        const laneX =
          srcSide === 'right'
            ? Math.max(startStub.x, endStub.x) + (srcSlot % 4) * 14
            : Math.min(startStub.x, endStub.x) - (srcSlot % 4) * 14;
        candidate = simplifyOrthogonalPath([
          startStub,
          { x: laneX, y: startStub.y },
          { x: laneX, y: endStub.y },
          endStub,
        ]);
      }

      if (!candidate || pathHitsAnyObstacle(candidate, paddedRects)) {
        candidate = findOrthogonalPathAStar(startStub, endStub, paddedRects);
      }

      middlePoints = simplifyOrthogonalPath([srcGeom.stemPoint, ...candidate, tgtGeom.stemPoint]);
      svgPath = createRoundedOrthogonalPath(middlePoints, CORNER_RADIUS);
      labelPoint = getPolylineMidpoint(middlePoints);
    }

    // Offset cardinality text cleanly above/below based on slot parity so parallel badges never collide
    const srcTextPos = {
      x: srcTip.x + srcDir * 24,
      y: srcTip.y + (srcColSlot % 2 === 1 ? 19 : -11),
    };
    const tgtTextPos = {
      x: tgtTip.x + tgtDir * 24,
      y: tgtTip.y + (tgtColSlot % 2 === 1 ? 19 : -11),
    };

    results.push({
      relation: rel,
      srcSide,
      tgtSide,
      srcTip,
      tgtTip,
      srcGeom,
      tgtGeom,
      srcTextPos,
      tgtTextPos,
      points: middlePoints,
      svgPath,
      labelPoint,
    });
  }

  return results;
}
