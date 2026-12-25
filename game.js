
const WAREHOUSE_THEMES = Array(
  { id: 'classic',  name: 'Klasično skladišče', cost: 0,      floor: '#18202c', wall: Array(58, 71, 89),  hi: '#94a3b8', lo: '#0f172a' },
  { id: 'glacier',  name: 'Ledeni ledenik',     cost: 10000,  floor: '#0f2336', wall: Array(40, 88, 128), hi: '#7dd3fc', lo: '#082f49' },
  { id: 'volcanic', name: 'Vulkanska livarna',  cost: 25000,  floor: '#241515', wall: Array(115, 52, 46), hi: '#fca5a5', lo: '#1c0a0a' },
  { id: 'emerald',  name: 'Smaragdni tempelj',  cost: 45000,  floor: '#112620', wall: Array(44, 102, 82), hi: '#6ee7b7', lo: '#062019' },
  { id: 'obsidian', name: 'Kraljevi obsidian',  cost: 75000,  floor: '#1a1429', wall: Array(82, 58, 118), hi: '#d8b4fe', lo: '#0f0a1c' },
  { id: 'gold',     name: 'Zlata mojstrovina',  cost: 105000, floor: '#261f10', wall: Array(125, 98, 38), hi: '#fde047', lo: '#1c1505' }
);
let unlockedThemes = JSON.parse(localStorage.getItem('skl_themes') || '["classic"]');
let activeThemeId = localStorage.getItem('skl_active_theme') || 'classic';
let ngPlusActive = localStorage.getItem('skl_ngplus') === '1';
let ngStartTime = performance.now();

function getActiveTheme() {
  return WAREHOUSE_THEMES.find(t => t.id === activeThemeId) || WAREHOUSE_THEMES[0];
}

function renderThemeShop() {
  const list = document.getElementById('themeList');
  const ptsEl = document.getElementById('shopPoints');
  if (!list) return;
  if (ptsEl) ptsEl.textContent = state.points.toLocaleString('sl-SI');
  list.innerHTML = '';
  for (const th of WAREHOUSE_THEMES) {
    const owned = unlockedThemes.includes(th.id);
    const equipped = activeThemeId === th.id;
    const canBuy = state.points >= th.cost;
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:#1e293b;border:1px solid ' + (equipped ? '#38bdf8' : '#334155');
    row.innerHTML = `<div><div style="font-weight:700;font-size:0.95rem;">${th.name}</div><div style="font-size:0.8rem;color:#94a3b8;">${owned ? (equipped ? 'Aktivna tema' : 'Odklenjeno') : th.cost.toLocaleString('sl-SI') + ' točk'}</div></div>`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = equipped ? 'Izbrano ✓' : (owned ? 'Uporabi' : 'Odkleni');
    btn.disabled = equipped || (!owned && !canBuy);
    btn.style.cssText = 'padding:6px 12px;border-radius:8px;border:none;font-weight:700;cursor:pointer;background:' + (equipped ? '#0284c7' : (owned ? '#10b981' : (canBuy ? '#f59e0b' : '#334155'))) + ';color:#fff;opacity:' + (btn.disabled && !equipped ? '0.45' : '1');
    btn.onclick = () => {
      if (!owned && state.points >= th.cost) {
        state.points -= th.cost;
        localStorage.setItem('skl_points', state.points);
        document.getElementById('pointsCount').textContent = state.points;
        unlockedThemes.push(th.id);
        localStorage.setItem('skl_themes', JSON.stringify(unlockedThemes));
      }
      if (unlockedThemes.includes(th.id)) {
        activeThemeId = th.id;
        localStorage.setItem('skl_active_theme', activeThemeId);
        renderThemeShop();
        drawBoard();
      }
    };
    row.appendChild(btn);
    list.appendChild(row);
  }
}

const DIRS = {
  U: { dx: 0, dy: -1, arrow: '↑' },
  D: { dx: 0, dy: 1, arrow: '↓' },
  L: { dx: -1, dy: 0, arrow: '←' },
  R: { dx: 1, dy: 0, arrow: '→' }
};
const COLOR_HEX = { neutral: '#e2e8f0', c1: '#f43f5e', c2: '#38bdf8', c3: '#fbbf24', c4: '#a855f7', c5: '#fb923c', c6: '#2dd4bf', c7: '#f472b6' };

let state = {
  level: parseInt(localStorage.getItem('skl_level')) || 1,
  points: parseInt(localStorage.getItem('skl_points')) || 0,
  size: 8, baseGrid: [], targets: [], boxes: [],
  player: { x: 1, y: 1 }, initialSnapshot: null, undoStack: [],
  moves: 0, par: 0, solved: false
};

function getLevelConfig(lv) {
  if (lv <= 3) return { label: "Osnove potiskanja" };
  if (lv <= 7) return { label: "Oštevilčene barvne škatle" };
  if (lv <= 12) return { label: "Ledena tla (drsenje)" };
  if (lv <= 18) return { label: "Led + Kamnite luknje" };
  if (lv <= 24) return { label: "Led + Luknje + Tekoči trakovi" };
  return { label: "Vse mehanike (+ Krhka tla)" };
}

function cloneSim(sim) {
  return { grid: sim.grid.map(r => r.slice()), boxes: sim.boxes.map(b => ({ ...b })), player: { ...sim.player } };
}

const GATE_COLORS = { '0': '#38bdf8', '1': '#38bdf8', '2': '#f59e0b', '3': '#c084fc' };
function getOpenDoorIds(grid, boxes, player) {
  const ids = new Set();
  const pt = grid[player.y]?.[player.x] || '';
  if (pt === 'switch' || pt.startsWith('switch_')) ids.add(pt.includes('_') ? pt.split('_')[1] : '0');
  for (const b of boxes) {
    const bt = grid[b.y]?.[b.x] || '';
    if (bt === 'switch' || bt.startsWith('switch_')) ids.add(bt.includes('_') ? bt.split('_')[1] : '0');
  }
  return ids;
}
function isDoorTileOpen(t, openIds) {
  const id = t.includes('_') ? t.split('_')[1] : '0';
  return openIds.has(id);
}

function isBlocked(grid, boxes, x, y, openIds, ignoreIdx = -1) {
  const N = grid.length;
  if (x < 0 || y < 0 || x >= N || y >= N) return true;
  const t = grid[y][x];
  if (t === 'wall' || t === 'water' || t === 'pit') return true;
  if ((t === 'door' || t.startsWith('door_')) && !isDoorTileOpen(t, openIds)) return true;
  return boxes.some((b, i) => i !== ignoreIdx && b.x === x && b.y === y);
}

function stepForward(sim, dirKey) {
  const { dx, dy } = DIRS[dirKey], N = sim.grid.length;
  const nx = sim.player.x + dx, ny = sim.player.y + dy;
  if (nx < 0 || ny < 0 || nx >= N || ny >= N) return null;
  const dest = sim.grid[ny][nx];
  const doorOpen = getOpenDoorIds(sim.grid, sim.boxes, sim.player);
  if (dest === 'wall' || dest === 'water' || dest === 'pit' || ((dest === 'door' || dest.startsWith('door_')) && !isDoorTileOpen(dest, doorOpen))) return null;

  const next = cloneSim(sim);
  const boxIdx = next.boxes.findIndex(b => b.x === nx && b.y === ny);
  next.pushed = boxIdx !== -1;

  if (boxIdx !== -1) {
    let bx = nx + dx, by = ny + dy;
    if (bx < 0 || by < 0 || bx >= N || by >= N) return null;
    if (next.grid[by]?.[bx] !== 'water' && isBlocked(next.grid, next.boxes, bx, by, doorOpen, boxIdx)) return null;
    if (next.boxes.some(b => b.x === bx && b.y === by)) return null;
    if (next.grid[ny][nx] === 'fragile') next.grid[ny][nx] = 'water';

    let consumed = false, curDx = dx, curDy = dy;
    for (let guard = 0; guard < 16; guard++) {
      const t = next.grid[by][bx];
      if (t === 'water') { next.grid[by][bx] = 'floor'; next.boxes.splice(boxIdx, 1); consumed = true; break; }
      if (t === 'ice') {
        const tx = bx + curDx, ty = by + curDy;
        if (tx >= 0 && ty >= 0 && tx < N && ty < N && !isBlocked(next.grid, next.boxes, tx, ty, getOpenDoorIds(next.grid, next.boxes, { x: nx, y: ny }), boxIdx) && !next.boxes.some((b, i) => i !== boxIdx && b.x === tx && b.y === ty)) {
          bx = tx; by = ty; continue;
        }
        break;
      }
      if (t.startsWith('conv_')) {
        const cDir = DIRS[t.split('_')[1]];
        curDx = cDir.dx; curDy = cDir.dy;
        const tx = bx + curDx, ty = by + curDy;
        if (tx >= 0 && ty >= 0 && tx < N && ty < N && !isBlocked(next.grid, next.boxes, tx, ty, getOpenDoorIds(next.grid, next.boxes, { x: nx, y: ny }), boxIdx) && !next.boxes.some((b, i) => i !== boxIdx && b.x === tx && b.y === ty)) {
          bx = tx; by = ty; continue;
        }
        break;
      }
      break;
    }
    if (!consumed) { next.boxes[boxIdx].x = bx; next.boxes[boxIdx].y = by; }
  }

  let curPx = nx, curPy = ny, pDx = dx, pDy = dy;
  for (let guard = 0; guard < 16; guard++) {
    const pt = next.grid[curPy][curPx];
    if (pt === 'ice') {
      const tx = curPx + pDx, ty = curPy + pDy;
      const openNow = getOpenDoorIds(next.grid, next.boxes, { x: curPx, y: curPy });
      if (!isBlocked(next.grid, next.boxes, tx, ty, openNow)) { curPx = tx; curPy = ty; continue; }
    } else if (pt.startsWith('conv_')) {
      const cDir = DIRS[pt.split('_')[1]];
      pDx = cDir.dx; pDy = cDir.dy;
      const tx = curPx + pDx, ty = curPy + pDy;
      const openNow = getOpenDoorIds(next.grid, next.boxes, { x: curPx, y: curPy });
      if (!isBlocked(next.grid, next.boxes, tx, ty, openNow)) { curPx = tx; curPy = ty; continue; }
    }
    break;
  }

  next.player.x = curPx; next.player.y = curPy;
  return next;
}

function isWinState(sim, targets) {
  return targets.every(t => sim.boxes.some(b => b.x === t.x && b.y === t.y && (t.color === 'neutral' ? b.num === 0 : b.color === t.color)));
}

function tryMove(dirKey) {
  if (state.solved) return;
  const curSim = { grid: state.baseGrid, boxes: state.boxes, player: state.player };
  const nxt = stepForward(curSim, dirKey);
  if (!nxt) return;
  state.undoStack.push(cloneSim(curSim));
  state.baseGrid = nxt.grid; state.boxes = nxt.boxes; state.player = nxt.player;
  if (nxt.pushed) state.moves++;
  document.getElementById('movesCount').textContent = state.moves;
  drawBoard();
  if (isWinState(nxt, state.targets)) {
    state.solved = true;
    const earned = Math.max(50, Math.round(120 * (state.par / Math.max(1, state.moves))) + state.level * 5);
    state.points += earned; localStorage.setItem('skl_points', state.points);
    document.getElementById('pointsCount').textContent = state.points;
    const ws = document.getElementById('winStats') || document.getElementById('winDetails'); if (ws) ws.textContent = `Rešeno v ${state.moves} potiskih (najmanj možnih: ${state.par}) • +${earned} točk!`;
    if (state.level >= 200) {
        localStorage.setItem('skl_completed_200', '1');
        const ngB = document.getElementById('ngPlusBtn');
        if (ngB) ngB.hidden = false;
      }
      const wb = document.getElementById('winBanner');
      const bestMap = JSON.parse(localStorage.getItem('skl_best_moves') || '{}');
      const prevBest = bestMap[state.level];
      const newBest = prevBest === undefined ? state.moves : Math.min(prevBest, state.moves);
      bestMap[state.level] = newBest;
      localStorage.setItem('skl_best_moves', JSON.stringify(bestMap));

      let pbTxt = '';
      if (prevBest === undefined) {
        pbTxt = `Tvoj rekord: <strong>${newBest}</strong> <span style="color:#38bdf8;">(Nov rekord! ✨)</span>`;
      } else if (state.moves < prevBest) {
        pbTxt = `Tvoj rekord: <strong>${newBest}</strong> <span style="color:#10b981;">(Izboljšano za ${prevBest - state.moves}! 🔥)</span>`;
      } else if (state.moves === prevBest) {
        pbTxt = `Tvoj rekord: <strong>${newBest}</strong> <span style="color:#94a3b8;">(Izenačen rekord)</span>`;
      } else {
        pbTxt = `Tvoj rekord: <strong>${newBest}</strong> <span style="color:#f59e0b;">(+${state.moves - prevBest} od rekorda)</span>`;
      }

      const diff = state.moves - state.par;
      const bonus = Math.max(0, (state.par - state.moves) * 25);
      const earnedPts = Math.max(50, 150 + state.level * 12 + bonus);
      const paceTxt = diff <= 0 ? (diff === 0 ? 'Točno na Min! 🎯' : `${Math.abs(diff)} pod Min! 🔥`) : `+${diff} nad Min`;

      wb.innerHTML = `<div style="font-weight:800;font-size:1.25rem;color:#10b981;margin-bottom:6px;">Odlično! Stopnja ${state.level} rešena!</div>
        <div style="font-size:1.05rem;color:#38bdf8;font-weight:800;margin-bottom:6px;">+${earnedPts.toLocaleString('sl-SI')} točk</div>
        <div style="font-size:0.92rem;color:#e2e8f0;margin-bottom:4px;">Tvoje poteze: <strong>${state.moves}</strong> &nbsp;•&nbsp; Min možne: <strong>${state.par}</strong> <span style="color:#94a3b8;">(${paceTxt})</span></div>
        <div style="font-size:0.90rem;color:#e2e8f0;margin-bottom:14px;">${pbTxt}</div>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
          <button id="retryWinBtn" type="button" style="background:#334155;color:#f8fafc;border:1px solid #475569;">Resetiraj stopnjo ↺</button>
          <button id="nextLevelBtn" type="button">Naslednja stopnja ➔</button>
        </div>`;
      wb.hidden = false;
      document.getElementById('retryWinBtn').onclick = () => {
        generateSolvableLevel(state.level);
      };
      document.getElementById('nextLevelBtn').onclick = () => {
        const total = Math.max(1, CAMPAIGN_LEVELS.length);
        state.level = Math.min(total, state.level + 1);
        localStorage.setItem('skl_level', state.level);
        generateSolvableLevel(state.level);
      };
  }
}

function drawBoard() {
  const canvas = document.getElementById('gameCanvas'), ctx = canvas.getContext('2d');
  const N = state.size, tile = Math.floor(canvas.width / N);
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 240);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const t = state.baseGrid[y][x], px = x * tile, py = y * tile;
      if (t === 'wall') {
        const isW = (gx, gy) => state.baseGrid[gy]?.[gx] === 'wall';
        const wUp = isW(x, y - 1), wDn = isW(x, y + 1), wLt = isW(x - 1, y), wRt = isW(x + 1, y);
        const shade = ((x * 7 + y * 13) % 3) * 4;
        const th = getActiveTheme(); ctx.fillStyle = `rgb(${th.wall[0] + shade}, ${th.wall[1] + shade}, ${th.wall[2] + shade})`; ctx.fillRect(px, py, tile, tile);
        ctx.fillStyle = th.hi;
        if (!wUp) ctx.fillRect(px, py, tile, 3.5);
        if (!wLt) ctx.fillRect(px, py, 3.5, tile);
        ctx.fillStyle = th.lo;
        if (!wDn) ctx.fillRect(px, py + tile - 4, tile, 4);
        if (!wRt) ctx.fillRect(px + tile - 4, py, 4, tile);
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(px, py + tile * 0.5); ctx.lineTo(px + tile, py + tile * 0.5);
        const tj = ((x + y) % 2 === 0) ? 0.5 : 0.25, bj = ((x + y) % 2 === 0) ? 0.25 : 0.75;
        ctx.moveTo(px + tile * tj, py); ctx.lineTo(px + tile * tj, py + tile * 0.5);
        ctx.moveTo(px + tile * bj, py + tile * 0.5); ctx.lineTo(px + tile * bj, py + tile); ctx.stroke();
        continue;
      }

      const thF = getActiveTheme(); ctx.fillStyle = thF.floor; ctx.fillRect(px + 1, py + 1, tile - 2, tile - 2);
      if (state.baseGrid[y - 1]?.[x] === 'wall') {
        ctx.fillStyle = 'rgba(2, 6, 23, 0.45)'; ctx.fillRect(px + 1, py + 1, tile - 2, Math.max(4, tile * 0.16));
      }

      if (t === 'ice') {
        const isI = (gx, gy) => state.baseGrid[gy]?.[gx] === 'ice';
        const iUp = isI(x, y - 1), iDn = isI(x, y + 1), iLt = isI(x - 1, y), iRt = isI(x + 1, y);

        // 1. Zlij temno talno osnovo (#18202c) čez 2px mrežni rob samo tam, kjer se stika s sosednjim ledom
        ctx.fillStyle = '#18202c';
        if (iLt) ctx.fillRect(px - 1, py + 1, 3, tile - 2);
        if (iUp) ctx.fillRect(px + 1, py - 1, tile - 2, 3);

        // 2. Mehak radialen preliv ivja (brez ostrega pravokotnega roba!)
        const cx = px + tile * 0.5, cy = py + tile * 0.5;
        const drawFrostBlob = (bx, by, r) => {
          const rad = ctx.createRadialGradient(bx, by, r * 0.1, bx, by, r);
          rad.addColorStop(0, 'rgba(186, 230, 253, 0.36)');
          rad.addColorStop(0.6, 'rgba(56, 189, 248, 0.22)');
          rad.addColorStop(1, 'rgba(14, 165, 233, 0.0)');
          ctx.fillStyle = rad;
          ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill();
        };

        drawFrostBlob(cx, cy, tile * 0.55);
        // Dodatni mehki prelivi čez robove proti sosednjim ledenim poljem za gladko spajanje
        if (iLt) drawFrostBlob(px, cy, tile * 0.46);
        if (iUp) drawFrostBlob(cx, py, tile * 0.46);
        if (iUp && iLt) drawFrostBlob(px, py, tile * 0.44);

        // 3. Ivjaste iglice samo na prostih robovih (kjer ni sosednjega ledu)
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.52)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        if (!iUp) {
          ctx.moveTo(px + tile * 0.24, py + 3); ctx.lineTo(px + tile * 0.30, py + tile * 0.15);
          ctx.moveTo(px + tile * 0.68, py + 3); ctx.lineTo(px + tile * 0.62, py + tile * 0.14);
        }
        if (!iDn) {
          ctx.moveTo(px + tile * 0.30, py + tile - 3); ctx.lineTo(px + tile * 0.36, py + tile * 0.85);
          ctx.moveTo(px + tile * 0.66, py + tile - 3); ctx.lineTo(px + tile * 0.60, py + tile * 0.85);
        }
        if (!iLt) {
          ctx.moveTo(px + 3, py + tile * 0.32); ctx.lineTo(px + tile * 0.15, py + tile * 0.38);
          ctx.moveTo(px + 3, py + tile * 0.68); ctx.lineTo(px + tile * 0.15, py + tile * 0.62);
        }
        if (!iRt) {
          ctx.moveTo(px + tile - 3, py + tile * 0.28); ctx.lineTo(px + tile * 0.85, py + tile * 0.34);
          ctx.moveTo(px + tile - 3, py + tile * 0.68); ctx.lineTo(px + tile * 0.85, py + tile * 0.62);
        }
        ctx.stroke();

        // 4. Stekleni diagonalni odsevi + lesket
        ctx.strokeStyle = 'rgba(240, 249, 255, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(px + tile * 0.24, py + tile * 0.68); ctx.lineTo(px + tile * 0.56, py + tile * 0.32);
        ctx.moveTo(px + tile * 0.44, py + tile * 0.74); ctx.lineTo(px + tile * 0.74, py + tile * 0.40);
        ctx.stroke();

        const glint = 0.5 + 0.5 * Math.sin(performance.now() / 450 + x * 1.5 + y);
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.35 + glint * 0.55})`;
        ctx.lineWidth = 1.2;
        const sx = px + tile * 0.68, sy = py + tile * 0.28, sr = 3.0;
        ctx.beginPath();
        ctx.moveTo(sx - sr, sy); ctx.lineTo(sx + sr, sy);
        ctx.moveTo(sx, sy - sr); ctx.lineTo(sx, sy + sr);
        ctx.stroke();
      } else if (t === 'water') {
        const cx = px + tile * 0.5, cy = py + tile * 0.5, r = tile * 0.39;
        ctx.fillStyle = '#334155'; ctx.beginPath(); ctx.arc(cx, cy, r + 2, 0, Math.PI * 2); ctx.fill();
        const grad = ctx.createRadialGradient(cx, cy + tile * 0.06, r * 0.15, cx, cy, r);
        grad.addColorStop(0, '#02040a'); grad.addColorStop(0.75, '#090d16'); grad.addColorStop(1, '#1e293b');
        ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      } else if (t === 'fragile') {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
        ctx.beginPath(); ctx.moveTo(px + 2, py + 2); ctx.lineTo(px + tile * 0.62, py + 2); ctx.lineTo(px + tile * 0.44, py + tile * 0.42); ctx.lineTo(px + 2, py + tile * 0.56); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.beginPath(); ctx.moveTo(px + tile * 0.44, py + tile * 0.42); ctx.lineTo(px + tile * 0.88, py + tile * 0.34); ctx.lineTo(px + tile - 2, py + tile - 2); ctx.lineTo(px + tile * 0.52, py + tile - 2); ctx.closePath(); ctx.fill();
        const cracks = [[[0.44,0.42],[0.28,0.26],[0.12,0.18]],[[0.44,0.42],[0.62,0.24],[0.76,0.08]],[[0.44,0.42],[0.68,0.38],[0.88,0.34]],[[0.44,0.42],[0.48,0.68],[0.54,0.90]],[[0.44,0.42],[0.24,0.52],[0.08,0.58]]];
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)'; ctx.lineWidth = 1.2;
        for (const path of cracks) { ctx.beginPath(); path.forEach(([ox, oy], i) => { i === 0 ? ctx.moveTo(px + tile * ox + 1.1, py + tile * oy + 1.1) : ctx.lineTo(px + tile * ox + 1.1, py + tile * oy + 1.1); }); ctx.stroke(); }
        for (const path of cracks) { for (let i = 0; i < path.length - 1; i++) { ctx.strokeStyle = '#02040a'; ctx.lineWidth = i === 0 ? 2.2 : 1.3; ctx.beginPath(); ctx.moveTo(px + tile * path[i][0], py + tile * path[i][1]); ctx.lineTo(px + tile * path[i + 1][0], py + tile * path[i + 1][1]); ctx.stroke(); } }
      } else if (t === 'switch' || t.startsWith('switch_')) {
        const pairId = t.includes('_') ? t.split('_')[1] : '0';
        const accent = GATE_COLORS[pairId] || '#38bdf8';
        const openIds = getOpenDoorIds(state.baseGrid, state.boxes, state.player);
        const pressed = openIds.has(pairId);
        const pad = Math.max(5, Math.floor(tile * 0.16));
        const depth = pressed ? 1 : 4;
        ctx.fillStyle = '#090d16';
        ctx.fillRect(px + pad - 2, py + pad - 2, tile - pad * 2 + 4, tile - pad * 2 + 4);
        ctx.fillStyle = pressed ? '#334155' : '#64748b';
        ctx.fillRect(px + pad, py + pad + (4 - depth), tile - pad * 2, tile - pad * 2 - (4 - depth));
        ctx.fillStyle = pressed ? '#475569' : '#94a3b8';
        ctx.fillRect(px + pad + 1, py + pad + (4 - depth) + 1, tile - pad * 2 - 2, 3);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px + pad, py + pad + (4 - depth), tile - pad * 2, tile - pad * 2 - (4 - depth));
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.8;
        ctx.strokeRect(px + tile * 0.36, py + tile * 0.36 + (4 - depth) * 0.5, tile * 0.28, tile * 0.28);
      } else if (t === 'door' || t.startsWith('door_')) {
        const pairId = t.includes('_') ? t.split('_')[1] : '0';
        const accent = GATE_COLORS[pairId] || '#38bdf8';
        const openIds = getOpenDoorIds(state.baseGrid, state.boxes, state.player);
        const open = openIds.has(pairId);
        const beam = Math.max(6, Math.floor(tile * 0.22));
        if (!open) {
          ctx.fillStyle = '#334155';
          ctx.fillRect(px + 3, py + 3, tile - 6, tile - 6);
          ctx.fillStyle = '#475569';
          ctx.fillRect(px + 5, py + 5, tile - 10, tile - 10);
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 4, py + 4, tile - 8, tile - 8);
          ctx.beginPath();
          ctx.moveTo(px + 6, py + tile * 0.5);
          ctx.lineTo(px + tile - 6, py + tile * 0.5);
          ctx.moveTo(px + tile * 0.5, py + 6);
          ctx.lineTo(px + tile * 0.5, py + tile - 6);
          ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(px + beam - 1, py + beam - 1, tile - beam * 2 + 2, tile - beam * 2 + 2);
        }
        const corners = [
          [px + 1, py + 1],
          [px + tile - beam - 1, py + 1],
          [px + 1, py + tile - beam - 1],
          [px + tile - beam - 1, py + tile - beam - 1],
        ];
        for (const [cx, cy] of corners) {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(cx - 1, cy - 1, beam + 2, beam + 2);
          ctx.fillStyle = '#64748b';
          ctx.fillRect(cx, cy, beam, beam);
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(cx + 1, cy + 1, beam - 2, 2);
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(cx, cy, beam, beam);
        }
      } else if (t.startsWith('conv_')) {
        const dir = DIRS[t.split('_')[1]];
        ctx.fillStyle = `rgba(255, 255, 255, ${0.42 + pulse * 0.55})`; ctx.font = `bold ${Math.floor(tile * 0.54)}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(dir.arrow, px + tile / 2 + dir.dx * (pulse - 0.5) * 4, py + tile / 2 + dir.dy * (pulse - 0.5) * 4);
      }
    }
  }

  for (const tgt of state.targets) {
    const cx = tgt.x * tile + tile / 2, cy = tgt.y * tile + tile / 2, col = COLOR_HEX[tgt.color] || '#00e676';
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.beginPath(); ctx.arc(cx, cy, tile * 0.31, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, tile * 0.31, 0, Math.PI * 2); ctx.stroke();
    if (tgt.num) { ctx.fillStyle = col; ctx.font = `bold ${Math.floor(tile * 0.34)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(tgt.num), cx, cy + 1); }
  }

  for (const box of state.boxes) {
    const cx = box.x * tile + tile / 2, cy = box.y * tile + tile / 2;
    if (box.color === 'neutral' && !box.num && state.targets.some(t => t.color !== 'neutral')) {
      const r = tile * 0.35, g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.15, cx, cy, r);
      g.addColorStop(0, '#cbd5e1'); g.addColorStop(0.65, '#64748b'); g.addColorStop(1, '#334155');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.8; ctx.stroke(); continue;
    }
    const pad = Math.max(4, Math.floor(tile * 0.11)), px = box.x * tile + pad, py = box.y * tile + pad, sz = tile - pad * 2;
    const onGoal = state.targets.some(t => t.x === box.x && t.y === box.y && (t.color === 'neutral' || t.color === box.color));
    ctx.fillStyle = onGoal ? '#00b853' : (box.color === 'neutral' ? '#d97706' : COLOR_HEX[box.color]);
    ctx.fillRect(px, py, sz, sz);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2; ctx.strokeRect(px + 3, py + 3, sz - 6, sz - 6);
    ctx.beginPath(); ctx.moveTo(px + 3, py + 3); ctx.lineTo(px + sz - 3, py + sz - 3); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.strokeRect(px, py, sz, sz);
    if (box.num) {
      ctx.fillStyle = 'rgba(13, 15, 20, 0.78)'; ctx.beginPath(); ctx.arc(cx, cy, tile * 0.21, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = `bold ${Math.floor(tile * 0.32)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(box.num), cx, cy + 1);
    }
  }

  // Vidni indikatorji za cilje in stikala, kadar čez njih stoji škatla ali krogla!
  for (const tgt of state.targets) {
    const cov = state.boxes.find(b => b.x === tgt.x && b.y === tgt.y);
    if (!cov) continue;
    const matched = (tgt.color === 'neutral' ? cov.num === 0 : cov.color === tgt.color);
    if (matched) continue;
    const cx = tgt.x * tile + tile / 2, cy = tgt.y * tile + tile / 2;
    const col = COLOR_HEX[tgt.color] || '#00e676';
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.arc(cx, cy, tile * 0.44, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    if (tgt.num) {
      const bx = tgt.x * tile + 9, by = tgt.y * tile + 9;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.arc(bx, by, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = col; ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(tgt.num), bx, by + 0.5);
    }
    ctx.restore();
  }

  for (const box of state.boxes) {
    const st = state.baseGrid[box.y]?.[box.x] || '';
    if (st === 'switch' || st.startsWith('switch_')) {
      const pid = st.includes('_') ? st.split('_')[1] : '0';
      const acc = GATE_COLORS[pid] || '#38bdf8';
      ctx.fillStyle = acc;
      ctx.fillRect(box.x * tile + tile - 10, box.y * tile + 4, 6, 6);
    }
  }

  // Vidni indikator, kadar igralec stoji na ciljnem polju (tudi na začetku stopnje!)
  for (const tgt of state.targets) {
    if (state.player.x !== tgt.x || state.player.y !== tgt.y) continue;
    const cx = tgt.x * tile + tile / 2, cy = tgt.y * tile + tile / 2;
    const col = COLOR_HEX[tgt.color] || '#00e676';
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.arc(cx, cy, tile * 0.44, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    if (tgt.num) {
      const bx = tgt.x * tile + 9, by = tgt.y * tile + 9;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.arc(bx, by, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = col; ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(tgt.num), bx, by + 0.5);
    }
    ctx.restore();
  }

  const pcx = state.player.x * tile + tile / 2, pcy = state.player.y * tile + tile / 2 - pulse * 2.2;
  ctx.strokeStyle = `rgba(56, 189, 248, ${0.38 + pulse * 0.55})`; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(pcx, state.player.y * tile + tile / 2, tile * (0.36 + pulse * 0.09), 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#2563eb'; ctx.beginPath(); ctx.arc(pcx, pcy, tile * (0.31 + pulse * 0.03), 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(pcx, pcy - tile * 0.04, tile * 0.19, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#05140c'; ctx.beginPath(); ctx.arc(pcx - tile * 0.07, pcy + tile * 0.05, 2, 0, Math.PI * 2); ctx.arc(pcx + tile * 0.07, pcy + tile * 0.05, 2, 0, Math.PI * 2); ctx.fill();
}

let CAMPAIGN_LEVELS = null;
      generateSolvableLevel(state.level);
const ROT_C = { conv_U: 'conv_R', conv_R: 'conv_D', conv_D: 'conv_L', conv_L: 'conv_U' };
const MIR_C = { conv_L: 'conv_R', conv_R: 'conv_L', conv_U: 'conv_U', conv_D: 'conv_D' };

function transformPrebuilt(lvl, rot, mirror) {
  const N = lvl.size;
  const mapPt = (x, y) => { let nx = x, ny = y; for (let r = 0; r < rot; r++) { const tx = N - 1 - ny; ny = nx; nx = tx; } if (mirror) nx = N - 1 - nx; return { x: nx, y: ny }; };
  const mapTile = (t) => { let nt = t; for (let r = 0; r < rot; r++) if (ROT_C[nt]) nt = ROT_C[nt]; if (mirror && MIR_C[nt]) nt = MIR_C[nt]; return nt; };
  const grid = Array.from({ length: N }, () => Array(N).fill('wall'));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const p = mapPt(x, y); grid[p.y][p.x] = mapTile(lvl.grid[y][x]); }
  return { size: N, par: lvl.par, grid, targets: lvl.targets.map(t => ({ ...t, ...mapPt(t.x, t.y) })), boxes: lvl.boxes.map(b => ({ ...b, ...mapPt(b.x, b.y) })), player: mapPt(lvl.player.x, lvl.player.y) };
}

function updateLevelUI(cfg) {
  document.getElementById('levelSelect').value = String(state.level);
  document.getElementById('movesCount').textContent = state.moves;
  document.getElementById('parCount').textContent = state.par;
  document.getElementById('pointsCount').textContent = state.points;
  document.getElementById('mechanicBadge').textContent = `Stopnja ${state.level} (${state.size}×${state.size}): ${cfg.label}`;
  document.getElementById('winBanner').hidden = true;
}

async function generateSolvableLevel(level, randomizeOrient = false) {
  const cfg = getLevelConfig(level);
  if (!CAMPAIGN_LEVELS) {
    try { const r = await fetch('./levels.json?v=20'); CAMPAIGN_LEVELS = await r.json(); } catch (e) { CAMPAIGN_LEVELS = []; }
  }
  const raw = CAMPAIGN_LEVELS[(level - 1) % Math.max(1, CAMPAIGN_LEVELS.length)];
  if (!raw) return;
  const lv = transformPrebuilt(raw, randomizeOrient ? Math.floor(Math.random() * 4) : 0, randomizeOrient ? Math.random() < 0.5 : false);
  const sim = { grid: lv.grid, boxes: lv.boxes, player: lv.player };
  Object.assign(state, { size: lv.size, baseGrid: lv.grid, targets: lv.targets, boxes: lv.boxes, player: lv.player, moves: 0, par: lv.par, solved: false, undoStack: [], initialSnapshot: cloneSim(sim) });
  if (raw.milestone) cfg.label = raw.milestone; updateLevelUI(cfg); drawBoard();
}

document.addEventListener('DOMContentLoaded', async () => {
  try { const r = await fetch('./levels.json?v=20'); CAMPAIGN_LEVELS = await r.json(); } catch (e) { CAMPAIGN_LEVELS = []; }
  const total = Math.max(1, CAMPAIGN_LEVELS.length);
  const sel = document.getElementById('levelSelect');
  for (let i = 1; i <= total; i++) { const opt = document.createElement('option'); opt.value = i; opt.textContent = String(i); sel.appendChild(opt); }
  sel.onchange = () => { state.level = parseInt(sel.value) || 1; localStorage.setItem('skl_level', state.level); generateSolvableLevel(state.level); };
  document.getElementById('btnUp').onclick = () => tryMove('U');
  document.getElementById('btnDown').onclick = () => tryMove('D');
  document.getElementById('btnLeft').onclick = () => tryMove('L');
  document.getElementById('btnRight').onclick = () => tryMove('R');
  document.getElementById('undoBtn').onclick = () => {
    if (state.undoStack.length === 0 || state.solved) return;
    const prev = state.undoStack.pop();
    Object.assign(state, { baseGrid: prev.grid, boxes: prev.boxes, player: prev.player, moves: Math.max(0, state.moves - 1) });
    document.getElementById('movesCount').textContent = state.moves; drawBoard();
  };
  document.getElementById('restartBtn').onclick = () => {
    if (!state.initialSnapshot) return;
    const snap = cloneSim(state.initialSnapshot);
    Object.assign(state, { baseGrid: snap.grid, boxes: snap.boxes, player: snap.player, moves: 0, undoStack: [], solved: false });
    document.getElementById('movesCount').textContent = '0'; document.getElementById('winBanner').hidden = true; drawBoard();
  };
  document.getElementById('newBtn').onclick = () => generateSolvableLevel(state.level, true);
  document.getElementById('nextLevelBtn').onclick = () => { state.level = Math.min(total, state.level + 1); localStorage.setItem('skl_level', state.level); generateSolvableLevel(state.level); };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'w') tryMove('U');
    else if (e.key === 'ArrowDown' || e.key === 's') tryMove('D');
    else if (e.key === 'ArrowLeft' || e.key === 'a') tryMove('L');
    else if (e.key === 'ArrowRight' || e.key === 'd') tryMove('R');
    else if (e.key === 'z') document.getElementById('undoBtn').click();
  });
  const canvas = document.getElementById('gameCanvas');
  let sx = 0, sy = 0;
  canvas.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  canvas.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
    if (Math.abs(dx) > Math.abs(dy)) tryMove(dx > 0 ? 'R' : 'L'); else tryMove(dy > 0 ? 'D' : 'U');
  }, { passive: true });
    const shopBtn = document.getElementById('shopBtn');
  const shopModal = document.getElementById('shopModal');
  const closeShopBtn = document.getElementById('closeShopBtn');
  if (shopBtn && shopModal) {
    shopBtn.onclick = () => { renderThemeShop(); shopModal.hidden = false; };
    if (closeShopBtn) closeShopBtn.onclick = () => { shopModal.hidden = true; };
    shopModal.onclick = (e) => { if (e.target === shopModal) shopModal.hidden = true; };
  }
  const ngBtn = document.getElementById('ngPlusBtn');
  const timerHud = document.getElementById('timerHud');
  const timerCnt = document.getElementById('timerCount');
  const beat200 = localStorage.getItem('skl_completed_200') === '1';
  if (ngBtn && timerHud) {
    ngBtn.hidden = !beat200;
    timerHud.hidden = !ngPlusActive;
    ngBtn.onclick = () => {
      ngPlusActive = true;
      localStorage.setItem('skl_ngplus', '1');
      timerHud.hidden = false;
      ngStartTime = performance.now();
      state.level = 1;
      localStorage.setItem('skl_level', 1);
      generateSolvableLevel(1);
    };
  }
  document.querySelectorAll('#mobileDpad button[data-dir]').forEach((btn) => {
    const dir = btn.getAttribute('data-dir');
    const fire = (e) => {
      e.preventDefault();
      if (typeof tryMove === 'function') tryMove(dir);
    };
    btn.addEventListener('pointerdown', fire);
  });
  setInterval(() => {
    if (ngPlusActive && timerCnt && !state.solved) {
      const sec = (performance.now() - ngStartTime) / 1000;
      const m = Math.floor(sec / 60);
      const s = (sec % 60).toFixed(1).padStart(4, '0');
      timerCnt.textContent = `${String(m).padStart(2, '0')}:${s}`;
    }
  }, 100);

  await generateSolvableLevel(state.level);
  (function animLoop() { if (state.baseGrid && state.baseGrid.length) drawBoard(); requestAnimationFrame(animLoop); })();
});
