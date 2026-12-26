// ============================================================
//  Backrooms Level 0 — game.js
// ============================================================

const canvas = document.getElementById('gc');
const ctx    = canvas.getContext('2d');

const startScreen = document.getElementById('start-screen');
const staminaFill = document.getElementById('stamina-fill');
const timeLostEl  = document.getElementById('time-lost');

let W, H, started = false;

function resize() {
  W = canvas.width  = window.innerWidth;
  H = canvas.height = window.innerHeight;
}
resize();
window.addEventListener('resize', resize);


// ── MAP GENERATION ──────────────────────────────────────────

const MW = 60, MH = 60;
const map = [];

// Carve an L-shaped corridor between two points
function carveCorridor(x1, y1, x2, y2) {
  const wide = Math.random() < 0.25 ? 2 : 1;
  const xMin = Math.min(x1, x2), xMax = Math.max(x1, x2);
  const yMin = Math.min(y1, y2), yMax = Math.max(y1, y2);

  if (Math.random() < 0.5) {
    // Horizontal first (at y1), then vertical (at x2)
    for (let x = xMin; x <= xMax; x++)
      for (let w = 0; w < wide; w++)
        if (y1 + w > 0 && y1 + w < MH - 1) map[y1 + w][x] = 0;
    for (let y = yMin; y <= yMax; y++)
      for (let w = 0; w < wide; w++)
        if (y > 0 && y < MH - 1 && x2 + w > 0 && x2 + w < MW - 1) map[y][x2 + w] = 0;
  } else {
    // Vertical first (at x1), then horizontal (at y2)
    for (let y = yMin; y <= yMax; y++)
      for (let w = 0; w < wide; w++)
        if (y > 0 && y < MH - 1 && x1 + w > 0 && x1 + w < MW - 1) map[y][x1 + w] = 0;
    for (let x = xMin; x <= xMax; x++)
      for (let w = 0; w < wide; w++)
        if (y2 + w > 0 && y2 + w < MH - 1) map[y2 + w][x] = 0;
  }
}

function generateMap() {
  // Start: everything is a wall
  for (let y = 0; y < MH; y++) {
    map[y] = [];
    for (let x = 0; x < MW; x++) map[y][x] = 1;
  }

  const rooms = [];

  // Place rectangular rooms (no overlap, 1-cell buffer between rooms)
  for (let attempt = 0; attempt < 500 && rooms.length < 30; attempt++) {
    const rw = 3 + Math.floor(Math.random() * 8);   // 3–10 wide
    const rh = 3 + Math.floor(Math.random() * 8);   // 3–10 tall
    const rx = 2 + Math.floor(Math.random() * (MW - rw - 4));
    const ry = 2 + Math.floor(Math.random() * (MH - rh - 4));

    let ok = true;
    for (const r of rooms) {
      if (rx <= r.x + r.w + 1 && rx + rw + 1 >= r.x &&
          ry <= r.y + r.h + 1 && ry + rh + 1 >= r.y) { ok = false; break; }
    }
    if (!ok) continue;

    for (let y = ry; y < ry + rh; y++)
      for (let x = rx; x < rx + rw; x++)
        map[y][x] = 0;

    rooms.push({
      x: rx, y: ry, w: rw, h: rh,
      cx: rx + Math.floor(rw / 2),
      cy: ry + Math.floor(rh / 2),
    });
  }

  // Track degree (connections) per room and already-carved edges
  const degree  = new Array(rooms.length).fill(0);
  const edgeSet = new Set();

  const connect = (i, j) => {
    const key = `${Math.min(i,j)},${Math.max(i,j)}`;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);
    carveCorridor(rooms[i].cx, rooms[i].cy, rooms[j].cx, rooms[j].cy);
    degree[i]++;
    degree[j]++;
  };

  // Build spanning tree: each room → nearest already-connected room
  for (let i = 1; i < rooms.length; i++) {
    let bestJ = 0, bestD = Infinity;
    for (let j = 0; j < i; j++) {
      const d = Math.hypot(rooms[j].cx - rooms[i].cx, rooms[j].cy - rooms[i].cy);
      if (d < bestD) { bestD = d; bestJ = j; }
    }
    connect(i, bestJ);
  }

  // ── Dead-end elimination pass 1: iterate until ALL rooms have degree ≥ 2
  // One pass isn't enough — fixing a leaf can expose a new leaf in the tree.
  let anyFixed = true;
  while (anyFixed) {
    anyFixed = false;
    for (let i = 0; i < rooms.length; i++) {
      if (degree[i] >= 2) continue;
      let bestJ = -1, bestD = Infinity;
      for (let j = 0; j < rooms.length; j++) {
        if (j === i) continue;
        const key = `${Math.min(i,j)},${Math.max(i,j)}`;
        if (edgeSet.has(key)) continue;
        const d = Math.hypot(rooms[j].cx - rooms[i].cx, rooms[j].cy - rooms[i].cy);
        if (d < bestD) { bestD = d; bestJ = j; }
      }
      if (bestJ >= 0) { connect(i, bestJ); anyFixed = true; }
    }
  }

  // Extra random connections for loop variety (~60 % of room count)
  const extras = Math.floor(rooms.length * 0.6);
  for (let k = 0; k < extras; k++) {
    const a = Math.floor(Math.random() * rooms.length);
    const b = Math.floor(Math.random() * rooms.length);
    if (a !== b) connect(a, b);
  }

  // ── Dead-end elimination pass 2: cellular sweep
  // Seals any open cell with ≤ 1 open neighbour. Cascades until stable,
  // catching stub corridors that survived the room-level fix.
  {
    let changed = true;
    while (changed) {
      changed = false;
      for (let sy = 1; sy < MH - 1; sy++) {
        for (let sx = 1; sx < MW - 1; sx++) {
          if (map[sy][sx] !== 0) continue;
          const n = (map[sy-1][sx] === 0 ? 1 : 0)
                  + (map[sy+1][sx] === 0 ? 1 : 0)
                  + (map[sy][sx-1] === 0 ? 1 : 0)
                  + (map[sy][sx+1] === 0 ? 1 : 0);
          if (n <= 1) { map[sy][sx] = 1; changed = true; }
        }
      }
    }
  }

  // Spawn player in the room closest to the map centre
  let spawnRoom = rooms[0] || { cx: MW / 2, cy: MH / 2 };
  let spawnDist = Infinity;
  for (const r of rooms) {
    const d = Math.hypot(r.cx - MW / 2, r.cy - MH / 2);
    if (d < spawnDist) { spawnDist = d; spawnRoom = r; }
  }
  player.x = spawnRoom.cx + 0.5;
  player.y = spawnRoom.cy + 0.5;
  _rooms     = rooms;
  _spawnRoom = spawnRoom;
}

function getMap(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= MW || iy >= MH) return 1;
  return map[iy][ix];
}


// ── CEILING LIGHTS ───────────────────────────────────────────

const lights    = [];
const zBuffer   = [];
const lightGrid = [];  // lightGrid[y][x] = light object or null

function generateLights() {
  // Initialise per-cell lookup (O(1) ceiling-pixel check)
  for (let y = 0; y < MH; y++) lightGrid[y] = new Array(MW).fill(null);

  // Fewer lights — grid-snapped to cell centres, no duplicates
  let attempts = 0;
  while (lights.length < 38 && attempts < 700) {
    attempts++;
    const lx = Math.floor(1 + Math.random() * (MW - 2));
    const ly = Math.floor(1 + Math.random() * (MH - 2));
    if (getMap(lx + 0.5, ly + 0.5) === 0 && !lightGrid[ly][lx]) {
      const light = {
        x:            lx + 0.5,
        y:            ly + 0.5,
        flicker:      1.0,
        flickerSpeed: 0.3 + Math.random() * 1.8,
        phase:        Math.random() * Math.PI * 2,
        broken:       Math.random() < 0.10,
        blinkTimer:   3 + Math.random() * 10,
        blinkState:   true,
        brightness:   0.80 + Math.random() * 0.20,
      };
      lights.push(light);
      lightGrid[ly][lx] = light;
    }
  }
}

function updateLights(dt) {
  for (const l of lights) {
    l.blinkTimer -= dt;
    if (l.blinkTimer <= 0) {
      l.blinkState = !l.blinkState;
      l.blinkTimer = l.blinkState
        ? 2 + Math.random() * 8
        : 0.05 + Math.random() * (l.broken ? 0.4 : 0.12);
    }
    l.phase += dt * l.flickerSpeed;
    l.flicker = l.blinkState
      ? l.brightness + Math.sin(l.phase) * 0.06
      : (l.broken ? 0.08 + Math.random() * 0.05 : 0.0);
  }
}

function getNearestLightBrightness(px, py) {
  let total = 0;
  for (const l of lights) {
    const dx = l.x - px, dy = l.y - py;
    const d2 = dx * dx + dy * dy;
    const reach = 24;   // wider reach compensates for fewer fixtures
    if (d2 < reach * reach) {
      total += l.flicker * (1 - Math.sqrt(d2) / reach);
    }
  }
  return Math.min(1, total);
}


// ── ARROW / EXIT SYSTEM ──────────────────────────────────────

let _rooms = [], _spawnRoom = null;

const arrowState = {
  markers:     [],
  exitX:       0,
  exitY:       0,
  progress:    0,
  active:      false,
  fadeIn:      0,
  exitReached: false,
};

const ARROW_APPEAR_TIME = 90;    // seconds before arrows materialise
const ARROW_PASS_DIST   = 2.2;   // world units radius to "pass" an arrow
const CUTSCENE_ARROW    = 5;     // 1-indexed: which arrow triggers entity cutscene

// ── ARROW SPRITES (hand-drawn wall decals) ────────────────────

const ARROW_SPR  = 128;
const arrowSprites = [];   // 4 pre-rendered sloppy arrows: 0=E 1=S 2=W 3=N

function getDirIndex(dir) {
  return Math.round(((dir % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (Math.PI / 2)) % 4;
}

function makeArrowSprite(dirIdx) {
  // Arrow always drawn pointing RIGHT, then rotated by dirIdx * 90°
  const S  = ARROW_SPR;
  const c  = document.createElement('canvas'); c.width = S; c.height = S;
  const cx = c.getContext('2d');
  const w  = () => (Math.random() - 0.5) * 9;    // wobble helper
  cx.lineCap = 'round'; cx.lineJoin = 'round';

  cx.save();
  cx.translate(S / 2, S / 2);
  cx.rotate(dirIdx * Math.PI / 2);
  cx.translate(-S / 2, -S / 2);

  const my = S / 2;

  // ── Faint background smear (like a wet brush wiped across the wall)
  cx.globalAlpha = 0.12;
  cx.fillStyle   = '#110904';
  cx.beginPath();
  cx.ellipse(S / 2 + w() * 0.3, my + w() * 0.3, 50, 14, (Math.random() - 0.5) * 0.5, 0, Math.PI * 2);
  cx.fill();

  // ── Shaft — 3 overlapping sloppy strokes with jitter
  for (let p = 0; p < 3; p++) {
    cx.globalAlpha = 0.44 + Math.random() * 0.32;
    cx.strokeStyle = `rgb(${9 + Math.random() * 9 | 0},${3 + Math.random() * 5 | 0},${1 + Math.random() * 2 | 0})`;
    cx.lineWidth   = 7 + Math.random() * 7;
    cx.beginPath();
    cx.moveTo(14 + w(),  my + w());
    cx.bezierCurveTo(36 + w(), my + w(), 62 + w(), my + w(), 82 + w(), my + w());
    cx.stroke();
  }

  // ── Arrowhead — 3 overlapping filled passes, slightly misaligned
  for (let p = 0; p < 3; p++) {
    cx.globalAlpha = 0.58 + Math.random() * 0.32;
    cx.fillStyle   = `rgb(${8 + Math.random() * 8 | 0},${3 + Math.random() * 4 | 0},1)`;
    cx.beginPath();
    cx.moveTo(113 + w(),  my + w());          // tip
    cx.lineTo( 79 + w(),  my - 28 + w());    // top barb
    cx.lineTo( 88 + w(),  my + w());          // rear notch
    cx.lineTo( 79 + w(),  my + 28 + w());    // bottom barb
    cx.closePath();
    cx.fill();
  }

  // ── Paint drip (65 % chance)
  if (Math.random() < 0.65) {
    const drx = 26 + Math.random() * 58;
    const drl = 12 + Math.random() * 20;
    cx.globalAlpha = 0.20 + Math.random() * 0.18;
    cx.strokeStyle = '#0e0604';
    cx.lineWidth   = 2 + Math.random() * 3;
    cx.beginPath();
    cx.moveTo(drx + w(), my + 12);
    cx.bezierCurveTo(drx + w(), my + 18, drx + w(), my + drl, drx + w(), my + drl + 10);
    cx.stroke();
  }

  // ── Hasty secondary scratch mark (55 % chance)
  if (Math.random() < 0.55) {
    const sx = 20 + Math.random() * 40;
    cx.globalAlpha = 0.16 + Math.random() * 0.12;
    cx.strokeStyle = '#0f0703';
    cx.lineWidth   = 2 + Math.random() * 3;
    cx.beginPath();
    cx.moveTo(sx + w(), my - 20 + w());
    cx.lineTo(sx + 18 + w(), my - 6 + w());
    cx.stroke();
  }

  cx.restore();
  return c;
}

// ── CUTSCENE ──────────────────────────────────────────────────

const cutscene = {
  active:   false,
  done:     false,
  timer:    0,
  duration: 4.0,
};

// ── ENTITY ───────────────────────────────────────────────────

const ENTITY_SPR_W = 96;
const ENTITY_SPR_H = 96;
const entitySprites = [];   // two walk-cycle frames

function makeEntitySprite(phase) {
  const SW = ENTITY_SPR_W, SH = ENTITY_SPR_H;
  const c  = document.createElement('canvas');
  c.width = SW; c.height = SH;
  const ec = c.getContext('2d');
  const mx = SW / 2;
  ec.lineCap  = 'round';
  ec.lineJoin = 'round';

  const lOff = phase === 0 ? -4 :  4;
  const rOff = phase === 0 ?  4 : -4;

  // ── Wide hunched torso with gradient shading (3D look)
  const bodyGrad = ec.createLinearGradient(4, 0, SW - 4, 0);
  bodyGrad.addColorStop(0,   '#0e0b07');
  bodyGrad.addColorStop(0.28,'#1c1610');
  bodyGrad.addColorStop(0.65,'#110d08');
  bodyGrad.addColorStop(1,   '#060402');
  ec.fillStyle = bodyGrad;
  ec.beginPath();
  ec.moveTo(mx - 36, 26);
  ec.bezierCurveTo(mx - 44, 12, mx - 24,  2, mx,  0);
  ec.bezierCurveTo(mx + 24,  2, mx + 44, 12, mx + 36, 26);
  ec.bezierCurveTo(mx + 30, 46, mx + 20, 58, mx + 12, 66);
  ec.lineTo(mx - 12, 66);
  ec.bezierCurveTo(mx - 20, 58, mx - 30, 46, mx - 36, 26);
  ec.closePath();
  ec.fill();

  // Rim highlight — left shoulder edge (simulates side lighting)
  ec.strokeStyle = 'rgba(60,44,20,0.50)';
  ec.lineWidth   = 2;
  ec.beginPath();
  ec.moveTo(mx - 38, 26);
  ec.bezierCurveTo(mx - 44, 12, mx - 24, 2, mx - 8, 0);
  ec.stroke();

  // ── Head — low, merged into shoulders
  const headGrad = ec.createRadialGradient(mx - 5, 13, 1, mx, 13, 18);
  headGrad.addColorStop(0,   '#1e1810');
  headGrad.addColorStop(1,   '#060402');
  ec.fillStyle = headGrad;
  ec.beginPath();
  ec.ellipse(mx, 14, 18, 14, 0, 0, Math.PI * 2);
  ec.fill();

  // Eye sockets — two deep hollow ovals
  ec.fillStyle = 'rgba(28,14,6,0.75)';
  ec.beginPath(); ec.ellipse(mx - 6, 12, 6, 4, -0.1, 0, Math.PI * 2); ec.fill();
  ec.beginPath(); ec.ellipse(mx + 6, 12, 6, 4,  0.1, 0, Math.PI * 2); ec.fill();
  // Faint amber sheen
  ec.fillStyle = 'rgba(90,55,15,0.30)';
  ec.beginPath(); ec.ellipse(mx - 5, 11, 3, 2, 0, 0, Math.PI * 2); ec.fill();
  ec.beginPath(); ec.ellipse(mx + 7, 11, 3, 2, 0, 0, Math.PI * 2); ec.fill();

  // ── Long arms dragging to the floor
  ec.lineCap = 'round';
  ec.strokeStyle = '#0c0906'; ec.lineWidth = 6;

  // Left arm
  ec.beginPath();
  ec.moveTo(mx - 30, 28);
  ec.bezierCurveTo(mx - 46, 42 + lOff, mx - 48, 62 + lOff, mx - 44, 80);
  ec.bezierCurveTo(mx - 40, 88, mx - 38, SH - 8, mx - 40, SH - 2);
  ec.stroke();
  // Arm inner edge highlight
  ec.strokeStyle = 'rgba(38,28,12,0.38)'; ec.lineWidth = 2;
  ec.beginPath();
  ec.moveTo(mx - 26, 28);
  ec.bezierCurveTo(mx - 40, 43 + lOff, mx - 42, 62 + lOff, mx - 38, 79);
  ec.stroke();

  ec.strokeStyle = '#0c0906'; ec.lineWidth = 6;
  // Right arm
  ec.beginPath();
  ec.moveTo(mx + 30, 28);
  ec.bezierCurveTo(mx + 46, 42 + rOff, mx + 48, 62 + rOff, mx + 44, 80);
  ec.bezierCurveTo(mx + 40, 88, mx + 38, SH - 8, mx + 40, SH - 2);
  ec.stroke();
  // Arm inner highlight
  ec.strokeStyle = 'rgba(38,28,12,0.38)'; ec.lineWidth = 2;
  ec.beginPath();
  ec.moveTo(mx + 26, 28);
  ec.bezierCurveTo(mx + 40, 43 + rOff, mx + 42, 62 + rOff, mx + 38, 79);
  ec.stroke();

  // ── Claw hands
  ec.strokeStyle = '#080604'; ec.lineWidth = 2.2;
  ec.beginPath();
  ec.moveTo(mx - 40, SH - 2); ec.lineTo(mx - 48, SH + 5);
  ec.moveTo(mx - 40, SH - 2); ec.lineTo(mx - 36, SH + 6);
  ec.moveTo(mx - 40, SH - 2); ec.lineTo(mx - 30, SH + 3);
  ec.stroke();
  ec.beginPath();
  ec.moveTo(mx + 40, SH - 2); ec.lineTo(mx + 48, SH + 5);
  ec.moveTo(mx + 40, SH - 2); ec.lineTo(mx + 36, SH + 6);
  ec.moveTo(mx + 40, SH - 2); ec.lineTo(mx + 30, SH + 3);
  ec.stroke();

  // ── Legs — short and thick
  ec.strokeStyle = '#0a0806'; ec.lineWidth = 9;
  // Left leg
  ec.beginPath();
  ec.moveTo(mx - 10, 64);
  ec.bezierCurveTo(mx - 18, 74 + lOff, mx - 16, 82, mx - 18, SH - 6);
  ec.stroke();
  // Right leg
  ec.beginPath();
  ec.moveTo(mx + 10, 64);
  ec.bezierCurveTo(mx + 18, 74 + rOff, mx + 16, 82, mx + 18, SH - 6);
  ec.stroke();

  // Foot claws
  ec.lineWidth = 2.8;
  ec.beginPath();
  ec.moveTo(mx - 18, SH - 6); ec.lineTo(mx - 28, SH + 2);
  ec.moveTo(mx - 18, SH - 6); ec.lineTo(mx - 12, SH + 4);
  ec.stroke();
  ec.beginPath();
  ec.moveTo(mx + 18, SH - 6); ec.lineTo(mx + 28, SH + 2);
  ec.moveTo(mx + 18, SH - 6); ec.lineTo(mx + 12, SH + 4);
  ec.stroke();

  return c;
}

const entityData = {
  x: 0, y: 0,
  state:       'wander',
  wanderAngle: 0,
  wanderTimer: 0,
  animPhase:   0,
  animTimer:   0,
  active:      false,
};

const ENTITY_CHASE_DIST   = 9;
const ENTITY_GIVE_UP_DIST = 15;
const ENTITY_WANDER_SPEED = 0.0022;
const ENTITY_CHASE_SPEED  = 0.0088;   // slightly faster than player walk (0.008)

function spawnEntity() {
  for (let attempt = 0; attempt < 800; attempt++) {
    const ex = 1.5 + Math.floor(Math.random() * (MW - 3));
    const ey = 1.5 + Math.floor(Math.random() * (MH - 3));
    if (getMap(ex, ey) === 0 && Math.hypot(ex - player.x, ey - player.y) > 18) {
      entityData.x           = ex;
      entityData.y           = ey;
      entityData.state       = 'wander';
      entityData.wanderAngle = Math.random() * Math.PI * 2;
      entityData.wanderTimer = 2 + Math.random() * 3;
      entityData.active      = true;
      return;
    }
  }
}

function updateEntity(dt) {
  if (!entityData.active) return;

  // Walk cycle — faster cadence when chasing
  entityData.animTimer += dt;
  const cadence = entityData.state === 'chase' ? 0.16 : 0.38;
  if (entityData.animTimer > cadence) {
    entityData.animPhase = 1 - entityData.animPhase;
    entityData.animTimer = 0;
  }

  const dx   = player.x - entityData.x;
  const dy   = player.y - entityData.y;
  const dist = Math.hypot(dx, dy);

  // FSM
  if (entityData.state === 'wander' && dist < ENTITY_CHASE_DIST) {
    entityData.state = 'chase';
  } else if (entityData.state === 'chase' && dist > ENTITY_GIVE_UP_DIST) {
    entityData.state       = 'wander';
    entityData.wanderAngle = Math.random() * Math.PI * 2;
    entityData.wanderTimer = 3;
  }

  if (entityData.state === 'chase') {
    const ma = Math.atan2(dy, dx);
    const nx = entityData.x + Math.cos(ma) * ENTITY_CHASE_SPEED;
    const ny = entityData.y + Math.sin(ma) * ENTITY_CHASE_SPEED;
    if (getMap(nx, entityData.y) === 0) entityData.x = nx;
    else entityData.wanderAngle = ma + Math.PI * 0.5;
    if (getMap(entityData.x, ny) === 0) entityData.y = ny;
    else entityData.wanderAngle += Math.PI * 0.5;
  } else {
    entityData.wanderTimer -= dt;
    if (entityData.wanderTimer <= 0) {
      entityData.wanderAngle += (Math.random() - 0.5) * Math.PI;
      entityData.wanderTimer  = 2 + Math.random() * 4;
    }
    const nx = entityData.x + Math.cos(entityData.wanderAngle) * ENTITY_WANDER_SPEED;
    const ny = entityData.y + Math.sin(entityData.wanderAngle) * ENTITY_WANDER_SPEED;
    if (getMap(nx, entityData.y) === 0) entityData.x = nx;
    else entityData.wanderAngle += Math.PI * (0.5 + Math.random() * 0.5);
    if (getMap(entityData.x, ny) === 0) entityData.y = ny;
    else entityData.wanderAngle += Math.PI * (0.5 + Math.random() * 0.5);
  }

  // Kill player on contact
  const killDist = entityData.state === 'chase' ? 0.65 : 0.42;
  if (Math.hypot(player.x - entityData.x, player.y - entityData.y) < killDist) {
    player.dead = true;
  }
}

function renderEntity() {
  if (!entityData.active || entitySprites.length < 2) return;

  const dx   = entityData.x - player.x;
  const dy   = entityData.y - player.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist < 0.3 || dist > 22) return;

  let angle = Math.atan2(dy, dx) - player.angle;
  while (angle >  Math.PI) angle -= 2 * Math.PI;
  while (angle < -Math.PI) angle += 2 * Math.PI;
  if (Math.abs(angle) > HALF_FOV + 0.2) return;

  const corrDist = dist * Math.cos(angle);
  if (corrDist < 0.1) return;

  const screenX = W / 2 + (angle / HALF_FOV) * (W / 2);
  const scale   = H / corrDist;

  const sprH = scale * 0.92;
  const sprW = Math.max(10, scale * 0.72);

  // Feet at floor, top of head just above horizon
  const screenBot = H / 2 + scale * 0.46;
  const screenTop = screenBot - sprH;

  const left  = Math.round(screenX - sprW / 2);
  const right = Math.round(screenX + sprW / 2);
  if (right <= left) return;

  const clampTop = Math.max(0, Math.round(screenTop));
  const clampBot = Math.min(H, Math.round(screenBot));
  if (clampBot <= clampTop) return;

  const spr     = entitySprites[entityData.animPhase];
  const srcYTop = Math.max(0, Math.round((clampTop - screenTop) / sprH * ENTITY_SPR_H));
  const srcYH   = Math.max(1, Math.round((clampBot - clampTop) / sprH * ENTITY_SPR_H));

  // Column-by-column render with z-buffer wall occlusion
  for (let col = Math.max(0, left); col < Math.min(W, right); col++) {
    if (corrDist > zBuffer[col]) continue;
    const srcX = Math.floor((col - left) / (right - left) * ENTITY_SPR_W);
    ctx.drawImage(spr, srcX, srcYTop, 1, srcYH, col, clampTop, 1, clampBot - clampTop);
  }

  // Proximity dread — dark-red vignette bleed when entity is chasing close
  if (entityData.state === 'chase') {
    const fear = Math.max(0, 1 - corrDist / ENTITY_CHASE_DIST) * 0.18;
    if (fear > 0.005) {
      const fv = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.55);
      fv.addColorStop(0, 'rgba(0,0,0,0)');
      fv.addColorStop(1, `rgba(55,0,0,${fear})`);
      ctx.fillStyle = fv;
      ctx.fillRect(0, 0, W, H);
    }
  }
}

// ── PLAYER ───────────────────────────────────────────────────

const player = { x: 20.5, y: 20.5, angle: 0, dead: false };
const keys   = {};

// ── Sprint state ─────────────────────────────────────────────
let sprinting = false;
let stamina   = 1.0;                 // 0–1, full = 1.0
const STAMINA_DRAIN  = 1 / 8;       // full bar gone in 8 s
const STAMINA_CHARGE = 1 / 16;      // full bar back in 16 s
const SPRINT_MULT    = 2.75;

document.addEventListener('keydown', e => {
  keys[e.code] = true;
  // Toggle sprint on first Shift press (not auto-repeat)
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) {
    sprinting = !sprinting && stamina >= 0.5;
  }
  e.preventDefault();
});
document.addEventListener('keyup', e => { keys[e.code] = false; });


// ── BFS PATH UTILITY ─────────────────────────────────────────

function bfsPath(sx, sy, ex, ey) {
  const par = [];
  for (let y = 0; y < MH; y++) par[y] = new Array(MW).fill(null);
  par[sy][sx] = { x: -1, y: -1 };
  const q = [{ x: sx, y: sy }];
  while (q.length) {
    const { x, y } = q.shift();
    if (x === ex && y === ey) break;
    for (const [dx, dy] of [[0,-1],[1,0],[0,1],[-1,0]]) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < MW && ny < MH && !par[ny][nx] && map[ny][nx] === 0) {
        par[ny][nx] = { x, y };
        q.push({ x: nx, y: ny });
      }
    }
  }
  if (!par[ey][ex]) return null;
  const path = [];
  let cx = ex, cy = ey;
  while (cx !== -1) {
    path.unshift({ x: cx, y: cy });
    const p = par[cy][cx]; cx = p.x; cy = p.y;
  }
  return path;
}

function generateArrowPath() {
  arrowState.markers   = [];
  arrowState.progress  = 0;
  arrowState.active    = false;
  arrowState.fadeIn    = 0;
  arrowState.exitReached = false;
  if (!_spawnRoom || _rooms.length < 2) return;

  // Exit = farthest room from player spawn
  let exitRoom = _rooms[0], bestD = 0;
  for (const r of _rooms) {
    const d = Math.hypot(r.cx - _spawnRoom.cx, r.cy - _spawnRoom.cy);
    if (d > bestD) { bestD = d; exitRoom = r; }
  }
  arrowState.exitX = exitRoom.cx + 0.5;
  arrowState.exitY = exitRoom.cy + 0.5;

  const path = bfsPath(
    Math.floor(_spawnRoom.cx), Math.floor(_spawnRoom.cy),
    Math.floor(exitRoom.cx),   Math.floor(exitRoom.cy)
  );
  if (!path || path.length < 10) return;

  const N      = 15 + Math.floor(Math.random() * 4);    // 15–18 arrows
  const skip   = Math.floor(path.length * 0.05);
  const usable = path.slice(skip, path.length - 3);
  if (usable.length < N) return;

  const step = Math.floor(usable.length / N);
  for (let i = 0; i < N; i++) {
    const pt  = usable[i * step];
    const nxt = i < N - 1
      ? usable[(i + 1) * step]
      : { x: Math.floor(exitRoom.cx), y: Math.floor(exitRoom.cy) };
    const dir = Math.atan2(nxt.y - pt.y, nxt.x - pt.x);

    // Ray-march forward to find wall face; place billboard 0.14 units in front of it
    const ox = pt.x + 0.5, oy = pt.y + 0.5;
    const cdx = Math.cos(dir), cdy = Math.sin(dir);
    let wallDist = 1.4;
    for (let d = 0.25; d < 3.5; d += 0.04) {
      if (getMap(ox + cdx * d, oy + cdy * d) === 1) { wallDist = Math.max(0.18, d - 0.14); break; }
    }
    arrowState.markers.push({
      x: ox, y: oy,            // corridor-centre (pass detection)
      bx: ox + cdx * wallDist, // billboard near wall face (rendering)
      by: oy + cdy * wallDist,
      dir, passed: false,
    });
  }
}

// ── ARROW UPDATE / RENDER ─────────────────────────────────────

function updateArrows(dt) {
  if (arrowState.exitReached) return;

  // Activate after wandering threshold
  if (!arrowState.active && elapsed >= ARROW_APPEAR_TIME && arrowState.markers.length > 0) {
    arrowState.active = true;
  }
  if (arrowState.active) {
    arrowState.fadeIn = Math.min(1, arrowState.fadeIn + dt * 0.25);
  }
  if (!arrowState.active) return;

  // Pass any arrow when close enough
  for (let i = 0; i < arrowState.markers.length; i++) {
    const m = arrowState.markers[i];
    if (m.passed) continue;
    if (Math.hypot(player.x - m.x, player.y - m.y) < ARROW_PASS_DIST) {
      m.passed = true;
      arrowState.progress++;
      // Entity crawl cutscene on the CUTSCENE_ARROW-th unique arrow passed
      if (arrowState.progress === CUTSCENE_ARROW && !cutscene.done) {
        triggerCutscene();
      }
    }
  }

  // Check exit reached after all arrows passed
  if (arrowState.progress >= arrowState.markers.length) {
    if (Math.hypot(player.x - arrowState.exitX, player.y - arrowState.exitY) < 1.5) {
      arrowState.exitReached = true;
    }
  }
}

function renderArrows() {
  if (!arrowState.active || arrowState.fadeIn <= 0 || arrowSprites.length < 4) return;

  for (const m of arrowState.markers) {
    if (m.passed) continue;

    // Project from billboard position (near wall face)
    const dx   = m.bx - player.x;
    const dy   = m.by - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 18 || dist < 0.15) continue;

    let angle = Math.atan2(dy, dx) - player.angle;
    while (angle >  Math.PI) angle -= 2 * Math.PI;
    while (angle < -Math.PI) angle += 2 * Math.PI;
    if (Math.abs(angle) > HALF_FOV + 0.1) continue;

    const corrDist = dist * Math.cos(angle);
    if (corrDist < 0.1) continue;

    const screenX = W / 2 + (angle / HALF_FOV) * (W / 2);
    const scale   = H / corrDist;

    // Large square billboard — looks like spray-painted on the wall
    const sprH = scale * 0.60;
    const sprW = Math.max(10, sprH);
    const screenBot = H / 2 + scale * 0.30;
    const screenTop = screenBot - sprH;

    const left  = Math.round(screenX - sprW / 2);
    const right = Math.round(screenX + sprW / 2);
    if (right <= left) continue;

    const clampTop = Math.max(0, Math.round(screenTop));
    const clampBot = Math.min(H, Math.round(screenBot));
    if (clampBot <= clampTop) continue;

    const spr     = arrowSprites[getDirIndex(m.dir)];
    const srcYTop = Math.max(0, Math.round((clampTop - screenTop) / sprH * ARROW_SPR));
    const srcYH   = Math.max(1, Math.round((clampBot - clampTop) / sprH * ARROW_SPR));
    const alpha   = arrowState.fadeIn * Math.min(1, (18 - dist) / 7);

    ctx.save();
    ctx.globalAlpha = alpha;
    for (let col = Math.max(0, left); col < Math.min(W, right); col++) {
      if (corrDist > zBuffer[col] + 0.16) continue;   // allow wall-surface contact
      const srcX = Math.floor((col - left) / (right - left) * ARROW_SPR);
      ctx.drawImage(spr, srcX, srcYTop, 1, srcYH, col, clampTop, 1, clampBot - clampTop);
    }
    ctx.restore();
  }

  // Exit glow once all arrows collected
  if (arrowState.progress >= arrowState.markers.length) {
    renderExitMarker();
  }

  // Victory overlay
  if (arrowState.exitReached) {
    ctx.save();
    ctx.fillStyle    = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle    = 'rgba(180, 230, 190, 0.92)';
    ctx.font         = `${Math.round(H * 0.062)}px monospace`;
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('YOU ESCAPED', W / 2, H / 2);
    ctx.restore();
  }
}

function renderExitMarker() {
  const dx   = arrowState.exitX - player.x;
  const dy   = arrowState.exitY - player.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 20 || dist < 0.3) return;

  let angle = Math.atan2(dy, dx) - player.angle;
  while (angle >  Math.PI) angle -= 2 * Math.PI;
  while (angle < -Math.PI) angle += 2 * Math.PI;
  if (Math.abs(angle) > HALF_FOV + 0.2) return;

  const corrDist = dist * Math.cos(angle);
  if (corrDist < 0.1) return;

  const screenX = W / 2 + (angle / HALF_FOV) * (W / 2);
  const scale   = H / corrDist;

  // Diffuse green haze
  const g = ctx.createRadialGradient(screenX, H / 2, 0, screenX, H / 2, scale * 0.9);
  g.addColorStop(0,   'rgba(80, 200, 110, 0.22)');
  g.addColorStop(0.5, 'rgba(50, 150,  70, 0.07)');
  g.addColorStop(1,   'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(screenX - scale, 0, scale * 2, H);

  // EXIT label
  const fs = Math.max(9, scale * 0.18) | 0;
  ctx.save();
  ctx.globalAlpha      = 0.75;
  ctx.fillStyle        = 'rgba(100, 230, 140, 0.95)';
  ctx.font             = `${fs}px monospace`;
  ctx.textAlign        = 'center';
  ctx.textBaseline     = 'middle';
  ctx.fillText('EXIT', screenX, H / 2);
  ctx.restore();
}

// ── CUTSCENE UPDATE / RENDER ──────────────────────────────────

function triggerCutscene() {
  if (cutscene.active) return;
  cutscene.active = true;
  cutscene.done   = false;
  cutscene.timer  = 0;

  // Place entity directly behind the player
  const behind = player.angle + Math.PI;
  for (let r = 1.5; r <= 5.0; r += 0.5) {
    const ex = player.x + Math.cos(behind) * r;
    const ey = player.y + Math.sin(behind) * r;
    if (getMap(ex, ey) === 0) {
      entityData.x      = ex;
      entityData.y      = ey;
      entityData.state  = 'wander';
      entityData.active = true;
      break;
    }
  }
}

function updateCutscene(dt) {
  if (!cutscene.active) return;
  cutscene.timer += dt;
  if (cutscene.timer >= cutscene.duration) {
    cutscene.active = false;
    cutscene.done   = true;
    if (entityData.active) entityData.state = 'chase';
  }
}

function renderCutscene() {
  if (!cutscene.active) return;
  const t = Math.min(1, cutscene.timer / cutscene.duration);

  if (t < 0.22) {
    // Fade to darkness
    ctx.fillStyle = `rgba(0,0,0,${(t / 0.22) * 0.9})`;
    ctx.fillRect(0, 0, W, H);
    return;
  }

  if (t < 0.76) {
    // Entity crawls from the floor
    const p = (t - 0.22) / 0.54;
    const spr = entitySprites[Math.floor(Date.now() / 110) % 2];

    ctx.fillStyle = 'rgba(0,0,0,0.90)';
    ctx.fillRect(0, 0, W, H);

    const sprH = H * 0.58 * p;
    const sprW = sprH * (ENTITY_SPR_W / ENTITY_SPR_H);
    const ex   = W / 2 - sprW / 2;
    const ey   = H - sprH;

    // Ground glow
    const gr = ctx.createRadialGradient(W / 2, H, 0, W / 2, H, sprW * 1.3);
    gr.addColorStop(0,   `rgba(25,15,3,${p * 0.55})`);
    gr.addColorStop(1,   'rgba(0,0,0,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, H - sprH * 1.6, W, sprH * 1.6);

    ctx.save();
    ctx.globalAlpha = Math.min(1, p * 1.8);
    ctx.drawImage(spr, ex, ey, sprW, sprH);
    ctx.restore();
    return;
  }

  // Fade back to game
  const a = ((1 - t) / 0.24) * 0.9;
  ctx.fillStyle = `rgba(0,0,0,${Math.max(0, a)})`;
  ctx.fillRect(0, 0, W, H);
}

// ── RAYCASTER ────────────────────────────────────────────────

const FOV      = Math.PI / 2.2;
const HALF_FOV = FOV / 2;

function castRay(angle) {
  const rdx = Math.cos(angle), rdy = Math.sin(angle);
  let mx = Math.floor(player.x), my = Math.floor(player.y);
  const ddx = Math.abs(1 / (rdx || 1e-30));
  const ddy = Math.abs(1 / (rdy || 1e-30));
  let sx, sy, sdx, sdy;

  if (rdx < 0) { sx = -1; sdx = (player.x - mx) * ddx; }
  else          { sx =  1; sdx = (mx + 1 - player.x) * ddx; }
  if (rdy < 0) { sy = -1; sdy = (player.y - my) * ddy; }
  else          { sy =  1; sdy = (my + 1 - player.y) * ddy; }

  let hit = 0, side = 0;
  for (let i = 0; i < 80 && !hit; i++) {
    if (sdx < sdy) { sdx += ddx; mx += sx; side = 0; }
    else            { sdy += ddy; my += sy; side = 1; }
    if (getMap(mx, my) === 1) hit = 1;
  }

  const dist = side === 0 ? sdx - ddx : sdy - ddy;
  let wallX  = side === 0
    ? player.y + dist * rdy
    : player.x + dist * rdx;
  wallX -= Math.floor(wallX);

  // World-space hit position for per-column lighting
  const hitX = player.x + dist * rdx;
  const hitY = player.y + dist * rdy;

  return { dist: Math.max(0.05, dist), side, wallX, hitX, hitY };
}


// ── TEXTURE GENERATION ───────────────────────────────────────

const TEX_SIZE = 128;
const TEX_MASK = TEX_SIZE - 1;

function makeWallpaper() {
  const S = TEX_SIZE;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const cx = c.getContext('2d');

  // ── Base: warm honey-gold (matches reference)
  cx.fillStyle = '#b8a028'; cx.fillRect(0, 0, S, S);

  // Micro horizontal paper grain
  for (let y = 0; y < S; y++) {
    const v = Math.sin(y * 1.9) * 0.012 + (Math.random() - 0.5) * 0.008;
    cx.fillStyle = v > 0 ? `rgba(30,22,0,${v})` : `rgba(220,195,50,${-v})`;
    cx.fillRect(0, y, S, 1);
  }

  // ── Vertical stripe columns — 4 stripes, 32px each
  for (let col = 0; col < 4; col++) {
    const sx = col * 32 + 16;

    // Slight satin sheen on the stripe band
    cx.fillStyle = 'rgba(215,195,55,0.06)';
    cx.fillRect(col * 32 + 5, 0, 22, S);

    // Thin central spine line
    cx.fillStyle = 'rgba(65,50,5,0.24)';
    cx.fillRect(sx - 0.5, 0, 1, S);

    // Stack of diamond ikat motifs every 22px
    for (let y = 11; y < S + 11; y += 22) {
      cx.save();

      // Outer diamond — dark, low alpha
      cx.globalAlpha = 0.24;
      cx.fillStyle = '#46380a';
      cx.beginPath();
      cx.moveTo(sx,      y - 8);
      cx.lineTo(sx + 6,  y);
      cx.lineTo(sx,      y + 8);
      cx.lineTo(sx - 6,  y);
      cx.closePath(); cx.fill();

      // Inner lighter diamond (satin highlight)
      cx.globalAlpha = 0.11;
      cx.fillStyle = '#d8c038';
      cx.beginPath();
      cx.moveTo(sx,      y - 4);
      cx.lineTo(sx + 3,  y);
      cx.lineTo(sx,      y + 4);
      cx.lineTo(sx - 3,  y);
      cx.closePath(); cx.fill();

      // Tiny connecting dots above/below
      cx.globalAlpha = 0.20;
      cx.fillStyle = '#46380a';
      cx.beginPath(); cx.arc(sx, y - 10, 1.1, 0, Math.PI * 2); cx.fill();
      cx.beginPath(); cx.arc(sx, y + 10, 1.1, 0, Math.PI * 2); cx.fill();

      // Horizontal cross-bars at mid-diamond
      cx.globalAlpha = 0.13;
      cx.fillRect(sx - 7, y - 0.5, 14, 1);

      cx.restore();
    }
  }

  // Age / yellowing blotches
  for (let i = 0; i < 14; i++) {
    const gx = Math.random() * S, gy = Math.random() * S;
    const g  = cx.createRadialGradient(gx, gy, 0, gx, gy, 8 + Math.random() * 22);
    g.addColorStop(0, `rgba(55,42,4,${0.03 + Math.random() * 0.05})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = g; cx.fillRect(0, 0, S, S);
  }

  // ── Baseboard — warm cream strip at very bottom of texture
  const bH = Math.round(S * 0.15);
  cx.fillStyle = '#c8b458'; cx.fillRect(0, S - bH, S, bH);
  cx.fillStyle = 'rgba(240,215,100,0.40)'; cx.fillRect(0, S - bH + 2, S, 3);
  cx.fillStyle = 'rgba(40,30,4,0.60)';    cx.fillRect(0, S - bH,     S, 1.5);

  return c;
}

function makeCarpet() {
  const S = TEX_SIZE;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const cx = c.getContext('2d');

  // ── Base: dark olive / army green (matches reference)
  cx.fillStyle = '#3a3c14'; cx.fillRect(0, 0, S, S);

  // ── Loop-pile weave: 2×2 px squares simulating individual carpet loops
  for (let y = 0; y < S; y += 2) {
    for (let x = 0; x < S; x += 2) {
      const r = Math.random();
      if      (r < 0.28) cx.fillStyle = 'rgba(78,82,22,0.58)';  // top-lit loop
      else if (r < 0.58) cx.fillStyle = 'rgba(10,12,3,0.42)';   // shadow gap
      else               cx.fillStyle = 'rgba(54,58,16,0.32)';   // mid tone
      cx.fillRect(x, y, 1.7, 1.7);
    }
  }

  // Weft direction lines (horizontal grain of weave)
  for (let y = 0; y < S; y += 2) {
    cx.fillStyle = y % 4 === 0 ? 'rgba(18,20,5,0.12)' : 'rgba(62,66,20,0.08)';
    cx.fillRect(0, y, S, 0.8);
  }

  // Worn / dirty patches
  for (let i = 0; i < 6; i++) {
    const gx = Math.random() * S, gy = Math.random() * S;
    const g2 = cx.createRadialGradient(gx, gy, 0, gx, gy, 5 + Math.random() * 18);
    g2.addColorStop(0, 'rgba(12,14,4,0.30)');
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = g2; cx.fillRect(0, 0, S, S);
  }

  // Subtle lighter wear-track down centre
  const wg = cx.createLinearGradient(S * 0.2, 0, S * 0.8, 0);
  wg.addColorStop(0,   'rgba(0,0,0,0)');
  wg.addColorStop(0.5, 'rgba(72,76,24,0.10)');
  wg.addColorStop(1,   'rgba(0,0,0,0)');
  cx.fillStyle = wg; cx.fillRect(0, 0, S, S);

  return c;
}

function makeCeiling() {
  const S = TEX_SIZE;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const cx = c.getContext('2d');

  // ── Base: aged off-white / warm tan (matches reference — not bright white)
  cx.fillStyle = '#c2b882'; cx.fillRect(0, 0, S, S);

  // ── Coarse acoustic-tile surface (many small pores)
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * S, y = Math.random() * S;
    const r = 0.4 + Math.random() * 0.9;
    cx.fillStyle = `rgba(48,38,14,${0.14 + Math.random() * 0.24})`;
    cx.beginPath(); cx.arc(x, y, r, 0, Math.PI * 2); cx.fill();
  }

  // ── Heavy water stains (large, dark — like the reference)
  for (let i = 0; i < 9; i++) {
    const gx = Math.random() * S, gy = Math.random() * S;
    const sz = 10 + Math.random() * 32;
    const g  = cx.createRadialGradient(gx, gy, 0, gx, gy, sz);
    g.addColorStop(0,   `rgba(85,65,18,${0.32 + Math.random() * 0.28})`);
    g.addColorStop(0.55,`rgba(68,52,14,${0.14 + Math.random() * 0.12})`);
    g.addColorStop(1,   'rgba(0,0,0,0)');
    cx.fillStyle = g; cx.fillRect(0, 0, S, S);
  }

  // ── Tile grid channels — dark, prominent (32px per tile = 4×4 grid)
  cx.strokeStyle = 'rgba(22,17,6,0.82)'; cx.lineWidth = 2.2;
  for (let x = 0; x <= S; x += 32) { cx.beginPath(); cx.moveTo(x, 0); cx.lineTo(x, S); cx.stroke(); }
  for (let y = 0; y <= S; y += 32) { cx.beginPath(); cx.moveTo(0, y); cx.lineTo(S, y); cx.stroke(); }

  // Inner bevel highlight on each channel
  cx.strokeStyle = 'rgba(195,175,100,0.22)'; cx.lineWidth = 0.9;
  for (let x = 0; x <= S; x += 32) { cx.beginPath(); cx.moveTo(x + 2, 0); cx.lineTo(x + 2, S); cx.stroke(); }
  for (let y = 0; y <= S; y += 32) { cx.beginPath(); cx.moveTo(0, y + 2); cx.lineTo(S, y + 2); cx.stroke(); }

  return c;
}

// texture pixel cache
const texCache = new Map();
function getTexData(c, w, h) {
  if (texCache.has(c)) return texCache.get(c);
  const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h;
  const cx  = tmp.getContext('2d'); cx.drawImage(c, 0, 0);
  const d   = cx.getImageData(0, 0, w, h).data;
  texCache.set(c, d);
  return d;
}

let wallTex, carpetTex, ceilTex;

function initTextures() {
  wallTex   = makeWallpaper();
  carpetTex = makeCarpet();
  ceilTex   = makeCeiling();
  entitySprites.push(makeEntitySprite(0), makeEntitySprite(1));
  for (let d = 0; d < 4; d++) arrowSprites.push(makeArrowSprite(d));
}


// ── FILM GRAIN ───────────────────────────────────────────────

const GRAIN_FRAMES = 10;
const grainCanvases = [];
let grainFrame = 0;

function initGrain() {
  for (let f = 0; f < GRAIN_FRAMES; f++) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const cctx = c.getContext('2d');
    const d = cctx.createImageData(512, 512);
    for (let i = 0; i < d.data.length; i += 4) {
      // Heavier static: wider value range, some bright spikes
      const spike = Math.random() < 0.008;
      const v     = spike ? (180 + Math.random() * 75 | 0) : (Math.random() * 130 | 0);
      d.data[i]   = v;
      d.data[i+1] = v;
      d.data[i+2] = v;
      d.data[i+3] = spike ? 255 : (80 + Math.random() * 120 | 0);
    }
    cctx.putImageData(d, 0, 0);
    grainCanvases.push(c);
  }
}


// ── RENDER ───────────────────────────────────────────────────

function renderFloorCeiling(px) {
  const halfH  = H / 2;
  const dirX   = Math.cos(player.angle), dirY = Math.sin(player.angle);
  const planeX = -dirY * Math.tan(HALF_FOV);
  const planeY =  dirX * Math.tan(HALF_FOV);
  const TS = TEX_SIZE, TSM = TEX_MASK;

  const cData  = getTexData(carpetTex, TS, TS);
  const clData = getTexData(ceilTex,   TS, TS);

  for (let y = Math.floor(halfH) + 1; y < H; y++) {
    const rowDir0X = dirX - planeX, rowDir0Y = dirY - planeY;
    const rowDir1X = dirX + planeX, rowDir1Y = dirY + planeY;
    const p        = y - halfH;
    const rowDist  = (H * 0.5) / p;
    const stepX    = rowDist * (rowDir1X - rowDir0X) / W;
    const stepY    = rowDist * (rowDir1Y - rowDir0Y) / W;
    let floorX     = player.x + rowDist * rowDir0X;
    let floorY     = player.y + rowDist * rowDir0Y;

    const midX  = player.x + rowDist * dirX;
    const midY  = player.y + rowDist * dirY;
    const rowLB = getNearestLightBrightness(midX, midY);

    const fogT   = Math.min(1, rowDist / 16);
    const bright = (0.22 + rowLB * 0.78) * (1 - fogT * 0.58) * (0.58 + (1 - fogT) * 0.38);
    const cb     = bright * 0.68;  // ceiling tile is darker than floor between panels

    for (let x = 0; x < W; x++) {
      const wfx = floorX, wfy = floorY;
      const tx  = (Math.floor(wfx * TS)) & TSM;
      const ty  = (Math.floor(wfy * TS)) & TSM;
      floorX += stepX; floorY += stepY;
      const ti = (ty * TS + tx) * 4;

      // ── floor
      const fi = (y * W + x) * 4;
      px[fi]   = cData[ti]   * bright | 0;
      px[fi+1] = cData[ti+1] * bright | 0;
      px[fi+2] = cData[ti+2] * bright | 0;
      px[fi+3] = 255;

      // ── ceiling — recessed light panel or tile texture
      const ci  = ((H - 1 - y) * W + x) * 4;
      const wcx = wfx | 0, wcy = wfy | 0;  // fast floor — coords always positive
      const lh  = (wcx >= 0 && wcx < MW && wcy >= 0 && wcy < MH)
                  ? lightGrid[wcy][wcx] : null;

      if (lh) {
        const fx = wfx - wcx, fy = wfy - wcy;
        if (fx > 0.07 && fx < 0.93 && fy > 0.07 && fy < 0.93) {
          // ── Inside the flush light panel — frosted warm white
          const pf   = lh.flicker;
          const cenF = Math.max(0, 1 - Math.max(Math.abs(fx - 0.5), Math.abs(fy - 0.5)) * 2.6);
          const pb   = pf * (0.84 + cenF * 0.16);
          px[ci]   = Math.min(255, (248 * pb) | 0);
          px[ci+1] = Math.min(255, (245 * pb) | 0);
          px[ci+2] = Math.min(255, (222 * pb) | 0);
          px[ci+3] = 255;
        } else {
          // ── Narrow dark recess frame around the panel
          const rf = cb * 0.55;
          px[ci]   = clData[ti]   * rf | 0;
          px[ci+1] = clData[ti+1] * rf | 0;
          px[ci+2] = clData[ti+2] * rf | 0;
          px[ci+3] = 255;
        }
      } else {
        // ── Normal acoustic ceiling tile
        px[ci]   = clData[ti]   * cb | 0;
        px[ci+1] = clData[ti+1] * cb | 0;
        px[ci+2] = clData[ti+2] * cb | 0;
        px[ci+3] = 255;
      }
    }
  }
}

function renderWalls(px) {
  const TS    = TEX_SIZE, TSM = TEX_MASK;
  const wData = getTexData(wallTex, TS, TS);

  // Cast one ray per pair of columns — write 2px wide strips.
  // Halves castRay + getNearestLightBrightness calls with no visible difference.
  for (let col = 0; col < W; col += 2) {
    const hasNext  = col + 1 < W;
    const rayAngle = player.angle - HALF_FOV + (col / W) * FOV;
    const { dist, side, wallX, hitX, hitY } = castRay(rayAngle);
    const corrDist = dist * Math.cos(rayAngle - player.angle);
    zBuffer[col] = corrDist;
    if (hasNext) zBuffer[col + 1] = corrDist;

    const wallH   = Math.min(H * 3, H / corrDist);
    const wallTop = (H - wallH) * 0.5;
    const wallBot = wallTop + wallH;

    const wallLB   = getNearestLightBrightness(hitX, hitY);
    const fogT     = Math.min(1, corrDist / 18);
    const sideDark = side === 1 ? 0.80 : 1.0;
    const bright   = (0.22 + wallLB * 0.78) * sideDark * (1 - fogT * 0.68);

    const txf = wallX * TS;
    const tx0 = Math.floor(txf) & TSM;
    const tx1 = (tx0 + 1) & TSM;
    const xf  = txf - tx0;
    const xf1 = 1 - xf;

    const rowStart = Math.max(0, Math.ceil(wallTop));
    const rowEnd   = Math.min(H - 1, Math.ceil(wallBot));

    if (corrDist > 5) {
      // ── Nearest-neighbour for distant walls (much cheaper inner loop)
      for (let row = rowStart; row <= rowEnd; row++) {
        const ty0 = (((row - wallTop) / wallH * TS) | 0) & TSM;
        const ti  = (ty0 * TS + tx0) * 4;
        const r   = wData[ti]   * bright | 0;
        const g   = wData[ti+1] * bright | 0;
        const b   = wData[ti+2] * bright | 0;
        const pi  = (row * W + col) * 4;
        px[pi]   = r; px[pi+1] = g; px[pi+2] = b; px[pi+3] = 255;
        if (hasNext) { px[pi+4] = r; px[pi+5] = g; px[pi+6] = b; px[pi+7] = 255; }
      }
    } else {
      // ── Bilinear for close walls
      for (let row = rowStart; row <= rowEnd; row++) {
        const tyf = (row - wallTop) / wallH * TS;
        const ty0 = Math.floor(tyf) & TSM;
        const ty1 = (ty0 + 1) & TSM;
        const yf  = tyf - Math.floor(tyf);
        const yf1 = 1 - yf;

        const i00 = (ty0 * TS + tx0) * 4;
        const i10 = (ty0 * TS + tx1) * 4;
        const i01 = (ty1 * TS + tx0) * 4;
        const i11 = (ty1 * TS + tx1) * 4;
        const w00 = xf1 * yf1, w10 = xf * yf1, w01 = xf1 * yf, w11 = xf * yf;

        const r = (wData[i00]*w00 + wData[i10]*w10 + wData[i01]*w01 + wData[i11]*w11) * bright | 0;
        const g = (wData[i00+1]*w00 + wData[i10+1]*w10 + wData[i01+1]*w01 + wData[i11+1]*w11) * bright | 0;
        const b = (wData[i00+2]*w00 + wData[i10+2]*w10 + wData[i01+2]*w01 + wData[i11+2]*w11) * bright | 0;
        const pi = (row * W + col) * 4;
        px[pi]   = r; px[pi+1] = g; px[pi+2] = b; px[pi+3] = 255;
        if (hasNext) { px[pi+4] = r; px[pi+5] = g; px[pi+6] = b; px[pi+7] = 255; }
      }
    }
  }
}

// Lights are now embedded flush into the ceiling plane (renderFloorCeiling).
// This pass only adds the soft diffuse ambient spill that falls down from each panel.
function renderLightFixtures() {
  for (const l of lights) {
    const dx   = l.x - player.x, dy = l.y - player.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > 20 || dist < 0.3) continue;

    let angle = Math.atan2(dy, dx) - player.angle;
    while (angle >  Math.PI) angle -= 2 * Math.PI;
    while (angle < -Math.PI) angle += 2 * Math.PI;
    if (Math.abs(angle) > HALF_FOV + 0.3) continue;

    const corrDist = dist * Math.cos(angle);
    if (corrDist < 0.1) continue;
    const intensity = l.flicker;
    if (intensity < 0.02) continue;

    // Only render glow if the panel cell is unoccluded by a wall
    const screenX = W / 2 + (angle / HALF_FOV) * (W / 2);
    const cx0     = Math.round(screenX);
    if (cx0 < 0 || cx0 >= W || corrDist > zBuffer[cx0]) continue;

    const scale   = H / corrDist;
    const screenY = (H - scale) / 2;   // ceiling plane Y

    // Wide, very soft downward spill — fluorescent ambient wash
    const glowW = scale * 1.8;
    const glowH = scale * 2.6;
    const glow  = ctx.createRadialGradient(
      screenX, screenY, 0,
      screenX, screenY, glowH
    );
    glow.addColorStop(0,    `rgba(255,252,210,${intensity * 0.18})`);
    glow.addColorStop(0.4,  `rgba(240,228,155,${intensity * 0.055})`);
    glow.addColorStop(1,    'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(screenX - glowW, screenY - scale * 0.06, glowW * 2, glowH * 1.1);
  }
}

function renderPostProcess() {
  // ── Advance grain frame
  grainFrame = (grainFrame + 1) % GRAIN_FRAMES;

  // ── Dense CRT scanlines
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = '#000';
  for (let y = 0; y < H; y += 2) ctx.fillRect(0, y, W, 1);
  ctx.restore();

  // ── Heavy static noise (two grain layers, screen blend)
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.22;
  const gc = grainCanvases[grainFrame];
  for (let x = 0; x < W; x += 512)
    for (let y = 0; y < H; y += 512)
      ctx.drawImage(gc, x, y);
  // Second offset layer for denser coverage
  ctx.globalAlpha = 0.11;
  ctx.drawImage(grainCanvases[(grainFrame + 4) % GRAIN_FRAMES], 0, 0, W, H);
  ctx.restore();

  // ── Chromatic aberration — stronger than before (4 px)
  ctx.save();
  ctx.globalAlpha = 0.028;
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = 'red';  ctx.fillRect( 4, 0, W, H);
  ctx.fillStyle = 'cyan'; ctx.fillRect(-4, 0, W, H);
  ctx.restore();

  // ── Horizontal sync tear (occasional single/multi-line flicker)
  if (Math.random() < 0.07) {
    const ty = Math.random() * H | 0;
    const th = 1 + (Math.random() * 3 | 0);
    ctx.save();
    ctx.globalAlpha = 0.20 + Math.random() * 0.12;
    ctx.fillStyle   = '#fff';
    ctx.fillRect(0, ty, W, th);
    ctx.restore();
  }

  // ── Rare full-frame static burst
  if (Math.random() < 0.011) {
    ctx.save();
    ctx.globalAlpha = 0.08 + Math.random() * 0.09;
    ctx.fillStyle   = '#aaa';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // ── Vignette
  const vig = ctx.createRadialGradient(W/2, H/2, H * 0.08, W/2, H/2, H * 0.78);
  vig.addColorStop(0,    'rgba(0,0,0,0)');
  vig.addColorStop(0.55, 'rgba(0,0,0,0.15)');
  vig.addColorStop(1,    'rgba(0,0,0,0.88)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

function render() {
  const imgData = ctx.createImageData(W, H);
  const px = imgData.data;

  renderFloorCeiling(px);
  renderWalls(px);

  ctx.putImageData(imgData, 0, 0);

  renderLightFixtures();
  renderEntity();
  renderArrows();
  renderPostProcess();   // now includes grain + static
  renderCutscene();      // always last — draws over everything

  // Death screen
  if (player.dead) {
    ctx.fillStyle = 'rgba(45,0,0,0.80)';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle    = 'rgba(235,75,55,1.0)';
    ctx.font         = `${Math.round(H * 0.075)}px monospace`;
    ctx.fillText('CONSUMED', W / 2, H / 2 - H * 0.04);
    ctx.fillStyle    = 'rgba(185,58,42,0.60)';
    ctx.font         = `${Math.round(H * 0.022)}px monospace`;
    ctx.fillText('click to restart', W / 2, H / 2 + H * 0.09);
    ctx.restore();
  }
}


// ── UPDATE ───────────────────────────────────────────────────

let elapsed = 0;

function update(dt) {
  const baseSpeed = 0.008;

  // Sprint stamina only drains while actually moving
  const isMoving = keys['KeyW'] || keys['ArrowUp'] || keys['KeyS'] || keys['ArrowDown'];
  if (sprinting && isMoving) {
    stamina -= dt * STAMINA_DRAIN;
    if (stamina <= 0) { stamina = 0; sprinting = false; }
  } else if (!sprinting) {
    stamina = Math.min(1, stamina + dt * STAMINA_CHARGE);
  }

  const speed = sprinting ? baseSpeed * SPRINT_MULT : baseSpeed;

  if (keys['KeyW'] || keys['ArrowUp']) {
    const nx = player.x + Math.cos(player.angle) * speed;
    const ny = player.y + Math.sin(player.angle) * speed;
    if (getMap(nx, player.y) === 0) player.x = nx;
    if (getMap(player.x, ny) === 0) player.y = ny;
  }
  if (keys['KeyS'] || keys['ArrowDown']) {
    const nx = player.x - Math.cos(player.angle) * speed;
    const ny = player.y - Math.sin(player.angle) * speed;
    if (getMap(nx, player.y) === 0) player.x = nx;
    if (getMap(player.x, ny) === 0) player.y = ny;
  }
  if (keys['KeyA'] || keys['ArrowLeft'])  player.angle -= 0.018;
  if (keys['KeyD'] || keys['ArrowRight']) player.angle += 0.018;

  // ── Stamina bar colour
  staminaFill.style.width = (stamina * 100) + '%';
  if (sprinting && isMoving) {
    staminaFill.style.background = 'rgba(255,215,80,0.75)';   // draining — bright amber
  } else if (stamina < 1) {
    staminaFill.style.background = 'rgba(255,175,40,0.28)';   // recharging — dim
  } else {
    staminaFill.style.background = 'rgba(255,195,60,0.45)';   // full
  }

  elapsed += dt;
  const s = Math.floor(elapsed) % 60;
  const m = Math.floor(elapsed / 60) % 60;
  const h = Math.floor(elapsed / 3600);
  timeLostEl.textContent =
    `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;

  updateLights(dt);
  updateEntity(dt);
  updateArrows(dt);
  updateCutscene(dt);
}


// ── GAME LOOP ────────────────────────────────────────────────

let lastTime = 0;

function loop(ts) {
  if (!started) { requestAnimationFrame(loop); return; }
  const dt = Math.min((ts - lastTime) / 1000, 0.05);
  lastTime = ts;
  if (!player.dead) update(dt);
  render();
  requestAnimationFrame(loop);
}

startScreen.addEventListener('click', () => {
  started = true;
  startScreen.style.display = 'none';
  generateMap();
  generateLights();
  initTextures();
  initGrain();
  spawnEntity();
  generateArrowPath();
  lastTime = performance.now();
  requestAnimationFrame(loop);
});

// Restart after death
document.addEventListener('click', () => {
  if (!started || !player.dead) return;
  player.dead  = false;
  player.angle = 0;
  elapsed      = 0;
  sprinting    = false;
  stamina      = 1.0;
  entityData.active = false;
  cutscene.active   = false;
  cutscene.done     = false;
  generateMap();
  generateLights();
  spawnEntity();
  generateArrowPath();
});

requestAnimationFrame(loop);
