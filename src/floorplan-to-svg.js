#!/usr/bin/env node

/**
 * FloorPlan to SVG Converter
 *
 * Reads a JSON floor plan (schema.json format) and generates an SVG drawing.
 * Arguments may appear in any order.
 *
 * Floor plan mode (default):
 *   node src/floorplan-to-svg.js examples/house.json [output.svg]
 *   node src/floorplan-to-svg.js examples/house.json [output.svg] --floorplan
 *
 * Elevation mode:
 *   node src/floorplan-to-svg.js --elevation kitchen north examples/house.json [output.svg]
 *   node src/floorplan-to-svg.js examples/house.json --elevation kitchen north [output.svg]
 *
 * Coordinate system
 *   Floor plan: origin (0,0) at building SW corner, x → east, y → north.
 *   SVG:        origin at top-left, x → right (east), y → down (south).
 *   Conversion: svg_x = (fp_x + PAD) * SCALE
 *               svg_y = (totalFpHeight + PAD - fp_y) * SCALE
 */

'use strict';

const fs   = require('fs');
const path = require('path');

// ── Entry point ────────────────────────────────────────────────────────────

function main() {
  const args = process.argv.slice(2);

  const USAGE =
    'Usage:\n' +
    '  node floorplan-to-svg.js <input.json> [output.svg]\n' +
    '  node floorplan-to-svg.js --elevation <room_id> <north|south|east|west> <input.json> [output.svg]';

  if (args.length === 0) {
    console.error(USAGE);
    process.exit(1);
  }

  // Parse flags (arguments may appear in any order)
  let roomId   = null;
  let wallDir  = null;
  let inputFile = null;
  let outputFile = null;

  const elevIdx = args.indexOf('--elevation');
  if (elevIdx !== -1) {
    roomId  = args[elevIdx + 1];
    wallDir = args[elevIdx + 2];
    if (!roomId || !wallDir || roomId.startsWith('-') || wallDir.startsWith('-')) {
      console.error('--elevation requires <room_id> <north|south|east|west>\n' + USAGE);
      process.exit(1);
    }
    const WALLS = new Set(['north', 'south', 'east', 'west']);
    if (!WALLS.has(wallDir)) {
      console.error(`Wall direction must be one of: north south east west (got "${wallDir}")\n` + USAGE);
      process.exit(1);
    }
    // Remaining args (excluding --elevation and its two values) are positional
    const positional = args.filter((_, i) =>
      i !== elevIdx && i !== elevIdx + 1 && i !== elevIdx + 2
    );
    inputFile  = positional.find(a => a.endsWith('.json'));
    outputFile = positional.find(a => a.endsWith('.svg'));
  } else {
    // Strip --floorplan flag if present
    const positional = args.filter(a => a !== '--floorplan');
    inputFile  = positional.find(a => a.endsWith('.json'));
    outputFile = positional.find(a => a.endsWith('.svg'));
  }

  if (!inputFile) {
    console.error('No input .json file specified.\n' + USAGE);
    process.exit(1);
  }

  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(inputFile, 'utf8'));
  } catch (e) {
    console.error(`Error reading ${inputFile}:`, e.message);
    process.exit(1);
  }

  let svg;
  if (roomId && wallDir) {
    outputFile = outputFile || path.join(path.dirname(inputFile), `${roomId}_${wallDir}.svg`);
    svg = generateElevation(doc, roomId, wallDir);
  } else {
    outputFile = outputFile || inputFile.replace(/\.json$/, '.svg');
    svg = generateFloorPlan(doc);
  }

  fs.writeFileSync(outputFile, svg, 'utf8');
  console.log(`✓ Generated: ${outputFile}`);
}

// ── Shared helpers ─────────────────────────────────────────────────────────

const SCALE = 20; // pixels per foot
const PAD   = 3;  // feet of padding around drawing

/** Effective ceiling height for a room. */
function ceilH(room, doc) {
  return room.ceiling_height ?? doc.ceiling_height ?? 9;
}

/** Wall length: N/S walls span the room width; E/W walls span the room depth. */
function wallLen(room, dir) {
  return (dir === 'north' || dir === 'south') ? room.width : room.depth;
}

/** Wall thickness to use. */
function wallT(doc) {
  return doc.wall_thickness ?? 0.5;
}

// ── Floor plan renderer ────────────────────────────────────────────────────

function generateFloorPlan(doc) {
  // Compute building bounds
  let maxFpX = 0, maxFpY = 0;
  for (const r of doc.rooms) {
    maxFpX = Math.max(maxFpX, r.x + r.width);
    maxFpY = Math.max(maxFpY, r.y + r.depth);
  }

  const totalFpH = maxFpY; // used by toSvg

  // Floor-plan → SVG coordinate transform
  const toSvg = (fpX, fpY) => ({
    x: (fpX + PAD) * SCALE,
    y: (totalFpH + PAD - fpY) * SCALE,
  });

  const svgW = (maxFpX + PAD * 2) * SCALE;
  const svgH = (maxFpY + PAD * 2) * SCALE;
  const wt   = wallT(doc);
  const half  = wt / 2;

  const f = n => n.toFixed(1);

  let svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg"
     width="${svgW.toFixed(0)}" height="${svgH.toFixed(0)}"
     viewBox="0 0 ${svgW.toFixed(0)} ${svgH.toFixed(0)}"
     overflow="visible">
  <title>${doc.name}</title>
  <rect width="${svgW.toFixed(0)}" height="${svgH.toFixed(0)}" fill="white"/>
  <style>
    .room-fill  { fill: #f5f4ef; }
    .wall       { fill: #2c2c2c; }
    .gap        { fill: white; }
    .door-panel { stroke: #2c2c2c; stroke-width: 1.5; fill: none; }
    .door-arc   { stroke: #2c2c2c; stroke-width: 0.8; fill: none; stroke-dasharray: 3 2; }
    .win-glass  { fill: #cde8f5; stroke: #2c2c2c; stroke-width: 0.6; }
    .win-sash   { stroke: #5a8fa8; stroke-width: 0.5; fill: none; }
    .room-name  { font: bold ${(SCALE * 0.55).toFixed(1)}px sans-serif; fill: #444; }
    .room-dims  { font: ${(SCALE * 0.38).toFixed(1)}px sans-serif; fill: #888; }
  </style>

`;

  // 1. Room fills
  svg += `  <g id="room-fills">\n`;
  for (const room of doc.rooms) {
    const nw = toSvg(room.x, room.y + room.depth); // NW corner → SVG top-left
    svg += `    <rect x="${f(nw.x)}" y="${f(nw.y)}"
          width="${f(room.width * SCALE)}" height="${f(room.depth * SCALE)}"
          class="room-fill"/>\n`;
  }
  svg += `  </g>\n\n`;

  // 2. Walls (filled black rects, then white gaps for openings)
  svg += `  <g id="walls">\n`;
  for (const room of doc.rooms) {
    const { x, y, width: w, depth: d } = room;

    // Helper: draw a wall rect given its floor-plan SW corner + dimensions
    const wallRect = (fpX, fpY, fpW, fpH) => {
      const tl = toSvg(fpX, fpY + fpH); // SVG top-left = fp top-left
      return `    <rect x="${f(tl.x)}" y="${f(tl.y)}" width="${f(fpW * SCALE)}" height="${f(fpH * SCALE)}" class="wall"/>\n`;
    };

    // Four walls (slightly extend at corners so they meet neatly)
    svg += wallRect(x - half, y - half,  w + wt, wt); // south
    svg += wallRect(x - half, y + d - half, w + wt, wt); // north
    svg += wallRect(x - half, y - half,  wt, d + wt); // west
    svg += wallRect(x + w - half, y - half, wt, d + wt); // east

    // White gaps for structural openings
    for (const [dir, wall] of Object.entries(room.walls)) {
      for (const item of wall.items) {
        if (!['door', 'window', 'opening'].includes(item.type)) continue;
        const g = openingGap(room, dir, item, wt);
        const tl = toSvg(g.fpX, g.fpY + g.fpH);
        svg += `    <rect x="${f(tl.x)}" y="${f(tl.y)}" width="${f(g.fpW * SCALE)}" height="${f(g.fpH * SCALE)}" class="gap"/>\n`;
      }
    }
  }
  svg += `  </g>\n\n`;

  // 3. Door symbols (panel line + arc). Deduplicated by item id across shared walls.
  const drawnIds = new Set();
  svg += `  <g id="doors">\n`;
  for (const room of doc.rooms) {
    for (const [dir, wall] of Object.entries(room.walls)) {
      for (const item of wall.items) {
        if (item.type !== 'door' || drawnIds.has(item.id)) continue;
        drawnIds.add(item.id);
        svg += doorSymbol(room, dir, item, toSvg);
      }
    }
  }
  svg += `  </g>\n\n`;

  // 4. Window symbols (glazing rect + centre sash line). Deduplicated.
  const drawnWins = new Set();
  svg += `  <g id="windows">\n`;
  for (const room of doc.rooms) {
    for (const [dir, wall] of Object.entries(room.walls)) {
      for (const item of wall.items) {
        if (item.type !== 'window' || drawnWins.has(item.id)) continue;
        drawnWins.add(item.id);
        svg += windowSymbol(room, dir, item, wt, toSvg);
      }
    }
  }
  svg += `  </g>\n\n`;

  // 5. Room labels
  svg += `  <g id="labels">\n`;
  for (const room of doc.rooms) {
    const cx = toSvg(room.x + room.width / 2, 0).x;
    const cy = toSvg(0, room.y + room.depth / 2).y;
    svg += `    <text x="${f(cx)}" y="${f(cy - SCALE * 0.28)}" text-anchor="middle" class="room-name">${room.name}</text>\n`;
    svg += `    <text x="${f(cx)}" y="${f(cy + SCALE * 0.38)}" text-anchor="middle" class="room-dims">${room.width}′ × ${room.depth}′</text>\n`;
  }
  svg += `  </g>\n\n`;

  svg += `</svg>\n`;
  return svg;
}

// ── Floor-plan helpers ─────────────────────────────────────────────────────

/**
 * Returns the floor-plan bounding box of the wall gap for a structural opening.
 * Position 0 = west end for N/S walls; south end for E/W walls.
 */
function openingGap(room, dir, item, wt) {
  const half = wt / 2;
  const p = item.position, w = item.width;
  if (dir === 'south') return { fpX: room.x + p, fpY: room.y - half, fpW: w, fpH: wt };
  if (dir === 'north') return { fpX: room.x + p, fpY: room.y + room.depth - half, fpW: w, fpH: wt };
  if (dir === 'west')  return { fpX: room.x - half, fpY: room.y + p, fpW: wt, fpH: w };
  /* east */           return { fpX: room.x + room.width - half, fpY: room.y + p, fpW: wt, fpH: w };
}

/**
 * Door hinge/arc geometry in floor-plan coordinates.
 *
 * Returns { H, C, O } where:
 *   H = hinge point
 *   C = far corner of closed door panel (on the wall line)
 *   O = tip of fully-open door (perpendicular to wall, at hinge distance)
 *
 * "left/right" is from the perspective of a person standing in the room
 * facing the wall (i.e. facing the wall direction).
 *
 *   Facing south (south wall): left = east end of opening
 *   Facing north (north wall): left = west end of opening
 *   Facing east  (east wall):  left = south end of opening
 *   Facing west  (west wall):  left = north end of opening
 */
function doorFpGeometry(room, dir, item) {
  const p = item.position, w = item.width;
  const hingeLeft = (item.hinge_side ?? 'left') === 'left';
  const swingIn   = (item.swing ?? 'in') === 'in';

  if (dir === 'south') {
    // Facing south → left = east end (pos + w), right = west end (pos)
    const Hx = hingeLeft ? room.x + p + w : room.x + p;
    const Cx = hingeLeft ? room.x + p     : room.x + p + w;
    const Oy = swingIn   ? room.y + w     : room.y - w;
    return { H: { x: Hx, y: room.y }, C: { x: Cx, y: room.y }, O: { x: Hx, y: Oy } };
  }
  if (dir === 'north') {
    // Facing north → left = west end (pos), right = east end (pos + w)
    const wallY = room.y + room.depth;
    const Hx = hingeLeft ? room.x + p     : room.x + p + w;
    const Cx = hingeLeft ? room.x + p + w : room.x + p;
    const Oy = swingIn   ? wallY - w      : wallY + w;
    return { H: { x: Hx, y: wallY }, C: { x: Cx, y: wallY }, O: { x: Hx, y: Oy } };
  }
  if (dir === 'east') {
    // Facing east → left = south end (pos), right = north end (pos + w)
    const wallX = room.x + room.width;
    const Hy = hingeLeft ? room.y + p     : room.y + p + w;
    const Cy = hingeLeft ? room.y + p + w : room.y + p;
    const Ox = swingIn   ? wallX - w      : wallX + w;
    return { H: { x: wallX, y: Hy }, C: { x: wallX, y: Cy }, O: { x: Ox, y: Hy } };
  }
  // west — facing west → left = north end (pos + w), right = south end (pos)
  const Hy = hingeLeft ? room.y + p + w : room.y + p;
  const Cy = hingeLeft ? room.y + p     : room.y + p + w;
  const Ox = swingIn   ? room.x + w     : room.x - w;
  return { H: { x: room.x, y: Hy }, C: { x: room.x, y: Cy }, O: { x: Ox, y: Hy } };
}

/**
 * Generates SVG for a door: a panel line from hinge to closed end, plus a
 * dashed quarter-circle arc showing the swing path.
 * Uses the cross-product of (H→C) × (H→O) in SVG coords to pick CW/CCW.
 */
function doorSymbol(room, dir, item, toSvg) {
  const { H, C, O } = doorFpGeometry(room, dir, item);
  const Hs = toSvg(H.x, H.y);
  const Cs = toSvg(C.x, C.y);
  const Os = toSvg(O.x, O.y);
  const R  = (item.width * SCALE).toFixed(1);

  // Cross product in SVG coords determines arc sweep direction
  const v1 = { x: Cs.x - Hs.x, y: Cs.y - Hs.y };
  const v2 = { x: Os.x - Hs.x, y: Os.y - Hs.y };
  const sweep = (v1.x * v2.y - v1.y * v2.x) > 0 ? 1 : 0;

  const f = n => n.toFixed(1);
  return (
    `    <line x1="${f(Hs.x)}" y1="${f(Hs.y)}" x2="${f(Cs.x)}" y2="${f(Cs.y)}" class="door-panel"/>\n` +
    `    <path d="M ${f(Cs.x)} ${f(Cs.y)} A ${R} ${R} 0 0 ${sweep} ${f(Os.x)} ${f(Os.y)}" class="door-arc"/>\n`
  );
}

/**
 * Window symbol in floor plan: a glazing rect with a centre sash line
 * parallel to the wall.
 */
function windowSymbol(room, dir, item, wt, toSvg) {
  const half = wt / 2;
  const p = item.position, w = item.width;
  let fpX1, fpY1, fpX2, fpY2;

  if (dir === 'south') { fpX1 = room.x + p; fpY1 = room.y - half; fpX2 = fpX1 + w; fpY2 = room.y + half; }
  else if (dir === 'north') { fpX1 = room.x + p; fpY1 = room.y + room.depth - half; fpX2 = fpX1 + w; fpY2 = fpY1 + wt; }
  else if (dir === 'west')  { fpX1 = room.x - half; fpY1 = room.y + p; fpX2 = room.x + half; fpY2 = fpY1 + w; }
  else /* east */ { fpX1 = room.x + room.width - half; fpY1 = room.y + p; fpX2 = fpX1 + wt; fpY2 = fpY1 + w; }

  const tl = toSvg(fpX1, fpY2); // SVG top-left
  const svgW = (fpX2 - fpX1) * SCALE;
  const svgH = (fpY2 - fpY1) * SCALE;
  const f = n => n.toFixed(1);

  // Sash divider at wall centre
  const isHoriz = (dir === 'north' || dir === 'south');
  const sash = isHoriz
    ? `    <line x1="${f(tl.x)}" y1="${f(tl.y + svgH / 2)}" x2="${f(tl.x + svgW)}" y2="${f(tl.y + svgH / 2)}" class="win-sash"/>\n`
    : `    <line x1="${f(tl.x + svgW / 2)}" y1="${f(tl.y)}" x2="${f(tl.x + svgW / 2)}" y2="${f(tl.y + svgH)}" class="win-sash"/>\n`;

  return (
    `    <rect x="${f(tl.x)}" y="${f(tl.y)}" width="${f(svgW)}" height="${f(svgH)}" class="win-glass"/>\n` +
    sash
  );
}

// ── Elevation renderer ─────────────────────────────────────────────────────

/**
 * Generates a wall elevation SVG for a given room + wall direction.
 *
 * Elevation coordinate system:
 *   x = position along wall (0 = west for N/S walls; south for E/W walls)
 *   y = height from floor (0 = floor, ceiling_height = top)
 *   SVG y is flipped so floor is at the bottom of the image.
 */
function generateElevation(doc, roomId, wallDir) {
  const room = doc.rooms.find(r => r.id === roomId);
  if (!room) { console.error(`Room '${roomId}' not found`); process.exit(1); }
  const wall = room.walls[wallDir];
  if (!wall)  { console.error(`Wall '${wallDir}' not found`); process.exit(1); }

  const ceiling = ceilH(room, doc);
  const length  = wallLen(room, wallDir);
  const EL_PAD  = 1.5; // feet padding in elevation

  const svgW = (length  + EL_PAD * 2) * SCALE;
  const svgH = (ceiling + EL_PAD * 2) * SCALE;

  // Elevation: x=position along wall, y=height from floor; SVG y flipped
  const toEl = (pos, ht) => ({
    x: (pos + EL_PAD) * SCALE,
    y: (ceiling + EL_PAD - ht) * SCALE,
  });

  const f = n => n.toFixed(1);

  let svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg"
     width="${svgW.toFixed(0)}" height="${svgH.toFixed(0)}"
     viewBox="0 0 ${svgW.toFixed(0)} ${svgH.toFixed(0)}">
  <title>${room.name} — ${wallDir} elevation</title>
  <rect width="${svgW.toFixed(0)}" height="${svgH.toFixed(0)}" fill="white"/>
  <style>
    .wall-face   { fill: #f5f4ef; stroke: #2c2c2c; stroke-width: 1.5; }
    .door-fill   { fill: #e8d5ae; stroke: #2c2c2c; stroke-width: 1; }
    .win-fill    { fill: #cde8f5; stroke: #2c2c2c; stroke-width: 1; }
    .cab-lower   { fill: #d6c9a8; stroke: #2c2c2c; stroke-width: 0.8; }
    .cab-upper   { fill: #e0d8c4; stroke: #2c2c2c; stroke-width: 0.8; }
    .appliance   { fill: #c4cdd6; stroke: #2c2c2c; stroke-width: 0.8; }
    .fireplace   { fill: #c0a882; stroke: #2c2c2c; stroke-width: 0.8; }
    .opening     { fill: #efe8d8; stroke: #2c2c2c; stroke-width: 1; }
    .floor-line  { stroke: #2c2c2c; stroke-width: 2.5; }
    .ceil-line   { stroke: #999;   stroke-width: 1;   stroke-dasharray: 6 3; }
    .grid        { stroke: #ddd;   stroke-width: 0.4; }
    .dim-line    { stroke: #666;   stroke-width: 0.6; }
    .label       { font: ${(SCALE * 0.45).toFixed(1)}px sans-serif; fill: #333; }
    .title-text  { font: bold ${(SCALE * 0.6).toFixed(1)}px sans-serif; fill: #222; }
    .win-sash    { stroke: #5a8fa8; stroke-width: 0.8; fill: none; }
    .door-panel  { stroke: #7a6040; stroke-width: 0.8; fill: none; }
  </style>

`;

  // Foot-grid lines (vertical, every 1 ft)
  svg += `  <g id="grid">\n`;
  for (let x = 0; x <= length; x++) {
    const gx = toEl(x, 0).x;
    const top = toEl(0, ceiling).y;
    const bot = toEl(0, 0).y;
    svg += `    <line x1="${f(gx)}" y1="${f(top)}" x2="${f(gx)}" y2="${f(bot)}" class="grid"/>\n`;
  }
  svg += `  </g>\n\n`;

  // Wall face background
  const wallTL = toEl(0, ceiling);
  svg += `  <rect id="wall-face" x="${f(wallTL.x)}" y="${f(wallTL.y)}"
        width="${f(length * SCALE)}" height="${f(ceiling * SCALE)}" class="wall-face"/>\n\n`;

  // ── Items ────────────────────────────────────────────────────────────────

  const ITEM_STYLES = {
    door:         'door-fill',
    opening:      'opening',
    window:       'win-fill',
    cabinet_lower:'cab-lower',
    cabinet_upper:'cab-upper',
    cabinet_full: 'cab-upper',
    appliance:    'appliance',
    fireplace:    'fireplace',
  };

  const ITEM_LABELS = {
    door:         item => 'Door',
    opening:      item => item.style === 'pass_through' ? 'Pass-thru' : 'Opening',
    window:       item => (item.style ?? 'Window').replace(/_/g, ' '),
    cabinet_lower:item => 'Base cab.',
    cabinet_upper:item => 'Wall cab.',
    cabinet_full: item => 'Cabinet',
    appliance:    item => (item.appliance_type ?? 'Appliance').replace(/_/g, ' '),
    fireplace:    item => (item.style ?? 'fireplace').replace(/_/g, ' ') + ' FP',
  };

  svg += `  <g id="items">\n`;
  for (const item of wall.items) {
    const cls = ITEM_STYLES[item.type];
    if (!cls) continue; // skip outlets, switches, etc.

    const isCabinet = ['cabinet_lower', 'cabinet_upper', 'cabinet_full'].includes(item.type);
    const pos = item.position ?? 0;
    const iw  = item.width   ?? 1;

    // Type-specific height/position defaults
    let defH, defBot;
    switch (item.type) {
      case 'cabinet_lower': defH = 3;       defBot = 0;   break; // 36" floor to counter
      case 'cabinet_upper': defH = 1.25;    defBot = 4.5; break;
      case 'cabinet_full':  defH = ceiling; defBot = 0;   break;
      default:              defH = ceiling; defBot = 0;
    }
    const ih  = item.height        ?? defH;
    const bot = item.bottom_height ?? defBot;

    const tl    = toEl(pos, bot + ih);
    const svgWi = iw * SCALE;
    const svgHi = ih * SCALE;
    const cx    = tl.x + svgWi / 2;
    const cy    = tl.y + svgHi / 2;

    // Body rectangle
    svg += `    <rect x="${f(tl.x)}" y="${f(tl.y)}" width="${f(svgWi)}" height="${f(svgHi)}" class="${cls}"/>\n`;

    // ── Window detail ──────────────────────────────────────────────────────
    if (item.type === 'window') {
      const midY  = tl.y + svgHi / 2;
      const sillY = toEl(0, bot).y;
      svg += `    <line x1="${f(tl.x)}" y1="${f(midY)}"  x2="${f(tl.x + svgWi)}" y2="${f(midY)}"  class="win-sash"/>\n`;
      svg += `    <line x1="${f(tl.x)}" y1="${f(sillY)}" x2="${f(tl.x + svgWi)}" y2="${f(sillY)}" class="dim-line"/>\n`;
    }

    // ── Door detail ────────────────────────────────────────────────────────
    if (item.type === 'door') {
      const inset = SCALE * 0.1;
      svg += `    <rect x="${f(tl.x + inset)}" y="${f(tl.y + inset)}" width="${f(svgWi - inset * 2)}" height="${f(svgHi - inset * 2)}" class="door-panel"/>\n`;
    }

    // ── Cabinet detail ─────────────────────────────────────────────────────
    if (isCabinet) {
      const twoDoors = iw >= 2.5; // 30" or wider → two doors
      const stile    = Math.min(SCALE * 0.06, svgWi * 0.05); // frame inset
      const rail     = Math.min(SCALE * 0.06, svgHi * 0.05);

      if (twoDoors) {
        const midX = tl.x + svgWi / 2;
        // Center stile divider
        svg += `    <line x1="${f(midX)}" y1="${f(tl.y)}" x2="${f(midX)}" y2="${f(tl.y + svgHi)}" style="stroke:#2c2c2c;stroke-width:1"/>\n`;
        // Left door panel outline
        svg += `    <rect x="${f(tl.x + stile)}" y="${f(tl.y + rail)}" width="${f(svgWi / 2 - stile * 1.5)}" height="${f(svgHi - rail * 2)}" style="fill:none;stroke:#2c2c2c;stroke-width:0.5"/>\n`;
        // Right door panel outline
        svg += `    <rect x="${f(midX + stile * 0.5)}" y="${f(tl.y + rail)}" width="${f(svgWi / 2 - stile * 1.5)}" height="${f(svgHi - rail * 2)}" style="fill:none;stroke:#2c2c2c;stroke-width:0.5"/>\n`;
        // Pulls flanking center stile
        const pullY = tl.y + svgHi * 0.5;
        const pullL = Math.min(SCALE * 0.18, (svgWi / 2) * 0.28);
        const gap   = stile * 0.5;
        svg += `    <line x1="${f(midX - gap - pullL)}" y1="${f(pullY)}" x2="${f(midX - gap)}" y2="${f(pullY)}" style="stroke:#2c2c2c;stroke-width:2"/>\n`;
        svg += `    <line x1="${f(midX + gap)}" y1="${f(pullY)}" x2="${f(midX + gap + pullL)}" y2="${f(pullY)}" style="stroke:#2c2c2c;stroke-width:2"/>\n`;
      } else {
        // Single door panel outline
        svg += `    <rect x="${f(tl.x + stile)}" y="${f(tl.y + rail)}" width="${f(svgWi - stile * 2)}" height="${f(svgHi - rail * 2)}" style="fill:none;stroke:#2c2c2c;stroke-width:0.5"/>\n`;
        // Center pull
        const pullY = tl.y + svgHi * 0.5;
        const pullL = Math.min(SCALE * 0.18, svgWi * 0.22);
        svg += `    <line x1="${f(cx - pullL / 2)}" y1="${f(pullY)}" x2="${f(cx + pullL / 2)}" y2="${f(pullY)}" style="stroke:#2c2c2c;stroke-width:2"/>\n`;
      }

      // Countertop for base cabinets (1½" = 0.125 ft thick)
      if (item.type === 'cabinet_lower') {
        const ctH = 0.125 * SCALE;
        svg += `    <rect x="${f(tl.x)}" y="${f(tl.y - ctH)}" width="${f(svgWi)}" height="${f(ctH)}" style="fill:#9a8a6a;stroke:#2c2c2c;stroke-width:0.8"/>\n`;
      }

      // Dimension labels (width in inches above, height in inches on left)
      const wIn  = Math.round(iw * 12);
      const hIn  = Math.round(ih * 12);
      const dfs  = (SCALE * 0.28).toFixed(1);
      const ctOff = item.type === 'cabinet_lower' ? 0.125 * SCALE : 0;
      svg += `    <text x="${f(cx)}" y="${f(tl.y - ctOff - SCALE * 0.18)}" text-anchor="middle" font-size="${dfs}" class="label">${wIn}"</text>\n`;
      svg += `    <text x="${f(tl.x - SCALE * 0.2)}" y="${f(cy)}" text-anchor="middle" dominant-baseline="middle" font-size="${dfs}" class="label" transform="rotate(-90,${f(tl.x - SCALE * 0.2)},${f(cy)})">${hIn}"</text>\n`;

      continue; // skip generic label + floor-width text
    }

    // ── Generic label ──────────────────────────────────────────────────────
    const lbl = (ITEM_LABELS[item.type] ?? (() => item.type))(item);
    if (svgHi > SCALE * 0.6 && svgWi > SCALE * 0.8) {
      const fs = Math.min(SCALE * 0.4, svgWi * 0.15).toFixed(1);
      svg += `    <text x="${f(cx)}" y="${f(cy)}" text-anchor="middle" dominant-baseline="middle" font-size="${fs}" class="label">${lbl}</text>\n`;
    }

    // Width dimension below floor line
    const floorY = toEl(0, 0).y;
    svg += `    <text x="${f(cx)}" y="${f(floorY + SCALE * 0.55)}" text-anchor="middle" font-size="${(SCALE * 0.3).toFixed(1)}" class="label">${iw}'</text>\n`;
  }
  svg += `  </g>\n\n`;

  // Floor and ceiling lines (full width incl. padding)
  const floorY  = toEl(0, 0).y;
  const ceilY   = toEl(0, ceiling).y;
  const lineX1  = toEl(-EL_PAD, 0).x;
  const lineX2  = toEl(length + EL_PAD, 0).x;
  svg += `  <line x1="${f(lineX1)}" y1="${f(floorY)}" x2="${f(lineX2)}" y2="${f(floorY)}" class="floor-line"/>\n`;
  svg += `  <line x1="${f(lineX1)}" y1="${f(ceilY)}"  x2="${f(lineX2)}" y2="${f(ceilY)}"  class="ceil-line"/>\n\n`;

  // Ceiling height dimension
  const dimX  = toEl(length + EL_PAD * 0.6, 0).x;
  svg += `  <line x1="${f(dimX)}" y1="${f(ceilY)}" x2="${f(dimX)}" y2="${f(floorY)}" class="dim-line"/>\n`;
  svg += `  <text x="${f(dimX + SCALE * 0.15)}" y="${f((ceilY + floorY) / 2)}" dominant-baseline="middle" font-size="${(SCALE * 0.32).toFixed(1)}" class="label">${ceiling}'</text>\n\n`;

  // Wall length dimension (below floor)
  const dimY  = floorY + SCALE * 0.9;
  const x0    = toEl(0, 0).x;
  const xEnd  = toEl(length, 0).x;
  svg += `  <line x1="${f(x0)}"   y1="${f(dimY)}" x2="${f(xEnd)}"  y2="${f(dimY)}" class="dim-line"/>\n`;
  svg += `  <text x="${f((x0 + xEnd) / 2)}" y="${f(dimY + SCALE * 0.35)}" text-anchor="middle" font-size="${(SCALE * 0.35).toFixed(1)}" class="label">${length}'</text>\n\n`;

  // Title
  const adjacent = wall.adjacent_room ? ` (adj: ${wall.adjacent_room})` : (wall.exterior ? ' (exterior)' : '');
  svg += `  <text x="${f(x0)}" y="${f(svgH - SCALE * 0.2)}" class="title-text">${room.name} — ${wallDir.charAt(0).toUpperCase() + wallDir.slice(1)} Wall${adjacent}</text>\n\n`;

  svg += `</svg>\n`;
  return svg;
}

// ── Module export ──────────────────────────────────────────────────────────

if (require.main === module) { main(); }
module.exports = { generateFloorPlan, generateElevation };
