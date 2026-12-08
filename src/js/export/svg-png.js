// Pure vector SVG serializer (zero <foreignObject>) and high-DPI PNG exporter

import { CARDINALITIES, COLUMN_ROW_HEIGHT, DEFAULT_TABLE_WIDTH, TABLE_HEADER_HEIGHT } from '../core/constants.js';
import { getCrowsFootGeometry } from '../core/crowsfoot.js';
import { computeAllRelationRoutes } from '../core/routing.js';

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getExportPalette(theme) {
  if (theme === 'dark') {
    return {
      bg: '#0f172a',
      surface: '#1e293b',
      surfaceAlt: '#162032',
      text: '#f8fafc',
      textMuted: '#94a3b8',
      border: '#475569',
      rowBorder: '#334155',
      edge: '#cbd5e1',
      pkBg: '#451a03',
      pkText: '#fde68a',
      fkBg: '#172554',
      fkText: '#93c5fd',
    };
  }
  if (theme === 'beamer') {
    return {
      bg: '#ffffff',
      surface: '#ffffff',
      surfaceAlt: '#f4f4f5',
      text: '#000000',
      textMuted: '#27272a',
      border: '#000000',
      rowBorder: '#a1a1aa',
      edge: '#000000',
      pkBg: '#fef08a',
      pkText: '#422006',
      fkBg: '#bfdbfe',
      fkText: '#1e3a8a',
    };
  }
  return {
    bg: '#ffffff',
    surface: '#ffffff',
    surfaceAlt: '#f8fafc',
    text: '#0f172a',
    textMuted: '#64748b',
    border: '#cbd5e1',
    rowBorder: '#e2e8f0',
    edge: '#334155',
    pkBg: '#fef3c7',
    pkText: '#92400e',
    fkBg: '#dbeafe',
    fkText: '#1e40af',
  };
}

function computeTableBoxes(state, measuredRects = null) {
  const rects = {};
  for (const table of state.tables) {
    const m = measuredRects?.[table.id];
    const width = m ? Math.max(DEFAULT_TABLE_WIDTH, Math.round(m.width)) : DEFAULT_TABLE_WIDTH;

    const colRects = {};
    let offsetY = TABLE_HEADER_HEIGHT;
    for (const col of table.columns) {
      const colH = m?.colRects?.[col.id]?.height || COLUMN_ROW_HEIGHT;
      const colOff = m?.colRects?.[col.id]?.offsetY ?? offsetY;
      colRects[col.id] = { offsetY: colOff, height: colH };
      offsetY = colOff + colH;
    }

    const showSamples =
      state.meta.showSampleData && table.showSampleRows && table.sampleRows.length > 0;
    const sampleHeight = showSamples ? 34 + table.sampleRows.length * 22 : 0;
    const computedHeight = Math.max(
      m ? Math.round(m.height) : TABLE_HEADER_HEIGHT + Math.max(1, table.columns.length) * COLUMN_ROW_HEIGHT + sampleHeight + 10
    );

    rects[table.id] = {
      id: table.id,
      x: table.x,
      y: table.y,
      width,
      height: computedHeight,
      colRects,
    };
  }
  return rects;
}

/**
 * Builds a completely standalone pure vector SVG representing the entire ERD
 * (tables, PK/FK badges, datatypes, optional sample data rows, routed Crow's Foot edges, and optional legend).
 */
export function buildStandaloneSvg(state, measuredRects = null) {
  const palette = getExportPalette(state.meta.theme);
  const tableRects = computeTableBoxes(state, measuredRects);
  const routes = computeAllRelationRoutes(tableRects, state.relations, state.meta.routeStyle);

  // Compute tight bounding box across all tables + routed points
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const r of Object.values(tableRects)) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  for (const route of routes) {
    for (const pt of route.points || []) {
      minX = Math.min(minX, pt.x - 30);
      minY = Math.min(minY, pt.y - 30);
      maxX = Math.max(maxX, pt.x + 30);
      maxY = Math.max(maxY, pt.y + 30);
    }
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 760;
    maxY = 440;
  }

  const pad = 56;
  const headerSpace = 44;
  const legendSpace = state.meta.showLegend ? 130 : 0;

  const viewX = minX - pad;
  const viewY = minY - pad - headerSpace;
  const contentW = Math.max(620, maxX - minX + pad * 2);
  const contentH = Math.max(380, maxY - minY + pad * 2 + headerSpace + legendSpace);

  const svgParts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(contentW)}" height="${Math.round(
      contentH
    )}" viewBox="${viewX.toFixed(1)} ${viewY.toFixed(1)} ${contentW.toFixed(1)} ${contentH.toFixed(1)}">`,
    `<style>
      .erd-title { font: 700 18px "Segoe UI", system-ui, sans-serif; fill: ${palette.text}; }
      .erd-subtitle { font: 500 11.5px "Segoe UI", system-ui, sans-serif; fill: ${palette.textMuted}; }
      .tbl-title { font: 700 13.5px "Segoe UI", system-ui, sans-serif; fill: #ffffff; }
      .col-name { font: 500 12px "Segoe UI", system-ui, sans-serif; fill: ${palette.text}; }
      .col-name-pk { font: 700 12px "Segoe UI", system-ui, sans-serif; fill: ${palette.text}; text-decoration: underline; }
      .col-type { font: 500 11px Consolas, "Courier New", monospace; fill: ${palette.textMuted}; }
      .badge-txt { font: 700 9.5px "Segoe UI", system-ui, sans-serif; }
      .edge-lbl { font: 600 11.5px "Segoe UI", system-ui, sans-serif; fill: ${palette.text}; }
      .edge-card { font: 700 10.5px Consolas, monospace; fill: ${palette.textMuted}; }
      .sample-th { font: 700 10.5px "Segoe UI", system-ui, sans-serif; fill: ${palette.textMuted}; }
      .sample-td { font: 500 10.5px Consolas, monospace; fill: ${palette.text}; }
      .legend-txt { font: 500 11px "Segoe UI", system-ui, sans-serif; fill: ${palette.text}; }
    </style>`,
    `<rect x="${viewX.toFixed(1)}" y="${viewY.toFixed(1)}" width="${contentW.toFixed(
      1
    )}" height="${contentH.toFixed(1)}" fill="${palette.bg}" />`,
    `<text x="${(viewX + 24).toFixed(1)}" y="${(viewY + 30).toFixed(1)}" class="erd-title">${escXml(
      state.meta.title || 'ERD-Diagramm'
    )}</text>`,
    `<text x="${(viewX + 24).toFixed(1)}" y="${(viewY + 48).toFixed(
      1
    )}" class="erd-subtitle">Krähenfußnotation · ${state.tables.length} Tabellen · ${
      state.relations.length
    } Beziehungen</text>`,
  ];

  // 1. Render Edges
  svgParts.push('<g id="edges">');
  for (const route of routes) {
    const rel = route.relation;
    const dashAttr = rel.identifying ? '' : ' stroke-dasharray="6 5"';
    svgParts.push(
      `<path d="${route.svgPath}" fill="none" stroke="${palette.edge}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />`
    );

    for (const geom of [route.srcGeom, route.tgtGeom]) {
      const ls = geom.lines
        .map(
          (l) =>
            `<line x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}" stroke="${palette.edge}" stroke-width="2.1" stroke-linecap="round" />`
        )
        .join('');
      const cs = geom.circles
        .map(
          (c) =>
            `<circle cx="${c.cx}" cy="${c.cy}" r="${c.r}" fill="${palette.bg}" stroke="${palette.edge}" stroke-width="2.1" />`
        )
        .join('');
      svgParts.push(`<g transform="${geom.transform}">${ls}${cs}</g>`);
    }

    if (state.meta.showCardinalityText) {
      const sCard = CARDINALITIES[rel.sourceCard]?.minMax || '';
      const tCard = CARDINALITIES[rel.targetCard]?.minMax || '';
      if (route.srcTextPos && sCard) {
        svgParts.push(
          `<text x="${route.srcTextPos.x.toFixed(1)}" y="${route.srcTextPos.y.toFixed(
            1
          )}" text-anchor="middle" class="edge-card">${escXml(sCard)}</text>`
        );
      }
      if (route.tgtTextPos && tCard) {
        svgParts.push(
          `<text x="${route.tgtTextPos.x.toFixed(1)}" y="${route.tgtTextPos.y.toFixed(
            1
          )}" text-anchor="middle" class="edge-card">${escXml(tCard)}</text>`
        );
      }
    }

    if (rel.label && route.labelPoint) {
      const w = Math.max(46, rel.label.length * 7 + 16);
      const lx = route.labelPoint.x - w / 2;
      const ly = route.labelPoint.y - 11;
      svgParts.push(
        `<rect x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" width="${w}" height="22" rx="11" fill="${
          palette.surface
        }" stroke="${palette.border}" stroke-width="1" />`
      );
      svgParts.push(
        `<text x="${route.labelPoint.x.toFixed(1)}" y="${(route.labelPoint.y + 4).toFixed(
          1
        )}" text-anchor="middle" class="edge-lbl">${escXml(rel.label)}</text>`
      );
    }
  }
  svgParts.push('</g>');

  // 2. Render Table Cards
  svgParts.push('<g id="tables">');
  for (const table of state.tables) {
    const r = tableRects[table.id];
    const showSamples =
      state.meta.showSampleData && table.showSampleRows && table.sampleRows.length > 0;
    const colsHeight = table.columns.length * COLUMN_ROW_HEIGHT;
    const sampleBoxH = showSamples ? 28 + table.sampleRows.length * 22 : 0;
    const totalH = Math.max(r.height, TABLE_HEADER_HEIGHT + colsHeight + sampleBoxH + 8);
    const rx = table.isWeak ? 12 : 8;

    if (table.isWeak) {
      svgParts.push(
        `<rect x="${r.x - 4}" y="${r.y - 4}" width="${r.width + 8}" height="${
          totalH + 8
        }" rx="${rx + 2}" fill="none" stroke="${palette.border}" stroke-width="1.6" />`
      );
    }

    // Card background
    svgParts.push(
      `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${totalH}" rx="${rx}" fill="${palette.surface}" stroke="${palette.border}" stroke-width="1.8" />`
    );

    // Header (top rounded corners + flat bottom seam)
    svgParts.push(
      `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${TABLE_HEADER_HEIGHT}" rx="${rx}" fill="${table.color}" />`
    );
    svgParts.push(
      `<rect x="${r.x}" y="${r.y + TABLE_HEADER_HEIGHT - 10}" width="${r.width}" height="10" fill="${table.color}" />`
    );
    svgParts.push(
      `<text x="${r.x + 12}" y="${r.y + 24}" class="tbl-title">${escXml(table.name)}</text>`
    );

    // Columns
    let cy = r.y + TABLE_HEADER_HEIGHT;
    for (let i = 0; i < table.columns.length; i++) {
      const col = table.columns[i];
      const ch = r.colRects[col.id]?.height || COLUMN_ROW_HEIGHT;
      if (i > 0) {
        svgParts.push(
          `<line x1="${r.x}" y1="${cy}" x2="${r.x + r.width}" y2="${cy}" stroke="${palette.rowBorder}" stroke-width="1" />`
        );
      }

      let leftX = r.x + 10;
      if (col.pk) {
        svgParts.push(
          `<rect x="${leftX}" y="${cy + 7}" width="22" height="16" rx="4" fill="${palette.pkBg}" />`
        );
        svgParts.push(
          `<text x="${leftX + 11}" y="${cy + 18.5}" text-anchor="middle" fill="${palette.pkText}" class="badge-txt">PK</text>`
        );
        leftX += 26;
      }
      if (col.fk) {
        svgParts.push(
          `<rect x="${leftX}" y="${cy + 7}" width="22" height="16" rx="4" fill="${palette.fkBg}" />`
        );
        svgParts.push(
          `<text x="${leftX + 11}" y="${cy + 18.5}" text-anchor="middle" fill="${palette.fkText}" class="badge-txt">FK</text>`
        );
        leftX += 26;
      }

      const nameClass = col.pk ? 'col-name-pk' : 'col-name';
      svgParts.push(
        `<text x="${leftX}" y="${cy + 19}" class="${nameClass}">${escXml(col.name)}</text>`
      );
      svgParts.push(
        `<text x="${r.x + r.width - 10}" y="${cy + 19}" text-anchor="end" class="col-type">${escXml(
          col.type
        )}</text>`
      );
      cy += ch;
    }

    // Sample Data rows inside vector SVG
    if (showSamples && table.columns.length > 0) {
      svgParts.push(
        `<line x1="${r.x}" y1="${cy}" x2="${r.x + r.width}" y2="${cy}" stroke="${palette.border}" stroke-dasharray="4 3" stroke-width="1.2" />`
      );
      svgParts.push(
        `<rect x="${r.x + 1}" y="${cy + 1}" width="${r.width - 2}" height="${
          totalH - (cy - r.y) - 2
        }" rx="4" fill="${palette.surfaceAlt}" />`
      );

      const colsToShow = table.columns.slice(0, 4);
      const colW = (r.width - 16) / colsToShow.length;
      const maxChars = Math.max(6, Math.floor((colW - 6) / 6.5));
      const clipText = (t) => {
        const s = String(t ?? '');
        return s.length > maxChars ? `${s.slice(0, maxChars - 1)}…` : s;
      };
      let sy = cy + 16;

      for (let cIdx = 0; cIdx < colsToShow.length; cIdx++) {
        const colLabel = clipText(colsToShow[cIdx].name);
        svgParts.push(
          `<text x="${r.x + 10 + cIdx * colW}" y="${sy}" class="sample-th">${escXml(colLabel)}</text>`
        );
      }
      sy += 7;
      svgParts.push(
        `<line x1="${r.x + 8}" y1="${sy}" x2="${r.x + r.width - 8}" y2="${sy}" stroke="${palette.rowBorder}" stroke-width="1" />`
      );
      sy += 15;

      for (const row of table.sampleRows) {
        for (let cIdx = 0; cIdx < colsToShow.length; cIdx++) {
          const val = clipText(row.values?.[colsToShow[cIdx].id] ?? '');
          svgParts.push(
            `<text x="${r.x + 10 + cIdx * colW}" y="${sy}" class="sample-td">${escXml(val)}</text>`
          );
        }
        sy += 21;
      }
    }
  }
  svgParts.push('</g>');

  // 3. Optional Crow's Foot Legend at bottom-right
  if (state.meta.showLegend) {
    const lx = viewX + contentW - 275;
    const ly = viewY + contentH - 118;
    svgParts.push(
      `<g id="legend">
        <rect x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" width="250" height="102" rx="8" fill="${
          palette.surface
        }" stroke="${palette.border}" stroke-width="1.2" />
        <text x="${(lx + 12).toFixed(1)}" y="${(ly + 19).toFixed(
          1
        )}" class="sample-th">Krähenfußnotation (Legende)</text>`
    );

    const legendEntries = [
      { id: 'exactly_one', text: 'Genau eins (1,1)' },
      { id: 'zero_or_one', text: 'Optional eins (0,1)' },
      { id: 'one_or_many', text: 'Mind. eins (1,n)' },
      { id: 'zero_or_many', text: 'Null oder viele (0,n)' },
    ];
    legendEntries.forEach((item, idx) => {
      const rowY = ly + 37 + idx * 17;
      const tip = { x: lx + 48, y: rowY - 3.5 };
      const geom = getCrowsFootGeometry(item.id, tip, 'left');
      svgParts.push(
        `<line x1="${(lx + 12).toFixed(1)}" y1="${tip.y.toFixed(1)}" x2="${geom.stemPoint.x.toFixed(
          1
        )}" y2="${tip.y.toFixed(1)}" stroke="${palette.edge}" stroke-width="1.8" />`
      );
      const ls = geom.lines
        .map(
          (l) =>
            `<line x1="${l.x1}" y1="${l.y1 * 0.72}" x2="${l.x2}" y2="${
              l.y2 * 0.72
            }" stroke="${palette.edge}" stroke-width="1.8" stroke-linecap="round" />`
        )
        .join('');
      const cs = geom.circles
        .map(
          (c) =>
            `<circle cx="${c.cx}" cy="0" r="3.6" fill="${palette.surface}" stroke="${palette.edge}" stroke-width="1.8" />`
        )
        .join('');
      svgParts.push(`<g transform="${geom.transform}">${ls}${cs}</g>`);
      svgParts.push(
        `<text x="${(lx + 60).toFixed(1)}" y="${rowY.toFixed(1)}" class="legend-txt">${escXml(
          item.text
        )}</text>`
      );
    });

    svgParts.push('</g>');
  }

  svgParts.push('</svg>');
  return svgParts.join('\n');
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export async function renderSvgToPngBlob(svgString, scale = 2) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgString, 'image/svg+xml');
  const svgEl = doc.documentElement;
  const width = parseFloat(svgEl.getAttribute('width')) || 900;
  const height = parseFloat(svgEl.getAttribute('height')) || 600;

  const encoded = utf8ToBase64(svgString);
  const dataUrl = `data:image/svg+xml;base64,${encoded}`;

  const img = new Image();
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error('SVG konnte nicht als Bild gerendert werden.'));
    img.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, width, height);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('PNG-Export fehlgeschlagen.'));
    }, 'image/png');
  });
}
