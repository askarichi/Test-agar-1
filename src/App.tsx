import { useEffect, useRef, useState, useCallback } from 'react';
import {
  initGame, updateGame, splitPlayer, ejectMass,
  playerCenter, playerTotalMass, massToRadius,
  MAP_W, MAP_H,
  type GameState, type Vec2, type Player,
} from './game/engine';

// ===================== COLOR UTILS =====================
function darkenColor(hex: string, amount: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgb(${Math.floor(r * (1 - amount))},${Math.floor(g * (1 - amount))},${Math.floor(b * (1 - amount))})`;
}

function lightenColor(hex: string, amount: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgb(${Math.min(255, Math.floor(r + (255 - r) * amount))},${Math.min(255, Math.floor(g + (255 - g) * amount))},${Math.min(255, Math.floor(b + (255 - b) * amount))})`;
}

// ===================== RENDERER =====================
function drawGrid(ctx: CanvasRenderingContext2D, cam: { x: number; y: number; zoom: number }, w: number, h: number) {
  const gridSize = 50;
  ctx.strokeStyle = '#ddd';
  ctx.lineWidth = 0.8;

  const startX = Math.floor((cam.x - w / 2 / cam.zoom) / gridSize) * gridSize;
  const endX = Math.ceil((cam.x + w / 2 / cam.zoom) / gridSize) * gridSize;
  const startY = Math.floor((cam.y - h / 2 / cam.zoom) / gridSize) * gridSize;
  const endY = Math.ceil((cam.y + h / 2 / cam.zoom) / gridSize) * gridSize;

  ctx.beginPath();
  for (let x = startX; x <= endX; x += gridSize) {
    const sx = (x - cam.x) * cam.zoom + w / 2;
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, h);
  }
  for (let y = startY; y <= endY; y += gridSize) {
    const sy = (y - cam.y) * cam.zoom + h / 2;
    ctx.moveTo(0, sy);
    ctx.lineTo(w, sy);
  }
  ctx.stroke();
}

function drawBorder(ctx: CanvasRenderingContext2D, cam: { x: number; y: number; zoom: number }, w: number, h: number) {
  ctx.strokeStyle = '#555';
  ctx.lineWidth = 6;
  const bx = (0 - cam.x) * cam.zoom + w / 2;
  const by = (0 - cam.y) * cam.zoom + h / 2;
  const bw = MAP_W * cam.zoom;
  const bh = MAP_H * cam.zoom;
  ctx.strokeRect(bx, by, bw, bh);
}

function worldToScreen(pos: Vec2, cam: { x: number; y: number; zoom: number }, w: number, h: number): Vec2 {
  return {
    x: (pos.x - cam.x) * cam.zoom + w / 2,
    y: (pos.y - cam.y) * cam.zoom + h / 2,
  };
}

function drawVirus(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const spikes = 20;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const angle = (Math.PI * i) / spikes;
    const rad = i % 2 === 0 ? r * 1.15 : r * 0.85;
    const px = x + Math.cos(angle) * rad;
    const py = y + Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(51, 204, 51, 0.5)';
  ctx.fill();
  ctx.strokeStyle = '#1a8a1a';
  ctx.lineWidth = 3;
  ctx.stroke();
}

function drawCell(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, name: string, mass: number) {
  if (r < 0.5) return;

  // Outer border (darker, thick)
  const borderWidth = Math.max(3, r * 0.08);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = darkenColor(color, 0.3);
  ctx.fill();

  // Inner fill (slightly smaller to show border)
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1, r - borderWidth), 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  // Inner highlight (subtle shine at top)
  if (r > 10) {
    const grad = ctx.createRadialGradient(x - r * 0.25, y - r * 0.3, 0, x, y, r);
    grad.addColorStop(0, lightenColor(color, 0.35));
    grad.addColorStop(0.5, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, r - borderWidth), 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
  }

  // Name text
  if (r > 15) {
    const fontSize = Math.max(10, r * 0.4);
    ctx.font = `bold ${fontSize}px Arial`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = Math.max(2, fontSize * 0.14);
    ctx.lineJoin = 'round';
    ctx.strokeText(name, x, y);
    ctx.fillText(name, x, y);

    // Mass number
    if (r > 25) {
      const massFontSize = fontSize * 0.5;
      ctx.font = `bold ${massFontSize}px Arial`;
      ctx.strokeText(Math.floor(mass).toString(), x, y + fontSize * 0.7);
      ctx.fillText(Math.floor(mass).toString(), x, y + fontSize * 0.7);
    }
  }
}

function renderGame(ctx: CanvasRenderingContext2D, state: GameState, cam: { x: number; y: number; zoom: number }, w: number, h: number) {
  // Background
  ctx.fillStyle = '#f5f5f5';
  ctx.fillRect(0, 0, w, h);

  drawGrid(ctx, cam, w, h);
  drawBorder(ctx, cam, w, h);

  // Visible bounds with padding
  const pad = 400;
  const vLeft = cam.x - w / 2 / cam.zoom - pad;
  const vRight = cam.x + w / 2 / cam.zoom + pad;
  const vTop = cam.y - h / 2 / cam.zoom - pad;
  const vBottom = cam.y + h / 2 / cam.zoom + pad;

  const isVisible = (x: number, y: number) => x > vLeft && x < vRight && y > vTop && y < vBottom;

  // Food — batch draw for performance
  ctx.save();
  for (const f of state.food) {
    if (!isVisible(f.x, f.y)) continue;
    const s = worldToScreen(f, cam, w, h);
    const r = f.size * cam.zoom * 0.5;
    if (r < 0.8) continue; // skip sub-pixel food
    ctx.beginPath();
    ctx.arc(s.x, s.y, Math.max(1.5, r), 0, Math.PI * 2);
    ctx.fillStyle = f.color;
    ctx.fill();
  }
  ctx.restore();

  // Ejected mass with borders
  for (const e of state.ejected) {
    if (!isVisible(e.x, e.y)) continue;
    const s = worldToScreen(e, cam, w, h);
    const r = massToRadius(e.mass) * cam.zoom;
    // Border
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    ctx.fillStyle = darkenColor(e.color, 0.25);
    ctx.fill();
    // Inner
    ctx.beginPath();
    ctx.arc(s.x, s.y, Math.max(1, r - 2), 0, Math.PI * 2);
    ctx.fillStyle = e.color;
    ctx.fill();
  }

  // Viruses
  for (const v of state.viruses) {
    if (!isVisible(v.x, v.y)) continue;
    const s = worldToScreen(v, cam, w, h);
    const r = massToRadius(v.mass) * cam.zoom;
    drawVirus(ctx, s.x, s.y, r);
  }

  // Collect all cells for z-order (smaller drawn first)
  const allCells: { p: Player; ci: number }[] = [];
  for (const p of state.players) {
    if (!p.alive) continue;
    for (let ci = 0; ci < p.cells.length; ci++) {
      allCells.push({ p, ci });
    }
  }
  allCells.sort((a, b) => a.p.cells[a.ci].mass - b.p.cells[b.ci].mass);

  for (const { p, ci } of allCells) {
    const c = p.cells[ci];
    if (!isVisible(c.x, c.y)) continue;
    const s = worldToScreen(c, cam, w, h);
    const r = c.visualRadius * cam.zoom;
    drawCell(ctx, s.x, s.y, r, c.color, p.name, c.mass);
  }
}

function drawMinimap(ctx: CanvasRenderingContext2D, state: GameState, w: number, h: number) {
  const size = 160;
  const margin = 10;
  const mx = w - size - margin;
  const my = h - size - margin;

  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(mx, my, size, size);
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 1;
  ctx.strokeRect(mx, my, size, size);

  for (const p of state.players) {
    if (!p.alive) continue;
    const center = playerCenter(p);
    const px = mx + (center.x / MAP_W) * size;
    const py = my + (center.y / MAP_H) * size;
    const r = Math.max(2, Math.sqrt(playerTotalMass(p)) * 0.15);
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = p.id === state.me ? '#fff' : p.color;
    ctx.fill();
  }
}

function drawLeaderboard(ctx: CanvasRenderingContext2D, state: GameState, w: number) {
  const sorted = [...state.players]
    .filter(p => p.alive)
    .sort((a, b) => playerTotalMass(b) - playerTotalMass(a))
    .slice(0, 10);

  const x = w - 175;
  const y = 10;
  const lw = 165;
  const lh = 25 * sorted.length + 38;

  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(x, y, lw, lh);
  ctx.strokeStyle = 'rgba(255,255,255,0.15)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, lw, lh);

  ctx.fillStyle = '#fff';
  ctx.font = 'bold 14px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('Leaderboard', x + lw / 2, y + 22);

  ctx.font = '12px Arial';
  ctx.textAlign = 'left';
  sorted.forEach((p, i) => {
    const isMe = p.id === state.me;
    ctx.fillStyle = isMe ? '#ffeb3b' : '#ddd';
    ctx.fillText(`${i + 1}. ${p.name}`, x + 10, y + 44 + i * 25);
    ctx.fillStyle = isMe ? '#ffeb3b' : '#aaa';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.floor(playerTotalMass(p))}`, x + lw - 10, y + 44 + i * 25);
    ctx.textAlign = 'left';
  });
}

// ===================== APP =====================
export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [playerName, setPlayerName] = useState('');
  const [gamePhase, setGamePhase] = useState<'menu' | 'playing' | 'dead'>('menu');
  const [finalScore, setFinalScore] = useState(0);

  const stateRef = useRef<GameState | null>(null);
  const mouseRef = useRef<Vec2>({ x: 0, y: 0 });
  const camRef = useRef({ x: 3000, y: 3000, zoom: 1 });
  const camTargetRef = useRef({ x: 3000, y: 3000, zoom: 1 });

  const startGame = useCallback(() => {
    const name = playerName.trim() || 'Player';
    const gs = initGame(name);
    stateRef.current = gs;
    setGamePhase('playing');
  }, [playerName]);

  const restartGame = useCallback(() => {
    setGamePhase('menu');
    stateRef.current = null;
  }, []);

  // Game loop
  useEffect(() => {
    if (gamePhase !== 'playing') return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastTime = performance.now();
    let animId = 0;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const onMouseMove = (e: MouseEvent) => {
      mouseRef.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener('mousemove', onMouseMove);

    const onKeyDown = (e: KeyboardEvent) => {
      const st = stateRef.current;
      if (!st) return;
      if (e.code === 'Space') {
        e.preventDefault();
        splitPlayer(st, st.me);
      }
      if (e.code === 'KeyW') {
        ejectMass(st, st.me);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const loop = (now: number) => {
      const dt = now - lastTime;
      lastTime = now;

      // Skip large spikes (tab switch, etc.) — just skip the frame
      if (dt > 200) {
        animId = requestAnimationFrame(loop);
        return;
      }

      const dtS = dt / 1000;
      const st = stateRef.current;
      if (!st) { animId = requestAnimationFrame(loop); return; }

      const me = st.players[st.me];
      const w = canvas.width;
      const h = canvas.height;

      // Camera smoothing
      if (me && me.alive) {
        const center = playerCenter(me);
        const totalMass = playerTotalMass(me);
        const targetZoom = Math.max(0.1, Math.min(1.5, 60 / Math.sqrt(totalMass)));

        const trackSpeed = Math.min(dtS * 4.5, 1);
        camTargetRef.current.x += (center.x - camTargetRef.current.x) * trackSpeed;
        camTargetRef.current.y += (center.y - camTargetRef.current.y) * trackSpeed;
        camTargetRef.current.zoom += (targetZoom - camTargetRef.current.zoom) * Math.min(dtS * 2, 1);

        const camSmooth = Math.min(dtS * 7, 1);
        camRef.current.x += (camTargetRef.current.x - camRef.current.x) * camSmooth;
        camRef.current.y += (camTargetRef.current.y - camRef.current.y) * camSmooth;
        camRef.current.zoom += (camTargetRef.current.zoom - camRef.current.zoom) * camSmooth;
      }

      // Convert mouse to world coords
      const cam = camRef.current;
      const worldMouse: Vec2 = {
        x: (mouseRef.current.x - w / 2) / cam.zoom + cam.x,
        y: (mouseRef.current.y - h / 2) / cam.zoom + cam.y,
      };

      // Update game state
      updateGame(st, dt, worldMouse);

      // Check death
      if (me && !me.alive) {
        setFinalScore(me.score);
        setGamePhase('dead');
      }

      // Render
      renderGame(ctx, st, cam, w, h);

      // HUD score
      if (me && me.alive) {
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(8, 8, 155, 34);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 16px Arial';
        ctx.textAlign = 'left';
        ctx.fillText(`Score: ${Math.floor(playerTotalMass(me))}`, 18, 30);
      }

      drawLeaderboard(ctx, st, w);
      drawMinimap(ctx, st, w, h);

      // Controls hint
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '12px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('Space: Split  •  W: Eject Mass', w / 2, h - 14);

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [gamePhase]);

  return (
    <div className="w-screen h-screen overflow-hidden bg-black" style={{ cursor: gamePhase === 'playing' ? 'crosshair' : 'default' }}>
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* Menu */}
      {gamePhase === 'menu' && (
        <div className="fixed inset-0 flex items-center justify-center bg-gradient-to-br from-gray-900/90 via-gray-800/90 to-gray-900/90 z-10">
          <div className="text-center space-y-6">
            <h1 className="text-6xl font-black text-transparent bg-clip-text bg-gradient-to-r from-green-400 via-cyan-400 to-blue-500 drop-shadow-lg">
              Agar.io
            </h1>
            <p className="text-gray-400 text-sm">Eat cells, grow bigger, dominate!</p>
            <div className="space-y-4">
              <input
                type="text"
                value={playerName}
                onChange={e => setPlayerName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && startGame()}
                placeholder="Enter your name"
                maxLength={15}
                className="block mx-auto w-64 px-4 py-3 bg-gray-700/80 text-white text-center rounded-lg border border-gray-600 focus:outline-none focus:border-cyan-400 placeholder-gray-500"
                autoFocus
              />
              <button
                onClick={startGame}
                className="block mx-auto w-64 px-6 py-3 bg-gradient-to-r from-green-500 to-cyan-500 text-white font-bold rounded-lg hover:from-green-400 hover:to-cyan-400 transition-all shadow-lg shadow-green-500/25 active:scale-95"
              >
                Play
              </button>
            </div>
            <div className="text-gray-500 text-xs space-y-1">
              <p><span className="text-gray-400">Space</span> — Split</p>
              <p><span className="text-gray-400">W</span> — Eject Mass</p>
              <p><span className="text-gray-400">Mouse</span> — Move</p>
            </div>
          </div>
        </div>
      )}

      {/* Death Screen */}
      {gamePhase === 'dead' && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/70 z-10">
          <div className="text-center space-y-6 bg-gray-900/90 p-10 rounded-2xl border border-gray-700">
            <h2 className="text-4xl font-bold text-red-400">Game Over</h2>
            <p className="text-gray-300 text-lg">
              Your best score: <span className="text-yellow-400 font-bold">{Math.floor(finalScore)}</span>
            </p>
            <div className="space-y-3">
              <button
                onClick={() => {
                  const name = playerName.trim() || 'Player';
                  const gs = initGame(name);
                  stateRef.current = gs;
                  setGamePhase('playing');
                }}
                className="block mx-auto w-52 px-6 py-3 bg-gradient-to-r from-green-500 to-cyan-500 text-white font-bold rounded-lg hover:from-green-400 hover:to-cyan-400 transition-all active:scale-95"
              >
                Play Again
              </button>
              <button
                onClick={restartGame}
                className="block mx-auto w-52 px-6 py-2 bg-gray-700 text-gray-300 font-medium rounded-lg hover:bg-gray-600 transition-all active:scale-95"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
