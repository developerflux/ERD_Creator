// Exact Crow's Foot (Martin) SVG symbol geometry shared between live canvas and SVG export

/**
 * Computes SVG shapes for a Crow's Foot termination attached to `tip` (`{x, y}`) on an entity border.
 *
 * Orientation convention:
 * - `side === 'left'`: entity border is at `tip.x`, line approaches from the LEFT (`-X` -> `0`).
 *   Angle = 0 deg (pointing right into the box).
 * - `side === 'right'`: entity border is at `tip.x`, line approaches from the RIGHT (`+X` -> `0`).
 *   Angle = 180 deg (pointing left into the box).
 * - `side === 'top'`: Angle = 90 deg.
 * - `side === 'bottom'`: Angle = 270 deg.
 *
 * Textbook symbol order (from line middle outward toward the entity border):
 * - Inner symbol (minimum / optionality): bar `|` (1) or circle `○` (0)
 * - Outer symbol (maximum / cardinality, touching the box): bar `|` (1) or 3-prong crow's foot `<` (many)
 */
export function getCrowsFootGeometry(cardType, tip, side = 'left') {
  const angleBySide = {
    left: 0,
    top: 90,
    right: 180,
    bottom: 270,
  };
  const angleDeg = angleBySide[side] ?? 0;

  // In local space, box border is x = 0 and line arrives from x < 0.
  const lines = [];
  const circles = [];
  let stemOffset = 0;

  switch (cardType) {
    case 'exactly_one':
      // || -> inner bar at -15, outer bar at -8, stem reaches 0
      lines.push({ x1: -15, y1: -7, x2: -15, y2: 7 });
      lines.push({ x1: -8, y1: -7, x2: -8, y2: 7 });
      stemOffset = 0;
      break;

    case 'zero_or_one':
      // O| -> inner circle at -19, outer bar at -8, stem reaches 0
      circles.push({ cx: -19, cy: 0, r: 4.5 });
      lines.push({ x1: -8, y1: -7, x2: -8, y2: 7 });
      stemOffset = 0;
      break;

    case 'one_or_many':
      // |< -> inner bar at -19, outer 3-prong foot fanning from (-13, 0) to box edge x = 0
      lines.push({ x1: -19, y1: -7, x2: -19, y2: 7 });
      lines.push({ x1: -13, y1: 0, x2: 0, y2: -8 });
      lines.push({ x1: -13, y1: 0, x2: 0, y2: 0 });
      lines.push({ x1: -13, y1: 0, x2: 0, y2: 8 });
      stemOffset = 13;
      break;

    case 'zero_or_many':
    default:
      // O< -> inner circle at -22, outer 3-prong foot fanning from (-13, 0) to box edge x = 0
      circles.push({ cx: -22, cy: 0, r: 4.5 });
      lines.push({ x1: -13, y1: 0, x2: 0, y2: -8 });
      lines.push({ x1: -13, y1: 0, x2: 0, y2: 0 });
      lines.push({ x1: -13, y1: 0, x2: 0, y2: 8 });
      stemOffset = 13;
      break;
  }

  // Compute the point where the main connector path should terminate so it doesn't poke through prongs
  const rad = (angleDeg * Math.PI) / 180;
  const stemPoint = {
    x: tip.x - Math.cos(rad) * stemOffset,
    y: tip.y - Math.sin(rad) * stemOffset,
  };

  return {
    transform: `translate(${tip.x.toFixed(1)}, ${tip.y.toFixed(1)}) rotate(${angleDeg})`,
    lines,
    circles,
    stemOffset,
    stemPoint,
  };
}

/**
 * Renders a small inline SVG icon for the UI buttons and legend (44x18 viewBox, pointing right into box wall).
 */
export function renderCrowsFootLegendSvg(cardType, strokeColor = 'currentColor', fillColor = 'var(--bg-surface)') {
  const geom = getCrowsFootGeometry(cardType, { x: 40, y: 9 }, 'left');
  const linesMarkup = geom.lines
    .map(
      (l) =>
        `<line x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}" stroke="${strokeColor}" stroke-width="1.9" stroke-linecap="round" />`
    )
    .join('');
  const circlesMarkup = geom.circles
    .map(
      (c) =>
        `<circle cx="${c.cx}" cy="${c.cy}" r="${c.r}" fill="${fillColor}" stroke="${strokeColor}" stroke-width="1.9" />`
    )
    .join('');

  return `<svg class="legend-svg" viewBox="0 0 44 18" aria-hidden="true">
    <line x1="2" y1="9" x2="${40 - geom.stemOffset}" y2="9" stroke="${strokeColor}" stroke-width="1.9" stroke-linecap="round" />
    <g transform="${geom.transform}">
      ${linesMarkup}
      ${circlesMarkup}
    </g>
    <line x1="41" y1="2" x2="41" y2="16" stroke="${strokeColor}" stroke-width="2" opacity="0.35" />
  </svg>`;
}
