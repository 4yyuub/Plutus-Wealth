/*
 * Jigsaw engine. Plain script, no dependencies: defines window.JigsawGame.
 *
 * Coordinates
 *   world   the solved picture sits at (0,0)-(boardW,boardH); its long side is 1000 units.
 *   offset  a piece is stored as its distance (dx,dy) from its solved place. All pieces of a group
 *           share one offset, two neighbours fit when their offsets are (nearly) equal, and a piece
 *           is home when its offset is (nearly) zero.
 *   view    {s, x, y}: CSS px = world * s + (x, y).
 *
 * Drawing
 *   Each piece is rendered once (picture + bevel) in an atlas; its blurred shadow in a small second one.
 *   "boardLayer" accumulates placed pieces. "staticLayer" is a screen-sized cache of everything that
 *   is not moving. A drag frame only repaints the rectangle around the moving pieces. Frames are
 *   requested on demand; nothing runs while the table is idle.
 *
 * The canvas must get its size from CSS (for instance width:100%; height:100%).
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------- helpers

  const LONG_SIDE = 1000;      // world length of the picture's long side
  const TAB = 0.27;            // room kept for a knob, as a share of the smaller cell side
  const MAX_DPR = 2;
  const MAX_ATLAS = 4096;
  const DEFAULT_THEME = { table: '#F4E9D2', board: '#FFFFFF', outline: '#1F1B3A' };
  const GRIDS_4_3 = {
    12: [4, 3], 24: [6, 4], 48: [8, 6], 108: [12, 9], 192: [16, 12], 300: [20, 15], 500: [25, 20], 1000: [40, 25],
  };

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  /** Small seeded generator (mulberry32). Accepts a number or a string. */
  function makeRng(seed) {
    let a = 2166136261;
    const text = String(seed);
    for (let i = 0; i < text.length; i++) a = Math.imul(a ^ text.charCodeAt(i), 16777619);
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffled(list, rng) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  /** Gives a canvas' memory back right away (Safari keeps it for long otherwise). */
  function freeCanvas(c) {
    if (c) c.width = c.height = 0;
  }

  // ---------------------------------------------------------------- cutting

  /**
   * One cut line between two pieces, from (x0,y0) to (x1,y1), as a flat list
   * [startX, startY, c1x, c1y, c2x, c2y, x, y, ...] of cubic curves.
   * `unit` scales the knob so it stays round when cells are not square.
   */
  function knobEdge(x0, y0, x1, y1, unit, rng) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
    const side = rng() < 0.5 ? -1 : 1;
    const jitter = (amount) => (rng() * 2 - 1) * amount;

    const k = unit * (0.95 + jitter(0.07));          // knob size
    const mid = len * (0.5 + jitter(0.055));         // knob position along the edge
    const lean = k * jitter(0.022);                  // the head leans a little
    const neck = k * (0.058 + jitter(0.007));
    const head = k * (0.112 + jitter(0.008));
    const dip = k * (0.035 + jitter(0.012));         // shoulders bow the other way
    const bowA = k * jitter(0.03), bowB = k * jitter(0.03);
    const neckV = k * 0.07, headV = k * 0.158, topV = k * 0.26;
    const c = mid + lean;

    // (u along the edge, v out of it) control points
    const uv = [
      0, 0,
      mid * 0.45, bowA, mid - neck + k * 0.03, -dip, mid - neck, neckV,
      mid - neck - k * 0.012, neckV + k * 0.03, c - head, headV - k * 0.045, c - head, headV,
      c - head, headV + k * 0.06, c - head * 0.56, topV, c, topV,
      c + head * 0.56, topV, c + head, headV + k * 0.06, c + head, headV,
      c + head, headV - k * 0.045, mid + neck + k * 0.012, neckV + k * 0.03, mid + neck, neckV,
      mid + neck - k * 0.03, -dip, len - (len - mid) * 0.45, bowB, len, 0,
    ];
    const out = new Array(uv.length);
    for (let i = 0; i < uv.length; i += 2) {
      const u = uv[i], v = uv[i + 1] * side;
      out[i] = x0 + ux * u - uy * v;
      out[i + 1] = y0 + uy * u + ux * v;
    }
    // Exact end points, so that corners shared by four pieces really coincide.
    out[out.length - 2] = x1;
    out[out.length - 1] = y1;
    return out;
  }

  /** Continues ctx's path along an edge, forwards or backwards. */
  function traceEdge(ctx, e, backwards, dx, dy) {
    if (e.length === 4) {
      ctx.lineTo((backwards ? e[0] : e[2]) + dx, (backwards ? e[1] : e[3]) + dy);
    } else if (!backwards) {
      for (let i = 2; i < e.length; i += 6) {
        ctx.bezierCurveTo(e[i] + dx, e[i + 1] + dy, e[i + 2] + dx, e[i + 3] + dy, e[i + 4] + dx, e[i + 5] + dy);
      }
    } else {
      for (let i = e.length - 8; i >= 0; i -= 6) {
        ctx.bezierCurveTo(e[i + 4] + dx, e[i + 5] + dy, e[i + 2] + dx, e[i + 3] + dy, e[i] + dx, e[i + 1] + dy);
      }
    }
  }

  /**
   * Cuts a width x height rectangle in cols x rows interlocking pieces.
   * Every inner edge exists once and is walked in opposite directions by its two pieces.
   */
  function cut({ cols, rows, width, height, seed = 1 }) {
    const rng = makeRng(seed);
    const cellW = width / cols, cellH = height / rows;
    const unit = Math.min(cellW, cellH);
    const xs = Array.from({ length: cols + 1 }, (_, c) => (c === cols ? width : c * cellW));
    const ys = Array.from({ length: rows + 1 }, (_, r) => (r === rows ? height : r * cellH));

    const horizontal = [], vertical = [];
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c < cols; c++) {
        horizontal.push(r === 0 || r === rows
          ? [xs[c], ys[r], xs[c + 1], ys[r]]
          : knobEdge(xs[c], ys[r], xs[c + 1], ys[r], unit, rng));
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c <= cols; c++) {
        vertical.push(c === 0 || c === cols
          ? [xs[c], ys[r], xs[c], ys[r + 1]]
          : knobEdge(xs[c], ys[r], xs[c], ys[r + 1], unit, rng));
      }
    }

    const api = {
      cols, rows, width, height, cellW, cellH,
      pad: unit * TAB,

      /** Adds the closed outline of piece (c, r) to ctx's current path, moved by (dx, dy). */
      trace(ctx, c, r, dx = 0, dy = 0) {
        ctx.moveTo(xs[c] + dx, ys[r] + dy);
        traceEdge(ctx, horizontal[r * cols + c], false, dx, dy);
        traceEdge(ctx, vertical[r * (cols + 1) + c + 1], false, dx, dy);
        traceEdge(ctx, horizontal[(r + 1) * cols + c], true, dx, dy);
        traceEdge(ctx, vertical[r * (cols + 1) + c], true, dx, dy);
        ctx.closePath();
      },

      /** Adds every inner cut line once (to stroke a preview over a picture). */
      traceCuts(ctx) {
        for (const e of horizontal.concat(vertical)) {
          if (e.length === 4) continue;
          ctx.moveTo(e[0], e[1]);
          traceEdge(ctx, e, false, 0, 0);
        }
      },

      /** SVG path data of piece (c, r). */
      svgPath(c, r, dx = 0, dy = 0) {
        const n = (...v) => v.map((x) => +x.toFixed(2)).join(' ');
        let d = '';
        api.trace({
          moveTo: (x, y) => { d += 'M' + n(x, y); },
          lineTo: (x, y) => { d += 'L' + n(x, y); },
          bezierCurveTo: (...v) => { d += 'C' + n(...v); },
          closePath: () => { d += 'Z'; },
        }, c, r, dx, dy);
        return d;
      },

      /** Outline flattened to [x, y, x, y, ...], for hit tests. */
      polygon(c, r) {
        const pts = [];
        let px = 0, py = 0;
        const add = (x, y) => { pts.push(x, y); px = x; py = y; };
        api.trace({
          moveTo: add,
          lineTo: add,
          bezierCurveTo(ax, ay, bx, by, x, y) {
            const sx = px, sy = py;
            for (let i = 1; i <= 4; i++) {
              const t = i / 4, q = 1 - t;
              const k0 = q * q * q, k1 = 3 * q * q * t, k2 = 3 * q * t * t, k3 = t * t * t;
              add(k0 * sx + k1 * ax + k2 * bx + k3 * x, k0 * sy + k1 * ay + k2 * by + k3 * y);
            }
          },
          closePath() {},
        }, c, r);
        return pts;
      },
    };
    return api;
  }

  /** Distance from a point to a polygon: 0 inside. */
  function distanceToPolygon(pts, x, y) {
    let inside = false, best = Infinity;
    for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
      const ax = pts[j], ay = pts[j + 1], bx = pts[i], by = pts[i + 1];
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      const vx = bx - ax, vy = by - ay;
      const len2 = vx * vx + vy * vy;
      const t = len2 ? clamp(((x - ax) * vx + (y - ay) * vy) / len2, 0, 1) : 0;
      const ex = ax + vx * t - x, ey = ay + vy * t - y;
      best = Math.min(best, ex * ex + ey * ey);
    }
    return inside ? 0 : Math.sqrt(best);
  }

  // ---------------------------------------------------------------- piece sprites

  /**
   * Pre-renders all pieces. `S` is the number of atlas pixels per world unit. Tiles start on whole
   * picture pixels, so a placed piece is copied to the board layer without any resampling.
   */
  class PieceSheet {
    constructor(image, shape, lazy) {
      this.shape = shape;
      const { cols, rows, cellW, cellH, pad, width, height } = shape;
      const iw = image.naturalWidth || image.videoWidth || image.width;
      const ih = image.naturalHeight || image.videoHeight || image.height;

      // About the picture's own resolution, kept within a budget that phones can afford.
      const lowMemory = navigator.deviceMemory && navigator.deviceMemory <= 2;
      let longPx = clamp(Math.max(iw, ih), 1200, lowMemory ? 1300 : 1800);
      const areaPx = longPx * longPx * (Math.min(width, height) / Math.max(width, height));
      longPx *= Math.min(1, Math.sqrt((lowMemory ? 1.3e6 : 2.4e6) / areaPx));
      let S = longPx / LONG_SIDE;
      const biggest = Math.max(cellW, cellH) + 2 * pad;
      S = Math.min(S, (MAX_ATLAS - 8) / biggest);
      this.S = S;

      const margin = 3; // transparent pixels around a tile, against bleeding between neighbours
      this.margin = margin;
      this.tileW = Math.ceil((cellW + 2 * pad) * S) + 2 * margin + 1;
      this.tileH = Math.ceil((cellH + 2 * pad) * S) + 2 * margin + 1;
      this.tileW += this.tileW % 2; // even, so the half-size copy lines up
      this.tileH += this.tileH % 2;
      this.worldW = this.tileW / S;
      this.worldH = this.tileH / S;

      // Source picture at atlas scale.
      const source = makeCanvas(width * S, height * S);
      const sctx = source.getContext('2d');
      sctx.imageSmoothingQuality = 'high';
      sctx.drawImage(image, 0, 0, source.width, source.height);
      this.boardPxW = source.width;
      this.boardPxH = source.height;

      // Small copy for the ghost.
      this.ghost = makeCanvas(source.width / 2, source.height / 2);
      const gctx = this.ghost.getContext('2d');
      gctx.imageSmoothingQuality = 'high';
      gctx.drawImage(source, 0, 0, this.ghost.width, this.ghost.height);

      // Split the tiles over as many atlases as the size cap requires.
      const count = cols * rows;
      const perRow = clamp(Math.ceil(Math.sqrt((count * this.tileH) / this.tileW)), 1, Math.floor(MAX_ATLAS / this.tileW));
      const perCol = Math.floor(MAX_ATLAS / this.tileH);
      const perAtlas = perRow * perCol;
      this.atlases = [];
      this.tiles = new Array(count);
      this.job = this._build(source, count, perRow, perAtlas);
      if (!lazy) this.finish();
    }

    *_build(source, count, perRow, perAtlas) {
      for (let first = 0; first < count; first += perAtlas) {
        const n = Math.min(perAtlas, count - first);
        this.atlases.push(yield* this._renderAtlas(source, first, n, perRow));
      }
      freeCanvas(source);
    }

    /** Works for about `ms` milliseconds; true once every piece is cut. */
    work(ms) {
      const end = performance.now() + ms;
      while (this.job && performance.now() < end) if (this.job.next().done) this.job = null;
      return !this.job;
    }

    finish() { this.work(Infinity); }

    *_renderAtlas(source, first, n, perRow) {
      const { shape, S, tileW, tileH, margin } = this;
      const { cols, cellW, cellH, pad } = shape;
      const w = Math.min(n, perRow) * tileW, h = Math.ceil(n / perRow) * tileH;
      const full = makeCanvas(w, h);
      const Q = 0.25; // shadows are blurred, a quarter of the resolution is plenty
      const shadow = makeCanvas(Math.ceil(w * Q), Math.ceil(h * Q));
      const ctx = full.getContext('2d');
      const shx = shadow.getContext('2d');
      const mask = makeCanvas(shadow.width, shadow.height), mctx = mask.getContext('2d'); // all outlines, blurred in one go
      const pattern = ctx.createPattern(source, 'no-repeat');
      const cellPx = Math.min(cellW, cellH) * S;
      const bevel = clamp(cellPx * 0.02, 0.9, 4);
      const FAR = 20000; // the shadow caster is drawn off canvas, only its shadow lands on it
      const atlas = { full, half: null, shadow, Q };

      for (let k = 0; k < n; k++) {
        const index = first + k;
        const c = index % cols, r = (index / cols) | 0;
        const ax = (k % perRow) * tileW, ay = ((k / perRow) | 0) * tileH;
        const px = Math.floor((c * cellW - pad) * S) - margin; // tile origin in picture pixels
        const py = Math.floor((r * cellH - pad) * S) - margin;
        this.tiles[index] = { atlas, ax, ay, px, py, x: px / S, y: py / S };

        // Outline in atlas pixels, relative to the picture origin.
        const outline = new Path2D();
        const scaled = {
          moveTo: (x, y) => outline.moveTo(x * S, y * S),
          lineTo: (x, y) => outline.lineTo(x * S, y * S),
          bezierCurveTo: (a, b, d, e, f, g) => outline.bezierCurveTo(a * S, b * S, d * S, e * S, f * S, g * S),
          closePath: () => outline.closePath(),
        };
        shape.trace(scaled, c, r);
        // Everything around the piece: filled with an offset it leaves a thin rim inside the piece.
        const around = new Path2D(outline);
        around.rect(px - 20, py - 20, tileW + 40, tileH + 40);

        ctx.save();
        ctx.beginPath();
        ctx.rect(ax, ay, tileW, tileH);
        ctx.clip();
        ctx.translate(ax - px, ay - py);
        ctx.fillStyle = ctx.strokeStyle = pattern;
        ctx.fill(outline);
        ctx.lineWidth = 0.9; // hides the background in the seams between joined pieces
        ctx.stroke(outline);
        ctx.clip(outline);
        for (const [offset, light, dark] of [[bevel * 1.7, 0.16, 0.14], [bevel * 0.75, 0.38, 0.3]]) {
          ctx.save();
          ctx.translate(offset, offset);
          ctx.fillStyle = `rgba(255,255,255,${light})`;
          ctx.fill(around, 'evenodd');
          ctx.translate(-2 * offset, -2 * offset);
          ctx.fillStyle = `rgba(10,6,30,${dark})`;
          ctx.fill(around, 'evenodd');
          ctx.restore();
        }
        ctx.strokeStyle = 'rgba(20,12,40,0.38)';
        ctx.lineWidth = Math.max(1, bevel * 0.55);
        ctx.stroke(outline);
        ctx.restore();

        mctx.setTransform(Q, 0, 0, Q, (ax - px) * Q, (ay - py) * Q);
        mctx.fill(outline);
        yield;
      }

      // One blur for the whole sheet instead of one per piece: much faster on phones.
      shx.shadowColor = '#120A28';
      shx.shadowBlur = clamp(cellPx * 0.05 * Q, 1, 5);
      shx.shadowOffsetX = FAR;
      shx.drawImage(mask, -FAR, 0);
      freeCanvas(mask);

      // Half-size copy: sharper and faster than shrinking the full atlas on every frame.
      atlas.half = makeCanvas(w / 2, h / 2);
      const hctx = atlas.half.getContext('2d');
      hctx.imageSmoothingQuality = 'high';
      hctx.drawImage(full, 0, 0, atlas.half.width, atlas.half.height);
      return atlas;
    }

    /** Draws a piece at offset (dx,dy). ctx is in device pixels; k = device px per world unit. */
    draw(ctx, index, dx, dy, k, ox, oy) {
      const t = this.tiles[index];
      const half = k < this.S * 0.62;
      const m = half ? 0.5 : 1;
      ctx.drawImage(half ? t.atlas.half : t.atlas.full,
        t.ax * m, t.ay * m, this.tileW * m, this.tileH * m,
        (t.x + dx) * k + ox, (t.y + dy) * k + oy, this.worldW * k, this.worldH * k);
    }

    drawShadow(ctx, index, dx, dy, k, ox, oy) {
      const t = this.tiles[index], Q = t.atlas.Q;
      ctx.drawImage(t.atlas.shadow, t.ax * Q, t.ay * Q, this.tileW * Q, this.tileH * Q,
        (t.x + dx) * k + ox, (t.y + dy) * k + oy, this.worldW * k, this.worldH * k);
    }

    /** Copies a piece, pixel for pixel, on the board layer. */
    stamp(ctx, index) {
      const t = this.tiles[index];
      ctx.drawImage(t.atlas.full, t.ax, t.ay, this.tileW, this.tileH, t.px, t.py, this.tileW, this.tileH);
    }

    destroy() {
      for (const a of this.atlases) [a.full, a.half, a.shadow].forEach(freeCanvas);
      freeCanvas(this.ghost);
      this.atlases = [];
    }
  }

  // ---------------------------------------------------------------- table layout

  /**
   * Finds the smallest table with the viewport's proportions that holds the board in its centre and
   * `count` pieces around it. The free area is four strips; portrait screens give the full width to
   * the strips above and below, landscape screens give the full height to the ones at the sides.
   */
  function planTable(boardW, boardH, cellW, cellH, count, aspect) {
    const unit = Math.min(cellW, cellH);
    const gap = unit * 0.2, border = unit * 0.12;

    const stripsFor = (W, H) => {
      const sx = (W - boardW) / 2, sy = (H - boardH) / 2; // free space on each side
      const L = -sx + border, R = boardW + sx - border, T = -sy + border, B = boardH + sy - border;
      const inL = -gap, inR = boardW + gap, inT = -gap, inB = boardH + gap;
      return sx > sy
        ? [[L, T, inL, B], [inR, T, R, B], [inL, T, inR, inT], [inL, inB, inR, B]]
        : [[L, T, R, inT], [L, inB, R, B], [L, inT, inL, inB], [inR, inT, R, inB]];
    };
    const plan = (spacing) => {
      let W = boardW + unit * 0.9, H = boardH + unit * 0.9;
      if (W / H < aspect) W = H * aspect; else H = W / aspect;
      for (;;) {
        let capacity = 0;
        const strips = stripsFor(W, H).map(([x0, y0, x1, y1]) => {
          const nx = Math.max(0, Math.floor((x1 - x0) / (cellW * spacing)));
          const ny = Math.max(0, Math.floor((y1 - y0) / (cellH * spacing)));
          capacity += nx * ny;
          return { x0, y0, x1, y1, nx, ny };
        });
        if (capacity >= count) {
          return { x0: (boardW - W) / 2, y0: (boardH - H) / 2, x1: (boardW + W) / 2, y1: (boardH + H) / 2, strips, capacity };
        }
        W *= 1.015;
        H *= 1.015;
      }
    };

    // Prefer airy spacing as long as it does not make the board noticeably smaller.
    const tight = plan(1.24);
    for (const spacing of [1.65, 1.55, 1.45, 1.35]) {
      const p = plan(spacing);
      if (p.x1 - p.x0 <= (tight.x1 - tight.x0) * 1.1) return p;
    }
    return tight;
  }

  /** At least `count` (or as many as fit) piece centres, spread evenly over the strips of a table. */
  function tableSlots(table, count, cellW, cellH, rng) {
    count = Math.min(count, table.capacity);
    const slots = [];
    let left = count, capacityLeft = table.capacity;
    for (const s of table.strips) {
      const cap = s.nx * s.ny;
      const k = Math.min(cap, Math.ceil((left * cap) / Math.max(1, capacityLeft)));
      capacityLeft -= cap;
      left -= k;
      if (k <= 0) continue;
      // The grid with the squarest slots that holds k pieces.
      const w = s.x1 - s.x0, h = s.y1 - s.y0;
      let best = null;
      for (let ny = 1; ny <= s.ny; ny++) {
        const nx = Math.ceil(k / ny);
        if (nx > s.nx) continue;
        const cost = Math.abs(Math.log((w / nx / cellW) / (h / ny / cellH))) + (nx * ny - k) * 0.01;
        if (!best || cost < best.cost) best = { nx, ny, cost };
      }
      const sw = w / best.nx, sh = h / best.ny;
      const jx = clamp((sw - cellW * 1.3) / 2, cellW * 0.03, cellW * 0.3);
      const jy = clamp((sh - cellH * 1.3) / 2, cellH * 0.03, cellH * 0.3);
      const cells = [];
      for (let i = 0; i < best.nx * best.ny; i++) {
        cells.push({
          x: s.x0 + ((i % best.nx) + 0.5) * sw + (rng() * 2 - 1) * jx,
          y: s.y0 + (((i / best.nx) | 0) + 0.5) * sh + (rng() * 2 - 1) * jy,
        });
      }
      slots.push(...shuffled(cells, rng).slice(0, k));
    }
    return slots;
  }

  // ---------------------------------------------------------------- the game

  class JigsawGame {
    /**
     * @param {HTMLCanvasElement} canvas sized by CSS
     * @param {object} options image, cols, rows, seed, state?, theme?, insets?, onProgress?, onChange?,
     *   onComplete?, onSound?. `insets` {top,right,bottom,left} in CSS px is room that fit() keeps free
     *   for bars floating over the canvas.
     */
    constructor(canvas, options) {
      const o = options || {};
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.callbacks = {
        progress: o.onProgress, change: o.onChange, complete: o.onComplete, sound: o.onSound,
      };
      this.theme = Object.assign({}, DEFAULT_THEME, o.theme);
      this.insets = Object.assign({ top: 0, right: 0, bottom: 0, left: 0 }, o.insets);

      const state = JigsawGame._usableState(o.state, o.cols, o.rows);
      this.cols = o.cols;
      this.rows = o.rows;
      this.seed = state ? state.seed : (o.seed == null ? Math.floor(Math.random() * 1e9) : o.seed);
      this.total = this.cols * this.rows;

      const iw = o.image.naturalWidth || o.image.videoWidth || o.image.width;
      const ih = o.image.naturalHeight || o.image.videoHeight || o.image.height;
      if (!iw || !ih) throw new Error('JigsawGame: the image is not loaded');
      const aspect = iw / ih;
      this.boardW = aspect >= 1 ? LONG_SIDE : LONG_SIDE * aspect;
      this.boardH = this.boardW / aspect;

      const ready = o.prepared && o.prepared.cols === this.cols && o.prepared.rows === this.rows && o.prepared.seed === this.seed && o.prepared.sheet ? o.prepared : null;
      this.shape = ready ? ready.shape : cut({ cols: this.cols, rows: this.rows, width: this.boardW, height: this.boardH, seed: this.seed });
      this.cellW = this.shape.cellW;
      this.cellH = this.shape.cellH;
      this.unit = Math.min(this.cellW, this.cellH);
      this.sheet = ready ? ready.sheet : new PieceSheet(o.image, this.shape);
      this.sheet.finish();

      this.boardLayer = makeCanvas(this.sheet.boardPxW, this.sheet.boardPxH);
      this.staticLayer = makeCanvas(1, 1);

      this.pieces = [];
      for (let i = 0; i < this.total; i++) {
        const c = i % this.cols, r = (i / this.cols) | 0;
        this.pieces.push({
          i, c, r,
          cx: (c + 0.5) * this.cellW, cy: (r + 0.5) * this.cellH, // solved centre
          border: c === 0 || r === 0 || c === this.cols - 1 || r === this.rows - 1,
          poly: this.shape.polygon(c, r),
          group: null,     // null once placed
          flight: null,    // running animation, if any
        });
      }
      this.groups = [];    // loose groups {dx, dy, pieces}, bottom to top
      this.placed = 0;
      this.complete = false;
      this.ghost = false;
      this.edgesOnly = false;

      this.table = null;   // see planTable
      this.view = { s: 1, x: 0, y: 0 };
      this.fitScale = 1;
      this.atFit = true;
      this.vw = this.vh = 0;
      this.dpr = 1;

      this.flights = [];
      this.flashes = [];
      this.viewAnim = null;
      this.shine = null;
      this.drag = null;
      this.pointers = new Map();
      this.gesture = null; // 'drag' | 'pan' | 'pinch'
      this.staticDirty = true;
      this.staticCost = 0;
      this.staticTime = 0;
      this.staticView = null;
      this.lastDragRect = null;
      this.raf = 0;
      this.changeTimer = 0;
      this.destroyed = false;
      this.motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

      if (state) this._restore(state);
      this._listen();
      this.resize();
      // Callbacks may use the variable that receives this object, so wait for the assignment.
      Promise.resolve().then(() => { if (!this.destroyed) this._progress(); });
    }

    // ------------------------------------------------------------ public API

    /** Call after a size change that the engine cannot see; it already watches the canvas itself. */
    resize() {
      if (this.destroyed) return;
      const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
      if (!w || !h) return; // hidden for now: the ResizeObserver calls again
      const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
      const first = !this.vw;
      if (w === this.vw && h === this.vh && dpr === this.dpr) return;

      // What was in the middle stays in the middle.
      const mid = this._toWorld(this.vw / 2, this.vh / 2);
      const zoom = this.view.s / this.fitScale;
      this.vw = w;
      this.vh = h;
      this.dpr = dpr;
      this.canvas.width = this.staticLayer.width = Math.round(w * dpr);
      this.canvas.height = this.staticLayer.height = Math.round(h * dpr);

      this._layoutTable();
      const fit = this._fitView();
      this.fitScale = fit.s;
      this.viewAnim = null;
      if (first || this.atFit) {
        this.view = fit;
      } else {
        const s = this._clampScale(fit.s * zoom);
        this.view = this._clampView({ s, x: w / 2 - mid.x * s, y: h / 2 - mid.y * s });
      }
      this._drawStaticSoon();
      // A resized canvas is blank until it is painted: do it now, not one frame later.
      this._frame(performance.now());
    }

    setGhost(on) {
      this.ghost = !!on;
      this._drawStaticSoon();
    }

    /** Hides the loose pieces that have no straight side (groups holding a border piece stay). */
    setEdgesOnly(on) {
      this.edgesOnly = !!on;
      this._drawStaticSoon();
    }

    /** Puts single loose pieces back around the board. Groups already joined stay where they are. */
    shuffle() {
      if (this.complete || !this.table) return;
      this._cancelDrag();
      const singles = this.groups.filter((g) => g.pieces.length === 1);
      this._scatter(singles, Math.random, this.groups.filter((g) => g.pieces.length > 1), 480);
      this._sound('pick');
      this._changed();
    }

    /** Brings one loose piece (with the group it belongs to) home. Returns false if none is left. */
    hint() {
      if (this.complete || !this.groups.length || !this.table) return false;
      this._cancelDrag();
      // Best first: visible, next to a placed piece, border, single.
      let best = null, bestScore = -1;
      for (const g of this.groups) {
        const p = g.pieces[(Math.random() * g.pieces.length) | 0];
        const score = (this._visible(g) ? 100 : 0)
          + (this._neighbours(p).some((q) => !q.group) ? 20 : 0)
          + (p.border ? 10 : 0) + (g.pieces.length === 1 ? 5 : 0) + Math.random() * 4;
        if (score > bestScore) { bestScore = score; best = g; }
      }
      const p = best.pieces[0];
      const at = this._toScreen(p.cx, p.cy);
      if (at.x < 20 || at.y < 20 || at.x > this.vw - 20 || at.y > this.vh - 20) this.fit();
      this._place(best, 700, easeInOut);
      this._changed();
      return true;
    }

    /** Zooms around the centre of the screen. */
    zoomBy(factor) {
      if (!this.table) return;
      const from = this.viewAnim ? this.viewAnim.to : this.view;
      this._animateView(this._zoomed(from, factor, this.vw / 2, this.vh / 2), 180);
    }

    /** Shows the whole table, or just the picture once it is complete. */
    fit() {
      if (!this.table) return;
      this._animateView(this._fitView(), 260);
      this.atFit = true;
    }

    /**
     * Compact JSON. `loose` lists the groups from bottom to top as [dx, dy, piece, piece, ...], the
     * offset from home being in thousandths of a cell, so nothing depends on the screen.
     */
    getState() {
      const placed = [];
      for (const p of this.pieces) if (!p.group) placed.push(p.i);
      const loose = this.groups.map((g) => [
        Math.round((g.dx / this.cellW) * 1000), Math.round((g.dy / this.cellH) * 1000), ...g.pieces.map((p) => p.i),
      ]);
      return { v: 1, seed: this.seed, cols: this.cols, rows: this.rows, placed, loose };
    }

    setTheme(theme) {
      Object.assign(this.theme, theme);
      this._drawStaticSoon();
    }

    /** Room for floating bars, see the constructor. */
    setInsets(insets) {
      Object.assign(this.insets, insets);
      if (!this.vw) return;
      const wasFit = this.atFit;
      this._layoutTable();
      this.fitScale = this._fitView().s;
      if (wasFit) { this.view = this._fitView(); this.viewAnim = null; }
      this._drawStaticSoon();
    }

    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      cancelAnimationFrame(this.raf);
      clearTimeout(this.changeTimer);
      this._unlisten();
      this.sheet.destroy();
      freeCanvas(this.boardLayer);
      freeCanvas(this.staticLayer);
      this.flights = [];
      this.flashes = [];
      this.pointers.clear();
      this.callbacks = {};
    }

    /**
     * Grid for a requested number of pieces: near-square pieces, count as close as possible.
     * Returns {cols, rows, count}; count = cols * rows is the real number of pieces.
     */
    static gridFor(pieces, aspect) {
      const known = GRIDS_4_3[pieces];
      if (known) {
        if (Math.abs(Math.log(aspect / (4 / 3))) < 0.03) return { cols: known[0], rows: known[1], count: pieces };
        if (Math.abs(Math.log(aspect / (3 / 4))) < 0.03) return { cols: known[1], rows: known[0], count: pieces };
      }
      let best = null;
      const ideal = Math.sqrt(pieces * aspect);
      for (let cols = Math.max(2, Math.floor(ideal * 0.6)); cols <= Math.ceil(ideal * 1.6) + 1; cols++) {
        for (const rows of [Math.floor(pieces / cols), Math.ceil(pieces / cols)]) {
          if (rows < 2) continue;
          const cost = Math.abs(Math.log((cols * rows) / pieces)) + 0.35 * Math.abs(Math.log((aspect * rows) / cols));
          if (!best || cost < best.cost) best = { cols, rows, cost };
        }
      }
      if (!best) best = { cols: Math.max(2, Math.round(pieces / 2)), rows: 2 };
      return { cols: best.cols, rows: best.rows, count: best.cols * best.rows };
    }

    static cut(options) { return cut(options); }

    /**
     * Cuts the pieces ahead of time, in short slices that leave the page responsive. Pass the result
     * as `prepared` with the same cols, rows and seed; `done` resolves when all pieces are ready.
     */
    static prepare({ image, cols, rows, seed }) {
      const aspect = image.naturalWidth / image.naturalHeight, w = aspect >= 1 ? LONG_SIDE : LONG_SIDE * aspect;
      const shape = cut({ cols, rows, width: w, height: w / aspect, seed });
      const p = { cols, rows, seed, shape, sheet: new PieceSheet(image, shape, true), hurry: false };
      p.done = new Promise((resolve) => {
        const step = () => { if (!p.sheet || p.sheet.work(p.hurry ? 60 : 10)) resolve(); else setTimeout(step, p.hurry ? 0 : 4); };
        setTimeout(step, 60);
      });
      p.cancel = () => { if (p.sheet) { p.sheet.job = null; p.sheet.destroy(); p.sheet = null; } };
      return p;
    }

    /** Paints a picture with its cut lines on a canvas (preview of a piece count). */
    static drawPieceSheet(canvas, { image, cols, rows, seed = 1, color = 'rgba(255,255,255,0.85)', lineWidth }) {
      const ctx = canvas.getContext('2d');
      const w = canvas.width, h = canvas.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, 0, 0, w, h);
      const shape = cut({ cols, rows, width: w, height: h, seed });
      const lw = lineWidth || clamp((Math.min(shape.cellW, shape.cellH)) * 0.03, 0.6, 3);
      ctx.beginPath();
      shape.traceCuts(ctx);
      ctx.lineWidth = lw * 2;
      ctx.strokeStyle = 'rgba(20,12,40,0.35)';
      ctx.stroke();
      ctx.lineWidth = lw;
      ctx.strokeStyle = color;
      ctx.stroke();
    }

    // ------------------------------------------------------------ state

    static _usableState(state, cols, rows) {
      const ok = state && state.v === 1 && state.cols === cols && state.rows === rows && state.seed != null
        && Array.isArray(state.placed) && Array.isArray(state.loose);
      return ok ? state : null;
    }

    _restore(state) {
      const seen = new Set();
      const take = (i) => {
        if (!Number.isInteger(i) || i < 0 || i >= this.total || seen.has(i)) return null;
        seen.add(i);
        return this.pieces[i];
      };
      const bctx = this.boardLayer.getContext('2d');
      for (const i of state.placed) {
        if (take(i)) { this.placed++; this.sheet.stamp(bctx, i); }
      }
      for (const entry of state.loose) {
        if (!Array.isArray(entry) || !Number.isFinite(entry[0]) || !Number.isFinite(entry[1])) continue;
        const pieces = entry.slice(2).map(take).filter(Boolean);
        if (pieces.length) this._addGroup((entry[0] / 1000) * this.cellW, (entry[1] / 1000) * this.cellH, pieces);
      }
      // A damaged save may miss pieces: _layoutTable finds room for these.
      for (const p of this.pieces) if (!seen.has(p.i)) this._addGroup(NaN, NaN, [p]);
      this.complete = this.placed === this.total;
    }

    _addGroup(dx, dy, pieces) {
      const g = { dx, dy, pieces };
      for (const p of pieces) p.group = g;
      this.groups.push(g);
      return g;
    }

    // ------------------------------------------------------------ table and view

    _innerSize() {
      const { top, right, bottom, left } = this.insets;
      return { w: Math.max(50, this.vw - left - right), h: Math.max(50, this.vh - top - bottom) };
    }

    /** Chooses the table for the current viewport and gives every piece a place on it. */
    _layoutTable() {
      const { w, h } = this._innerSize();
      const next = planTable(this.boardW, this.boardH, this.cellW, this.cellH, this.total, w / h);
      const scaleOf = (t) => Math.min(w / (t.x1 - t.x0), h / (t.y1 - t.y0));
      // Small changes (a browser bar sliding away) must not disturb the player's arrangement.
      if (this.table && scaleOf(this.table) > scaleOf(next) * 0.85) return;
      this.table = next;

      if (!this.groups.length && !this.placed) { // new game
        const order = shuffled(this.pieces, makeRng(this.seed + ':order'));
        this._scatter(order.map((p) => this._addGroup(0, 0, [p])), makeRng(this.seed + ':table'), [], 0);
        return;
      }
      // Restored or turned screen: only what fell off the new table is moved.
      const lost = [], kept = [];
      for (const g of this.groups) (this._onTable(g) ? kept : lost).push(g);
      const singles = lost.filter((g) => g.pieces.length === 1);
      for (const g of lost) {
        if (g.pieces.length > 1) { this._pullOnTable(g); kept.push(g); }
      }
      this._scatter(singles, Math.random, kept, 0);
    }

    _onTable(g) {
      const t = this.table, m = this.unit * 0.3;
      return g.pieces.every((p) => {
        const x = p.cx + g.dx, y = p.cy + g.dy;
        return x > t.x0 + m && x < t.x1 - m && y > t.y0 + m && y < t.y1 - m; // false for NaN too
      });
    }

    _pullOnTable(g) {
      const t = this.table, b = this._groupBox(g);
      const pull = (lo, hi, min, max) => (hi - lo > max - min ? (min + max - lo - hi) / 2 : lo < min ? min - lo : hi > max ? max - hi : 0);
      g.dx += pull(b.x0, b.x1, t.x0, t.x1);
      g.dy += pull(b.y0, b.y1, t.y0, t.y1);
    }

    /** Moves groups of one piece to free spots around the board, avoiding `obstacles` if possible. */
    _scatter(singles, rng, obstacles, duration) {
      if (!singles.length) return;
      const taken = [];
      for (const g of obstacles) for (const p of g.pieces) taken.push([p.cx + g.dx, p.cy + g.dy]);
      const isFree = (s) => !taken.some(([x, y]) => Math.abs(x - s.x) < this.cellW * 0.95 && Math.abs(y - s.y) < this.cellH * 0.95);
      let slots = [];
      for (let want = singles.length; ; want = Math.ceil(want * 1.25) + 1) {
        slots = tableSlots(this.table, want, this.cellW, this.cellH, rng);
        const free = taken.length ? slots.filter(isFree) : slots;
        if (free.length >= singles.length) { slots = free; break; }
        if (want >= this.table.capacity) { // crowded: free spots first, then share
          slots = free.concat(slots.filter((s) => !free.includes(s)));
          break;
        }
      }
      slots = shuffled(slots.slice(0, Math.max(singles.length, 1)), rng);
      singles.forEach((g, i) => {
        const p = g.pieces[0], s = slots[i % slots.length];
        const fromX = g.dx, fromY = g.dy;
        g.dx = s.x - p.cx;
        g.dy = s.y - p.cy;
        if (duration) this._fly(g.pieces, fromX, fromY, g.dx, g.dy, duration, easeInOut, null, Math.random() * 140);
      });
      this._drawStaticSoon();
    }

    _groupBox(g) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of g.pieces) {
        x0 = Math.min(x0, p.cx); x1 = Math.max(x1, p.cx);
        y0 = Math.min(y0, p.cy); y1 = Math.max(y1, p.cy);
      }
      const mx = this.cellW / 2 + this.shape.pad, my = this.cellH / 2 + this.shape.pad;
      return { x0: x0 - mx + g.dx, y0: y0 - my + g.dy, x1: x1 + mx + g.dx, y1: y1 + my + g.dy };
    }

    _toWorld(x, y) { return { x: (x - this.view.x) / this.view.s, y: (y - this.view.y) / this.view.s }; }
    _toScreen(x, y) { return { x: x * this.view.s + this.view.x, y: y * this.view.s + this.view.y }; }

    _fitView() {
      const { w, h } = this._innerSize();
      const m = this.unit * 0.25;
      const t = this.complete
        ? { x0: -m, y0: -m, x1: this.boardW + m, y1: this.boardH + m }
        : this.table;
      const s = Math.min(w / (t.x1 - t.x0), h / (t.y1 - t.y0));
      return {
        s,
        x: this.insets.left + w / 2 - ((t.x0 + t.x1) / 2) * s,
        y: this.insets.top + h / 2 - ((t.y0 + t.y1) / 2) * s,
      };
    }

    _clampScale(s) {
      const max = Math.max(this.fitScale * 3, 110 / this.unit);
      return clamp(s, this.fitScale * 0.85, max);
    }

    /** Keeps the table under the screen, with a little slack at the borders. */
    _clampView(v) {
      const t = this.table, { w, h } = this._innerSize();
      const axis = (pos, size, inset, lo, hi) => {
        const centre = (inset + size / 2 - pos) / v.s;
        const reach = (size / v.s / 2) * 0.7;
        const c = lo + reach > hi - reach ? (lo + hi) / 2 : clamp(centre, lo + reach, hi - reach);
        return inset + size / 2 - c * v.s;
      };
      return { s: v.s, x: axis(v.x, w, this.insets.left, t.x0, t.x1), y: axis(v.y, h, this.insets.top, t.y0, t.y1) };
    }

    _zoomed(v, factor, x, y) {
      const s = this._clampScale(v.s * factor), k = s / v.s;
      return this._clampView({ s, x: x - (x - v.x) * k, y: y - (y - v.y) * k });
    }

    _setView(v) {
      this.view = v;
      this.atFit = false;
      this._drawStaticSoon();
    }

    _animateView(to, duration) {
      this.atFit = false;
      if (this._reducedMotion()) {
        this.viewAnim = null;
        this.view = to;
      } else {
        this.viewAnim = { from: this.view, to, start: performance.now(), duration };
      }
      this._drawStaticSoon();
    }

    // ------------------------------------------------------------ rules

    _neighbours(p) {
      const out = [], { cols, rows, pieces } = this;
      if (p.c > 0) out.push(pieces[p.i - 1]);
      if (p.c < cols - 1) out.push(pieces[p.i + 1]);
      if (p.r > 0) out.push(pieces[p.i - cols]);
      if (p.r < rows - 1) out.push(pieces[p.i + cols]);
      return out;
    }

    _visible(g) {
      return !this.edgesOnly || g.pieces.some((p) => p.border);
    }

    /** How far off a piece may be, in world units: more forgiving when it is tiny on screen. */
    _tolerance() {
      return clamp(12 / this.view.s, this.unit * 0.24, this.unit * 0.42);
    }

    /** A group was let go: lock it home, or join it to neighbours. */
    _drop(g) {
      const tol = this._tolerance();
      if (Math.hypot(g.dx, g.dy) < tol) {
        this._place(g, 130, easeOut);
        return;
      }
      // Closest matching neighbour first: g moves to it. Others in reach are then drawn to g.
      let target = null, best = tol;
      const inReach = new Set();
      for (const p of g.pieces) {
        for (const q of this._neighbours(p)) {
          const n = q.group;
          if (!n || n === g || !this._visible(n)) continue;
          const d = Math.hypot(n.dx - g.dx, n.dy - g.dy);
          if (d >= tol) continue;
          inReach.add(n);
          if (d < best) { best = d; target = n; }
        }
      }
      if (!target) return;
      const { dx, dy } = target;
      const joined = [];
      for (const n of [g, ...inReach]) {
        this._land(n);
        if (n.dx !== dx || n.dy !== dy) this._fly(n.pieces.slice(), n.dx, n.dy, dx, dy, 110, easeOut);
        if (n !== g) {
          joined.push(...n.pieces);
          this.groups.splice(this.groups.indexOf(n), 1);
        }
      }
      const moved = g.pieces.slice();
      g.dx = dx;
      g.dy = dy;
      for (const p of joined) { p.group = g; g.pieces.push(p); }
      this._flash(moved, dx, dy, 110);
      this._sound('snap');
      if (Math.hypot(dx, dy) < tol) this._place(g, 130, easeOut);
    }

    /** Locks a group on the board. The rules change at once, the picture follows when it lands. */
    _place(g, duration, ease) {
      const { pieces, dx, dy } = g;
      this._land(g);
      this.groups.splice(this.groups.indexOf(g), 1);
      for (const p of pieces) p.group = null;
      this.placed += pieces.length;
      this._fly(pieces, dx, dy, 0, 0, duration, ease, () => {
        const bctx = this.boardLayer.getContext('2d');
        for (const p of pieces) this.sheet.stamp(bctx, p.i);
        this._flash(pieces, 0, 0, 0);
        this._sound('snap');
        this._progress();
        if (this.placed === this.total && !this.flights.some((f) => f.onEnd)) this._finish();
      });
    }

    _finish() {
      this.complete = true;
      this.fitScale = this._fitView().s;
      this.fit();
      this._sound('done');
      this._changed();
      this.shine = { start: performance.now() + (this._reducedMotion() ? 0 : 280), duration: this._reducedMotion() ? 0 : 1100 };
      this._drawStaticSoon();
    }

    // ------------------------------------------------------------ animations

    _reducedMotion() { return !!(this.motionQuery && this.motionQuery.matches); }

    _fly(pieces, x0, y0, x1, y1, duration, ease, onEnd, delay) {
      const still = this._reducedMotion();
      const f = {
        pieces, x0, y0, x1, y1, ease: ease || easeOut, onEnd: onEnd || null,
        start: performance.now() + (still ? 0 : delay || 0), duration: still ? 0 : duration,
      };
      for (const p of pieces) p.flight = f;
      this.flights.push(f);
      this._drawStaticSoon();
    }

    /** Stops the animation of loose pieces: they are where the rules say they are. */
    _land(g) {
      for (const p of g.pieces) {
        if (!p.flight) continue;
        const i = this.flights.indexOf(p.flight);
        if (i >= 0) this.flights.splice(i, 1);
        for (const q of p.flight.pieces) q.flight = null;
      }
      this._drawStaticSoon();
    }

    _flash(pieces, dx, dy, delay) {
      if (this._reducedMotion() || pieces.length > 60) return;
      this.flashes.push({ pieces, dx, dy, start: performance.now() + delay, duration: 320 });
      this._request();
    }

    _sound(kind) { if (this.callbacks.sound) this.callbacks.sound(kind); }
    _progress() { if (this.callbacks.progress) this.callbacks.progress({ placed: this.placed, total: this.total }); }

    _changed() {
      clearTimeout(this.changeTimer);
      this.changeTimer = setTimeout(() => this._flushChange(), 400);
    }

    _flushChange() {
      if (!this.changeTimer) return;
      clearTimeout(this.changeTimer);
      this.changeTimer = 0;
      if (this.callbacks.change) this.callbacks.change();
    }

    // ------------------------------------------------------------ painting

    _request() {
      if (!this.raf && !this.destroyed) this.raf = requestAnimationFrame((t) => { this.raf = 0; this._frame(t); });
    }

    _drawStaticSoon() {
      this.staticDirty = true;
      this._request();
    }

    _frame(now) {
      if (this.destroyed || !this.vw) return;

      if (this.viewAnim) {
        const a = this.viewAnim, t = clamp((now - a.start) / a.duration, 0, 1), e = easeInOut(t);
        const mix = (k) => a.from[k] + (a.to[k] - a.from[k]) * e;
        this.view = { s: mix('s'), x: mix('x'), y: mix('y') };
        this.staticDirty = true;
        if (t === 1) this.viewAnim = null;
      }
      if (this.drag && this.drag.moved) this._edgePan(now);
      if (this.drag) this._updateDrag();

      // Landed pieces go back to the static layer.
      const ended = this.flights.filter((f) => now >= f.start + f.duration);
      if (ended.length) {
        this.flights = this.flights.filter((f) => !ended.includes(f));
        for (const f of ended) {
          for (const p of f.pieces) if (p.flight === f) p.flight = null;
          if (f.onEnd) f.onEnd();
          if (this.destroyed) return; // a callback may close the game
        }
        this.staticDirty = true;
      }
      this.flashes = this.flashes.filter((f) => now < f.start + f.duration);

      const ctx = this.ctx, W = this.canvas.width, H = this.canvas.height;
      const k = this.view.s * this.dpr, ox = this.view.x * this.dpr, oy = this.view.y * this.dpr;
      const busy = this.flights.length || this.flashes.length || this.shine;
      const wasDirty = this.staticDirty;
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      if (this.staticDirty) {
        // On a slow device, zooming and panning stretch the last picture between two real repaints.
        const moving = this.gesture === 'pan' || this.gesture === 'pinch' || this.viewAnim;
        if (moving && this.staticView && this.staticCost > 9 && now - this.staticTime < 110) {
          const v = this.staticView, z = this.view.s / v.s;
          ctx.fillStyle = this.theme.table;
          ctx.fillRect(0, 0, W, H);
          ctx.drawImage(this.staticLayer, ox - v.x * this.dpr * z, oy - v.y * this.dpr * z, W * z, H * z);
          this._drawMoving(ctx, now, k, ox, oy);
          this.lastDragRect = null;
          this._request(); // the real repaint is still due
          return;
        }
        const t0 = performance.now();
        this._paintStatic();
        this.staticCost = performance.now() - t0;
        this.staticTime = now;
        this.staticDirty = false;
      }

      if (!wasDirty && !busy && this.drag && this.lastDragRect) {
        // Plain drag: repair only the old and new places of the moving group.
        const next = this._dragRect(k, ox, oy), prev = this.lastDragRect;
        const x0 = clamp(Math.min(next[0], prev[0]), 0, W), y0 = clamp(Math.min(next[1], prev[1]), 0, H);
        const x1 = clamp(Math.max(next[2], prev[2]), 0, W), y1 = clamp(Math.max(next[3], prev[3]), 0, H);
        if (x1 > x0 && y1 > y0) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(x0, y0, x1 - x0, y1 - y0);
          ctx.clip();
          ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
          ctx.drawImage(this.staticLayer, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
          this._drawMoving(ctx, now, k, ox, oy);
          ctx.restore();
        }
        this.lastDragRect = next;
      } else {
        ctx.clearRect(0, 0, W, H);
        ctx.drawImage(this.staticLayer, 0, 0);
        this._drawMoving(ctx, now, k, ox, oy);
        this.lastDragRect = this.drag ? this._dragRect(k, ox, oy) : null;
      }

      if (this.shine && now >= this.shine.start + this.shine.duration) {
        this.shine = null;
        this._request(); // one clean frame without the light
        if (this.callbacks.complete) this.callbacks.complete();
        return;
      }
      if (this.flights.length || this.flashes.length || this.shine || this.viewAnim || (this.drag && this.drag.panning)) this._request();
    }

    /** Table, board, placed pieces and resting loose pieces. */
    _paintStatic() {
      const ctx = this.staticLayer.getContext('2d');
      const W = this.staticLayer.width, H = this.staticLayer.height, dpr = this.dpr;
      const k = this.view.s * dpr, ox = this.view.x * dpr, oy = this.view.y * dpr;
      const bw = this.boardW * k, bh = this.boardH * k;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = this.theme.table;
      ctx.fillRect(0, 0, W, H);

      // The board, slightly larger than the picture.
      const rim = Math.max(2 * dpr, this.unit * 0.05 * k);
      ctx.fillStyle = this.theme.board;
      ctx.fillRect(ox - rim, oy - rim, bw + 2 * rim, bh + 2 * rim);
      ctx.strokeStyle = this.theme.outline;
      ctx.lineWidth = Math.max(1.5 * dpr, rim * 0.45);
      ctx.lineJoin = 'round';
      ctx.strokeRect(ox - rim, oy - rim, bw + 2 * rim, bh + 2 * rim);
      ctx.imageSmoothingQuality = 'high';
      if (this.ghost && !this.complete) {
        ctx.globalAlpha = 0.3;
        ctx.drawImage(this.sheet.ghost, ox, oy, bw, bh);
        ctx.globalAlpha = 1;
      }
      if (this.placed) ctx.drawImage(this.boardLayer, ox, oy, bw, bh);
      ctx.imageSmoothingQuality = 'low';

      const held = this.drag && this.drag.group;
      for (const g of this.groups) {
        if (g !== held && this._visible(g)) this._drawPieces(ctx, g.pieces, g.dx, g.dy, k, ox, oy, false, true);
      }
      this.staticView = { ...this.view };
    }

    /** All shadows of a group first, so that none falls on a joined neighbour. */
    _drawPieces(ctx, pieces, dx, dy, k, ox, oy, lifted, skipFlying) {
      const W = this.canvas.width, H = this.canvas.height;
      const rx = (this.cellW / 2 + this.shape.pad * 1.6) * k, ry = (this.cellH / 2 + this.shape.pad * 1.6) * k;
      const list = [];
      for (const p of pieces) {
        if (skipFlying && p.flight) continue;
        const x = (p.cx + dx) * k + ox, y = (p.cy + dy) * k + oy;
        if (x + rx > 0 && y + ry > 0 && x - rx < W && y - ry < H) list.push(p.i);
      }
      const drop = this._shadowDrop(k, lifted);
      ctx.globalAlpha = lifted ? 0.34 : 0.45;
      for (const i of list) this.sheet.drawShadow(ctx, i, dx, dy, k, ox + drop * 0.55, oy + drop);
      ctx.globalAlpha = 1;
      for (const i of list) this.sheet.draw(ctx, i, dx, dy, k, ox, oy);
    }

    _shadowDrop(k, lifted) {
      const px = this.unit * k;
      return lifted ? clamp(px * 0.1, 4 * this.dpr, 14 * this.dpr) : clamp(px * 0.025, 1, 4 * this.dpr);
    }

    _drawMoving(ctx, now, k, ox, oy) {
      for (const f of this.flights) {
        const t = f.duration ? clamp((now - f.start) / f.duration, 0, 1) : 1, e = f.ease(t);
        const g = f.pieces[0].group;
        if (g && !this._visible(g)) continue;
        this._drawPieces(ctx, f.pieces, f.x0 + (f.x1 - f.x0) * e, f.y0 + (f.y1 - f.y0) * e, k, ox, oy, f.duration > 200, false);
      }
      for (const f of this.flashes) {
        if (now < f.start) continue;
        const a = 0.55 * (1 - (now - f.start) / f.duration);
        ctx.save();
        ctx.setTransform(k, 0, 0, k, ox + f.dx * k, oy + f.dy * k);
        ctx.beginPath();
        for (const p of f.pieces) this.shape.trace(ctx, p.c, p.r);
        ctx.fillStyle = `rgba(255,255,255,${a})`;
        ctx.fill();
        ctx.restore();
      }
      if (this.shine) this._drawShine(ctx, now, k, ox, oy);
      if (this.drag) {
        const g = this.drag.group;
        this._drawPieces(ctx, g.pieces, g.dx, g.dy, k, ox, oy, true, false);
      }
    }

    /** A band of light crossing the finished picture. */
    _drawShine(ctx, now, k, ox, oy) {
      const t = (now - this.shine.start) / (this.shine.duration || 1);
      if (t <= 0 || t >= 1) return;
      const w = this.boardW * k, h = this.boardH * k, band = w * 0.28;
      const slant = h * 0.35;
      const x = -band - slant + (w + 2 * band + 2 * slant) * easeInOut(t);
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, w, h);
      ctx.clip();
      ctx.translate(ox, oy);
      ctx.transform(1, 0, -slant / h, 1, slant / 2, 0);
      const light = ctx.createLinearGradient(x - band, 0, x + band, 0);
      light.addColorStop(0, 'rgba(255,255,255,0)');
      light.addColorStop(0.5, 'rgba(255,255,255,0.7)');
      light.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = light;
      ctx.fillRect(x - band, 0, 2 * band, h);
      ctx.restore();
    }

    /** Device-pixel rectangle covered by the dragged group and its shadow. */
    _dragRect(k, ox, oy) {
      const b = this._groupBox(this.drag.group), m = this._shadowDrop(k, true) + 8 * this.dpr;
      return [Math.floor(b.x0 * k + ox - m), Math.floor(b.y0 * k + oy - m), Math.ceil(b.x1 * k + ox + m), Math.ceil(b.y1 * k + oy + m)];
    }

    // ------------------------------------------------------------ input

    _listen() {
      this._off = [];
      const on = (target, type, fn, opts) => {
        target.addEventListener(type, fn, opts);
        this._off.push(() => target.removeEventListener(type, fn, opts));
      };
      const c = this.canvas;
      this._oldStyle = { touchAction: c.style.touchAction, userSelect: c.style.userSelect, cursor: c.style.cursor };
      c.style.touchAction = 'none';
      c.style.userSelect = c.style.webkitUserSelect = 'none';
      on(c, 'pointerdown', (e) => this._pointerDown(e));
      on(c, 'pointermove', (e) => this._pointerMove(e));
      on(c, 'pointerup', (e) => this._pointerUp(e, false));
      on(c, 'pointercancel', (e) => this._pointerUp(e, true));
      on(c, 'wheel', (e) => this._wheel(e), { passive: false });
      on(c, 'contextmenu', (e) => e.preventDefault());
      on(document, 'visibilitychange', () => { if (document.hidden) this._flushChange(); });
      on(window, 'pagehide', () => this._flushChange());
      on(window, 'resize', () => this.resize()); // also fires when only the pixel ratio changes
      if (window.ResizeObserver) {
        this.observer = new ResizeObserver(() => this.resize());
        this.observer.observe(c);
      }
    }

    _unlisten() {
      this._off.forEach((off) => off());
      this._off = [];
      if (this.observer) this.observer.disconnect();
      Object.assign(this.canvas.style, this._oldStyle);
    }

    _local(e) {
      const r = this.canvas.getBoundingClientRect();
      // Correct if a CSS transform scales the canvas.
      return { x: ((e.clientX - r.left) * this.vw) / (r.width || 1), y: ((e.clientY - r.top) * this.vh) / (r.height || 1) };
    }

    /** Topmost visible loose group whose real outline is under the point; else the nearest in reach. */
    _hit(x, y, reachPx) {
      const w = this._toWorld(x, y), reach = reachPx / this.view.s;
      const hx = this.cellW / 2 + this.shape.pad + reach, hy = this.cellH / 2 + this.shape.pad + reach;
      let near = null, best = reach;
      for (let n = this.groups.length - 1; n >= 0; n--) {
        const g = this.groups[n];
        if (!this._visible(g)) continue;
        const px = w.x - g.dx, py = w.y - g.dy;
        for (const p of g.pieces) {
          if (Math.abs(px - p.cx) > hx || Math.abs(py - p.cy) > hy) continue;
          const d = distanceToPolygon(p.poly, px, py);
          if (d === 0) return { group: g, piece: p };
          if (d < best) { best = d; near = { group: g, piece: p }; }
        }
      }
      return near;
    }

    _pointerDown(e) {
      if (!this.table) return;
      if (e.pointerType !== 'mouse') e.preventDefault();
      const at = this._local(e);
      this.pointers.set(e.pointerId, at);
      try { this.canvas.setPointerCapture(e.pointerId); } catch (_) { /* synthetic events */ }
      this.viewAnim = null;

      if (this.pointers.size === 1) {
        const touch = e.pointerType !== 'mouse';
        const hit = e.button === 0 && !this.complete ? this._hit(at.x, at.y, touch ? 16 : 4) : null;
        this.tapStart = { ...at, time: e.timeStamp, onTable: !hit && e.button === 0, touch };
        if (hit) this._startDrag(hit, e.pointerId, at, touch);
        else { this.gesture = 'pan'; this.canvas.style.cursor = 'grabbing'; }
      } else if (this.pointers.size === 2) {
        // A second finger always means zoom. A piece barely touched goes back, a carried one is let go.
        if (this.drag) {
          if (Math.hypot(this.drag.at.x - this.drag.from.x, this.drag.at.y - this.drag.from.y) < 24) this._cancelDrag();
          else this._endDrag();
        }
        this.tapStart = null;
        this.gesture = 'pinch';
      }
    }

    _pointerMove(e) {
      const at = this._local(e), old = this.pointers.get(e.pointerId);
      if (!old) {
        if (e.pointerType === 'mouse' && this.table) {
          this.canvas.style.cursor = !this.complete && this._hit(at.x, at.y, 4) ? 'grab' : 'default';
        }
        return;
      }
      if (this.tapStart && Math.hypot(at.x - this.tapStart.x, at.y - this.tapStart.y) > (this.tapStart.touch ? 9 : 4)) this.tapStart = null;

      if (this.gesture === 'pinch') {
        const ids = [...this.pointers.keys()].slice(0, 2);
        if (!ids.includes(e.pointerId)) { this.pointers.set(e.pointerId, at); return; }
        const [a0, b0] = ids.map((id) => this.pointers.get(id));
        this.pointers.set(e.pointerId, at);
        const [a1, b1] = ids.map((id) => this.pointers.get(id));
        const d0 = Math.hypot(a0.x - b0.x, a0.y - b0.y), d1 = Math.hypot(a1.x - b1.x, a1.y - b1.y);
        const mx = (a1.x + b1.x) / 2, my = (a1.y + b1.y) / 2;
        const moved = { s: this.view.s, x: this.view.x + mx - (a0.x + b0.x) / 2, y: this.view.y + my - (a0.y + b0.y) / 2 };
        this._setView(this._zoomed(moved, d1 / Math.max(20, d0), mx, my));
        return;
      }
      this.pointers.set(e.pointerId, at);
      if (this.gesture === 'pan') {
        if (this.tapStart) return; // still a tap: do not slide under a resting finger
        this._setView(this._clampView({ s: this.view.s, x: this.view.x + at.x - old.x, y: this.view.y + at.y - old.y }));
      } else if (this.gesture === 'drag' && this.drag && this.drag.id === e.pointerId) {
        const d = this.drag;
        d.at = at;
        if (!d.moved && Math.hypot(at.x - d.from.x, at.y - d.from.y) > (d.touch ? 5 : 2)) {
          d.moved = true;
          this._sound('pick');
        }
        this._request();
      }
    }

    _pointerUp(e, cancelled) {
      if (!this.pointers.delete(e.pointerId)) return;
      if (this.gesture === 'pinch') {
        if (this.pointers.size === 1) this.gesture = 'pan'; // the finger left goes on panning
        else if (!this.pointers.size) this.gesture = null;
        this._drawStaticSoon();
        return;
      }
      if (this.gesture === 'drag') {
        if (this.drag && this.drag.id === e.pointerId) {
          if (!cancelled) this.drag.at = this._local(e);
          this._endDrag();
        }
      } else if (this.tapStart && this.tapStart.onTable && !cancelled) {
        this._tap(this.tapStart, e.timeStamp);
      }
      this.tapStart = null;
      if (!this.pointers.size) {
        this.gesture = null;
        this.canvas.style.cursor = 'default';
        this._drawStaticSoon();
      }
    }

    _tap(at, time) {
      const last = this.lastTap;
      if (last && time - last.time < 350 && Math.hypot(at.x - last.x, at.y - last.y) < 36) {
        this.lastTap = null;
        if (this.view.s > this.fitScale * 1.25) this.fit();
        else this._animateView(this._zoomed(this.view, 2.4, at.x, at.y), 260);
      } else {
        this.lastTap = { x: at.x, y: at.y, time };
      }
    }

    _wheel(e) {
      e.preventDefault();
      if (!this.table) return;
      const at = this._local(e);
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.vh : 1;
      const delta = clamp(e.deltaY * unit, -120, 120);
      this.viewAnim = null;
      this._setView(this._zoomed(this.view, Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0018)), at.x, at.y));
    }

    _startDrag(hit, id, at, touch) {
      const g = hit.group;
      this._land(g);
      const index = this.groups.indexOf(g);
      this.groups.splice(index, 1);
      this.groups.push(g);
      const b = this._groupBox(g);
      this.gesture = 'drag';
      this.canvas.style.cursor = 'grabbing';
      this.drag = {
        group: g, piece: hit.piece, id, touch, at, from: at, moved: false, index,
        world: this._toWorld(at.x, at.y), dx: g.dx, dy: g.dy,
        // A finger hides a small piece: it then floats a little above the finger.
        lift: touch && (b.y1 - b.y0) * this.view.s < 60 ? 30 : 0, liftNow: 0, panning: false, time: 0,
      };
      this._drawStaticSoon();
    }

    /** Puts the dragged group under the pointer, whatever the view did meanwhile. */
    _updateDrag() {
      const d = this.drag, g = d.group;
      if (!d.moved) return;
      const reach = Math.hypot(d.at.x - d.from.x, d.at.y - d.from.y);
      d.liftNow = Math.max(d.liftNow, d.lift * clamp(reach / 40, 0, 1));
      const w = this._toWorld(d.at.x, d.at.y - d.liftNow), t = this.table;
      const m = this.unit * 0.35;
      const cx = clamp(d.piece.cx + d.dx + w.x - d.world.x, t.x0 + m, t.x1 - m);
      const cy = clamp(d.piece.cy + d.dy + w.y - d.world.y, t.y0 + m, t.y1 - m);
      g.dx = cx - d.piece.cx;
      g.dy = cy - d.piece.cy;
    }

    /** Zoomed in, a piece held near the side of the screen makes the table slide. */
    _edgePan(now) {
      const d = this.drag, zone = 44;
      const dt = d.panning ? Math.min(50, now - d.time) : 16;
      d.time = now;
      d.panning = false;
      if (this.view.s < this.fitScale * 1.1) return;
      const { top, right, bottom, left } = this.insets;
      const push = (p, lo, hi) => (p < lo + zone ? Math.min(1, (lo + zone - p) / zone) : p > hi - zone ? -Math.min(1, (p - hi + zone) / zone) : 0);
      const vx = push(d.at.x, left, this.vw - right), vy = push(d.at.y, top, this.vh - bottom);
      if (!vx && !vy) return;
      const v = this._clampView({ s: this.view.s, x: this.view.x + vx * dt * 0.55, y: this.view.y + vy * dt * 0.55 });
      if (Math.abs(v.x - this.view.x) + Math.abs(v.y - this.view.y) < 0.01) return;
      this._setView(v);
      d.panning = true;
    }

    _endDrag() {
      const d = this.drag;
      if (!d) return;
      this._updateDrag();
      this.drag = null;
      this.gesture = null;
      this._drawStaticSoon();
      if (d.moved) {
        this._drop(d.group);
        this._changed();
      }
    }

    _cancelDrag() {
      const d = this.drag;
      if (!d) return;
      d.group.dx = d.dx;
      d.group.dy = d.dy;
      this.groups.splice(this.groups.indexOf(d.group), 1);
      this.groups.splice(d.index, 0, d.group);
      this.drag = null;
      this.gesture = null;
      this._drawStaticSoon();
    }
  }

  window.JigsawGame = JigsawGame;
})();
