// ===================== CONSTANTS =====================
const MAP_W = 6000;
const MAP_H = 6000;
const FOOD_COUNT = 3000;
const VIRUS_COUNT = 15;
const BOT_COUNT = 30;
const MAX_CELLS = 16;
const SPLIT_MIN_MASS = 36;
const EJECT_MASS = 13;
const EJECT_COST = 16;
const EJECT_SPEED = 25;
const VIRUS_MASS = 100;
const VIRUS_FEED_NEED = 7;
const MERGE_TIME_BASE = 15;
const MERGE_TIME_MASS = 0.02;
const DECAY_RATE = 0.002;
const DECAY_MIN = 150;
const SPEED_MULT = 11.0;
const EAT_OVERLAP = 0.6;
const SPLIT_BOOST = 18;
const SPLIT_INITIAL_OFFSET = 0.5;
const FRICTION_BASE = 0.04;
const REPULSION_STRENGTH = 0.3;
const MERGE_ANIM_SPEED = 10.0;
const VIRUS_EXPLODE_PIECES = 8;

// Spatial grid constants
const GRID_SIZE = 200; // size of each grid cell
const GRID_COLS = Math.ceil(MAP_W / GRID_SIZE);
const GRID_ROWS = Math.ceil(MAP_H / GRID_SIZE);

// ===================== TYPES =====================
export interface Vec2 { x: number; y: number; }

export interface Cell {
  x: number; y: number;
  mass: number;
  vx: number; vy: number;
  mergeTime: number;
  color: string;
  visualRadius: number;
}

export interface Food {
  x: number; y: number;
  color: string;
  size: number;
}

export interface EjectedMass {
  x: number; y: number;
  mass: number;
  vx: number; vy: number;
  color: string;
  age: number;
}

export interface Virus {
  x: number; y: number;
  mass: number;
  fed: number;
  feedAngle: number;
}

export interface Player {
  id: number;
  name: string;
  cells: Cell[];
  color: string;
  alive: boolean;
  score: number;
  isBot: boolean;
  target: Vec2;
  respawnTimer: number; // seconds until respawn (-1 = alive or waiting)
}

export interface GameState {
  players: Player[];
  food: Food[];
  ejected: EjectedMass[];
  viruses: Virus[];
  me: number;
  mapW: number;
  mapH: number;
  tick: number;
  foodGrid: (Food[])[];  // spatial grid for food
}

// ===================== HELPERS =====================
function rand(a: number, b: number) { return a + Math.random() * (b - a); }
function randInt(a: number, b: number) { return Math.floor(rand(a, b)); }
function dist(a: Vec2, b: Vec2) { return Math.hypot(a.x - b.x, a.y - b.y); }
function distSq(a: Vec2, b: Vec2) { const dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy; }
function massToRadius(mass: number) { return Math.sqrt(mass) * 4.5; }
function getSpeed(mass: number) { return SPEED_MULT * Math.pow(mass, -0.439) * 40; }
function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }
function clamp(v: number, min: number, max: number) { return Math.max(min, Math.min(max, v)); }

function gridIdx(x: number, y: number): number {
  const col = clamp(Math.floor(x / GRID_SIZE), 0, GRID_COLS - 1);
  const row = clamp(Math.floor(y / GRID_SIZE), 0, GRID_ROWS - 1);
  return row * GRID_COLS + col;
}

const COLORS = [
  '#f44336','#e91e63','#9c27b0','#673ab7','#3f51b5','#2196f3',
  '#03a9f4','#00bcd4','#009688','#4caf50','#8bc34a','#cddc39',
  '#ffeb3b','#ffc107','#ff9800','#ff5722','#795548','#607d8b',
];
const FOOD_COLORS = [
  '#ff6b6b','#feca57','#48dbfb','#ff9ff3','#54a0ff',
  '#5f27cd','#01a3a4','#f368e0','#ff6348','#7bed9f',
  '#70a1ff','#ffa502','#2ed573','#1e90ff','#ff4757',
];

function randColor() { return COLORS[randInt(0, COLORS.length)]; }
function randFoodColor() { return FOOD_COLORS[randInt(0, FOOD_COLORS.length)]; }

// ===================== INIT =====================
function createFood(): Food {
  return { x: rand(0, MAP_W), y: rand(0, MAP_H), color: randFoodColor(), size: rand(5, 9) };
}

function createVirus(): Virus {
  return { x: rand(200, MAP_W - 200), y: rand(200, MAP_H - 200), mass: VIRUS_MASS, fed: 0, feedAngle: 0 };
}

function createCell(x: number, y: number, mass: number, color: string): Cell {
  return {
    x, y, mass, color,
    vx: 0, vy: 0,
    mergeTime: 0,
    visualRadius: massToRadius(mass),
  };
}

function createPlayer(id: number, name: string, isBot: boolean): Player {
  const color = randColor();
  return {
    id, name, color, isBot, alive: true, score: 0,
    target: { x: MAP_W / 2, y: MAP_H / 2 },
    cells: [createCell(rand(200, MAP_W - 200), rand(200, MAP_H - 200), 10, color)],
    respawnTimer: -1,
  };
}

function buildFoodGrid(food: Food[]): (Food[])[] {
  const grid: (Food[])[] = new Array(GRID_COLS * GRID_ROWS);
  for (let i = 0; i < grid.length; i++) grid[i] = [];
  for (const f of food) {
    grid[gridIdx(f.x, f.y)].push(f);
  }
  return grid;
}

export function initGame(playerName: string): GameState {
  const food: Food[] = [];
  for (let i = 0; i < FOOD_COUNT; i++) food.push(createFood());

  const viruses: Virus[] = [];
  for (let i = 0; i < VIRUS_COUNT; i++) viruses.push(createVirus());

  const players: Player[] = [];
  players.push(createPlayer(0, playerName, false));
  const botNames = ['Hungy','NomNom','BigBlob','Speedy','Snaky','Chomper','Splitter','Vibes',
    'GG','Noob','Pro','CellKing','BlobFish','Munch','Zoomer','Dasher','Ghost','Lurker','Chaos','Feeder',
    'Apex','Titan','Razor','Storm','Venom','Blitz','Fang','Pulse','Drift','Surge'];
  for (let i = 1; i <= BOT_COUNT; i++) {
    players.push(createPlayer(i, botNames[i - 1] || `Bot${i}`, true));
  }

  return { players, food, ejected: [], viruses, me: 0, mapW: MAP_W, mapH: MAP_H, tick: 0, foodGrid: buildFoodGrid(food) };
}

// ===================== PLAYER HELPERS =====================
function playerCenter(p: Player): Vec2 {
  if (p.cells.length === 0) return { x: 0, y: 0 };
  let tx = 0, ty = 0, tm = 0;
  for (const c of p.cells) { tx += c.x * c.mass; ty += c.y * c.mass; tm += c.mass; }
  return { x: tx / tm, y: ty / tm };
}

function playerTotalMass(p: Player): number {
  let m = 0; for (const c of p.cells) m += c.mass; return m;
}

// ===================== PHYSICS =====================
function applyFriction(v: number, dtS: number): number {
  return v * Math.pow(FRICTION_BASE, dtS);
}

function applyCellRepulsion(a: Cell, b: Cell, dtS: number) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dSq = dx * dx + dy * dy;
  const rSum = massToRadius(a.mass) + massToRadius(b.mass);

  if (dSq < rSum * rSum && dSq > 0.01) {
    const d = Math.sqrt(dSq);
    const overlap = rSum - d;
    const nx = dx / d;
    const ny = dy / d;

    const force = overlap * REPULSION_STRENGTH;
    const massRatioA = b.mass / (a.mass + b.mass);
    const massRatioB = a.mass / (a.mass + b.mass);

    const impulse = force * Math.min(dtS * 14, 1);
    a.x -= nx * impulse * massRatioA;
    a.y -= ny * impulse * massRatioA;
    b.x += nx * impulse * massRatioB;
    b.y += ny * impulse * massRatioB;
  }
}

function tryMergeCells(p: Player, dtS: number) {
  for (let i = 0; i < p.cells.length; i++) {
    for (let j = i + 1; j < p.cells.length; j++) {
      const a = p.cells[i], b = p.cells[j];
      const dx = a.x - b.x, dy = a.y - b.y;
      const dSq = dx * dx + dy * dy;
      const rA = massToRadius(a.mass);
      const rB = massToRadius(b.mass);
      const rSum = rA + rB;

      if (dSq < rSum * rSum) {
        if (a.mergeTime > 0 || b.mergeTime > 0) {
          applyCellRepulsion(a, b, dtS);
        } else {
          const d = Math.sqrt(dSq);
          const overlapRatio = 1 - (d / rSum);

          if (overlapRatio > 0.1) {
            const bigger = a.mass >= b.mass ? a : b;
            const smaller = a.mass >= b.mass ? b : a;
            const smallerIdx = a.mass >= b.mass ? j : i;

            // Smooth merge animation
            const mergeLerp = clamp(MERGE_ANIM_SPEED * dtS, 0, 0.8);
            smaller.x = lerp(smaller.x, bigger.x, mergeLerp);
            smaller.y = lerp(smaller.y, bigger.y, mergeLerp);

            const massTransfer = smaller.mass * clamp(MERGE_ANIM_SPEED * dtS, 0, 0.8);
            bigger.mass += massTransfer;
            smaller.mass -= massTransfer;

            if (smaller.mass < 1 || dist(smaller, bigger) < 3) {
              bigger.mass += smaller.mass;
              p.cells.splice(smallerIdx, 1);
              if (smallerIdx <= i) i--;
              j--;
            }
          } else {
            // Gentle attraction
            const midX = (a.x + b.x) / 2;
            const midY = (a.y + b.y) / 2;
            const attract = clamp(dtS * 3, 0, 0.3);
            a.x += (midX - a.x) * attract;
            a.y += (midY - a.y) * attract;
            b.x += (midX - b.x) * attract;
            b.y += (midY - b.y) * attract;
          }
        }
      }
    }
  }
}

// ===================== UPDATE =====================
export function updateGame(state: GameState, dt: number, mouseWorld: Vec2): GameState {
  state.tick++;
  const dtS = dt / 1000;
  const dtClamped = Math.min(dtS, 0.035); // tighter cap for stability

  // Set human target
  const me = state.players[state.me];
  if (me && me.alive) me.target = mouseWorld;

  // Bot AI (stagger — only update a subset each frame for perf)
  const botStartIdx = state.tick % 3; // process 1/3 of bots per frame
  for (let i = botStartIdx; i < state.players.length; i += 3) {
    const p = state.players[i];
    if (!p.isBot || !p.alive) continue;
    botAI(state, p);
  }

  // Respawn timers for bots
  for (const p of state.players) {
    if (p.isBot && !p.alive && p.respawnTimer >= 0) {
      p.respawnTimer -= dtClamped;
      if (p.respawnTimer <= 0) {
        p.alive = true;
        p.respawnTimer = -1;
        p.cells = [createCell(rand(200, MAP_W - 200), rand(200, MAP_H - 200), 10, p.color)];
      }
    }
  }

  // Move cells
  for (const p of state.players) {
    if (!p.alive) continue;
    for (const c of p.cells) {
      const dx = p.target.x - c.x;
      const dy = p.target.y - c.y;
      const dSq = dx * dx + dy * dy;
      const speed = getSpeed(c.mass);

      if (dSq > 4) {
        const d = Math.sqrt(dSq);
        c.x += (dx / d) * speed * dtClamped;
        c.y += (dy / d) * speed * dtClamped;
      }

      // Apply boost velocity
      c.x += c.vx * dtClamped * 60;
      c.y += c.vy * dtClamped * 60;
      c.vx = applyFriction(c.vx, dtClamped);
      c.vy = applyFriction(c.vy, dtClamped);

      if (Math.abs(c.vx) < 0.01) c.vx = 0;
      if (Math.abs(c.vy) < 0.01) c.vy = 0;

      const r = massToRadius(c.mass);
      c.x = clamp(c.x, r, MAP_W - r);
      c.y = clamp(c.y, r, MAP_H - r);

      if (c.mergeTime > 0) c.mergeTime -= dtClamped;

      if (c.mass > DECAY_MIN) {
        c.mass -= c.mass * DECAY_RATE * dtClamped;
      }

      // Smooth visual radius
      const targetRadius = massToRadius(c.mass);
      c.visualRadius = lerp(c.visualRadius, targetRadius, clamp(dtClamped * 12, 0, 1));
    }

    tryMergeCells(p, dtClamped);
    p.score = Math.max(p.score, playerTotalMass(p));
  }

  // Move ejected mass
  for (let ei = state.ejected.length - 1; ei >= 0; ei--) {
    const e = state.ejected[ei];
    e.x += e.vx * dtClamped * 60;
    e.y += e.vy * dtClamped * 60;
    e.vx = applyFriction(e.vx, dtClamped);
    e.vy = applyFriction(e.vy, dtClamped);
    e.age += dtClamped;
    e.x = clamp(e.x, 0, MAP_W);
    e.y = clamp(e.y, 0, MAP_H);
    // Remove old ejected mass that's been sitting around too long
    if (e.age > 30) {
      state.ejected.splice(ei, 1);
    }
  }

  // Rebuild food grid every few ticks (food doesn't move, only gets eaten/replaced)
  const needGridRebuild = state.tick % 30 === 0;
  if (needGridRebuild) {
    state.foodGrid = buildFoodGrid(state.food);
  }

  // Eat food using spatial grid
  // track food changes
  for (const p of state.players) {
    if (!p.alive) continue;
    for (const c of p.cells) {
      const cr = massToRadius(c.mass);
      const crSq = cr * cr;
      // Determine which grid cells to check
      const minCol = clamp(Math.floor((c.x - cr) / GRID_SIZE), 0, GRID_COLS - 1);
      const maxCol = clamp(Math.floor((c.x + cr) / GRID_SIZE), 0, GRID_COLS - 1);
      const minRow = clamp(Math.floor((c.y - cr) / GRID_SIZE), 0, GRID_ROWS - 1);
      const maxRow = clamp(Math.floor((c.y + cr) / GRID_SIZE), 0, GRID_ROWS - 1);

      for (let row = minRow; row <= maxRow; row++) {
        for (let col = minCol; col <= maxCol; col++) {
          const bucket = state.foodGrid[row * GRID_COLS + col];
          for (let fi = bucket.length - 1; fi >= 0; fi--) {
            const f = bucket[fi];
            if (distSq(c, f) < crSq) {
              c.mass += 1;
              // Replace food in main array
              const mainIdx = state.food.indexOf(f);
              if (mainIdx !== -1) {
                const nf = createFood();
                state.food[mainIdx] = nf;
                // Remove from old bucket, add to new bucket
                bucket.splice(fi, 1);
                state.foodGrid[gridIdx(nf.x, nf.y)].push(nf);
              }
              // food was replaced
            }
          }
        }
      }
    }
  }

  // Eat ejected mass (much fewer items, no grid needed)
  for (const p of state.players) {
    if (!p.alive) continue;
    for (const c of p.cells) {
      const cr = massToRadius(c.mass);
      const crEat = cr * EAT_OVERLAP;
      const crEatSq = crEat * crEat;
      for (let ei = state.ejected.length - 1; ei >= 0; ei--) {
        const e = state.ejected[ei];
        if (e.age < 0.3) continue;
        if (distSq(c, e) < crEatSq) {
          c.mass += e.mass;
          state.ejected.splice(ei, 1);
        }
      }
    }
  }

  // Feed viruses
  for (const v of state.viruses) {
    const vr = massToRadius(v.mass);
    const vrSq = vr * vr;
    for (let ei = state.ejected.length - 1; ei >= 0; ei--) {
      const e = state.ejected[ei];
      if (e.age < 0.15) continue;
      if (distSq(v, e) < vrSq) {
        v.fed++;
        v.feedAngle = Math.atan2(e.vy, e.vx);
        state.ejected.splice(ei, 1);
        if (v.fed >= VIRUS_FEED_NEED) {
          const angle = v.feedAngle;
          const nv = createVirus();
          nv.x = v.x + Math.cos(angle) * vr * 2;
          nv.y = v.y + Math.sin(angle) * vr * 2;
          state.viruses.push(nv);
          v.fed = 0;
        }
      }
    }
  }

  // Player eats player — with early distance check
  for (let i = 0; i < state.players.length; i++) {
    const a = state.players[i];
    if (!a.alive) continue;
    for (let j = 0; j < state.players.length; j++) {
      if (i === j) continue;
      const b = state.players[j];
      if (!b.alive) continue;

      // Quick bounding box check between player clusters
      const ac = playerCenter(a);
      const bc = playerCenter(b);
      const maxRange = massToRadius(playerTotalMass(a)) + massToRadius(playerTotalMass(b)) + 200;
      if (distSq(ac, bc) > maxRange * maxRange) continue;

      for (const acell of a.cells) {
        const ar = massToRadius(acell.mass);
        for (let bci = b.cells.length - 1; bci >= 0; bci--) {
          const bcell = b.cells[bci];
          if (acell.mass > bcell.mass * 1.15) {
            const br = massToRadius(bcell.mass);
            const eatDist = ar - br * EAT_OVERLAP;
            if (distSq(acell, bcell) < eatDist * eatDist) {
              acell.mass += bcell.mass;
              b.cells.splice(bci, 1);
              if (b.cells.length === 0) {
                b.alive = false;
                if (b.isBot) {
                  b.respawnTimer = 3.0; // respawn in 3 seconds
                }
              }
            }
          }
        }
      }
    }
  }

  // Virus collision
  for (const p of state.players) {
    if (!p.alive) continue;
    for (let ci = p.cells.length - 1; ci >= 0; ci--) {
      const c = p.cells[ci];
      if (c.mass < VIRUS_MASS * 1.15) continue;
      const cr = massToRadius(c.mass);
      for (const v of state.viruses) {
        const vr = massToRadius(v.mass);
        const eatDist = cr - vr * 0.5;
        if (distSq(c, v) < eatDist * eatDist) {
          virusExplode(p, ci);
          v.x = rand(200, MAP_W - 200);
          v.y = rand(200, MAP_H - 200);
          v.fed = 0;
          break;
        }
      }
    }
  }

  // Replenish food
  while (state.food.length < FOOD_COUNT) {
    const nf = createFood();
    state.food.push(nf);
    state.foodGrid[gridIdx(nf.x, nf.y)].push(nf);
  }

  return state;
}

function virusExplode(p: Player, cellIdx: number) {
  const c = p.cells[cellIdx];
  const pieces = Math.min(VIRUS_EXPLODE_PIECES, MAX_CELLS - p.cells.length + 1);
  if (pieces <= 1) return;

  const massPerPiece = c.mass / pieces;
  c.mass = massPerPiece;
  c.mergeTime = MERGE_TIME_BASE + massPerPiece * MERGE_TIME_MASS;
  c.visualRadius = massToRadius(massPerPiece);

  for (let i = 1; i < pieces; i++) {
    const angle = (Math.PI * 2 * i) / pieces + rand(-0.3, 0.3);
    const boostMult = rand(0.5, 0.9);
    const r = massToRadius(massPerPiece);
    const nc = createCell(
      c.x + Math.cos(angle) * r * 0.5,
      c.y + Math.sin(angle) * r * 0.5,
      massPerPiece, c.color
    );
    nc.vx = Math.cos(angle) * SPLIT_BOOST * boostMult * 0.4;
    nc.vy = Math.sin(angle) * SPLIT_BOOST * boostMult * 0.4;
    nc.mergeTime = MERGE_TIME_BASE + massPerPiece * MERGE_TIME_MASS;
    nc.visualRadius = r * 0.3;
    p.cells.push(nc);
  }
}

// ===================== ACTIONS =====================
export function splitPlayer(state: GameState, playerId: number) {
  const p = state.players[playerId];
  if (!p || !p.alive) return;

  const cellsToSplit = [...p.cells];
  for (const c of cellsToSplit) {
    if (p.cells.length >= MAX_CELLS) break;
    if (c.mass < SPLIT_MIN_MASS) continue;

    const pc = playerCenter(p);
    const dx = p.target.x - pc.x;
    const dy = p.target.y - pc.y;
    const d = Math.hypot(dx, dy);
    const angle = d > 1 ? Math.atan2(dy, dx) : Math.random() * Math.PI * 2;

    const newMass = c.mass / 2;
    c.mass = newMass;
    const mergeTime = MERGE_TIME_BASE + newMass * MERGE_TIME_MASS;
    c.mergeTime = mergeTime;

    const r = massToRadius(newMass);
    const nc = createCell(
      c.x + Math.cos(angle) * r * SPLIT_INITIAL_OFFSET,
      c.y + Math.sin(angle) * r * SPLIT_INITIAL_OFFSET,
      newMass, c.color
    );
    nc.vx = Math.cos(angle) * SPLIT_BOOST * 0.45;
    nc.vy = Math.sin(angle) * SPLIT_BOOST * 0.45;
    nc.mergeTime = mergeTime;
    nc.visualRadius = r * 0.75;
    p.cells.push(nc);
  }
}

export function ejectMass(state: GameState, playerId: number) {
  const p = state.players[playerId];
  if (!p || !p.alive) return;

  const center = playerCenter(p);
  const dx = p.target.x - center.x;
  const dy = p.target.y - center.y;
  const d = Math.hypot(dx, dy);
  const angle = d > 1 ? Math.atan2(dy, dx) : 0;

  for (const c of p.cells) {
    if (c.mass < EJECT_COST + 10) continue;
    c.mass -= EJECT_COST;

    const r = massToRadius(c.mass);
    state.ejected.push({
      x: c.x + Math.cos(angle) * r,
      y: c.y + Math.sin(angle) * r,
      mass: EJECT_MASS,
      vx: Math.cos(angle) * EJECT_SPEED * 0.6,
      vy: Math.sin(angle) * EJECT_SPEED * 0.6,
      color: c.color,
      age: 0,
    });
  }
}

// ===================== BOT AI =====================
function botAI(state: GameState, bot: Player) {
  if (!bot.alive) return;
  const center = playerCenter(bot);
  const totalMass = playerTotalMass(bot);

  let nearestThreat: Vec2 | null = null;
  let threatDist = Infinity;
  let nearestPrey: Vec2 | null = null;
  let preyDist = Infinity;

  for (const p of state.players) {
    if (p.id === bot.id || !p.alive) continue;
    const pm = playerTotalMass(p);
    const pc = playerCenter(p);
    const dSq = distSq(center, pc);

    if (pm > totalMass * 1.15 && dSq < 800 * 800) {
      if (dSq < threatDist) { threatDist = dSq; nearestThreat = pc; }
    }
    if (totalMass > pm * 1.15 && dSq < 700 * 700) {
      if (dSq < preyDist) { preyDist = dSq; nearestPrey = pc; }
    }
  }

  if (nearestThreat && threatDist < 550 * 550) {
    bot.target = {
      x: center.x + (center.x - nearestThreat.x) * 4,
      y: center.y + (center.y - nearestThreat.y) * 4,
    };
    if (threatDist < 250 * 250 && totalMass > 80 && bot.cells.length < 3 && Math.random() < 0.03) {
      splitPlayer(state, bot.id);
    }
    return;
  }

  if (nearestPrey) {
    bot.target = nearestPrey;
    if (preyDist < 400 * 400 && totalMass > 80 && bot.cells.length < 6 && Math.random() < 0.04) {
      splitPlayer(state, bot.id);
    }
    if (Math.random() < 0.005 && totalMass > 50) {
      ejectMass(state, bot.id);
    }
    return;
  }

  // Find nearest food using spatial grid — sample nearby cells only
  const col = clamp(Math.floor(center.x / GRID_SIZE), 0, GRID_COLS - 1);
  const row = clamp(Math.floor(center.y / GRID_SIZE), 0, GRID_ROWS - 1);
  let bestFood: Food | null = null;
  let bestFoodDist = Infinity;
  const searchRadius = 3; // check 7x7 grid cells around bot

  for (let dr = -searchRadius; dr <= searchRadius; dr++) {
    for (let dc = -searchRadius; dc <= searchRadius; dc++) {
      const r2 = row + dr, c2 = col + dc;
      if (r2 < 0 || r2 >= GRID_ROWS || c2 < 0 || c2 >= GRID_COLS) continue;
      const bucket = state.foodGrid[r2 * GRID_COLS + c2];
      for (const f of bucket) {
        const dSq = distSq(center, f);
        if (dSq < bestFoodDist) { bestFoodDist = dSq; bestFood = f; }
      }
    }
  }

  if (bestFood) {
    bot.target = bestFood;
  } else {
    if (Math.random() < 0.01) {
      bot.target = { x: rand(100, MAP_W - 100), y: rand(100, MAP_H - 100) };
    }
  }
}

// ===================== EXPORTS =====================
export { playerCenter, playerTotalMass, massToRadius, MAP_W, MAP_H };
