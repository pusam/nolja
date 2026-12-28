/* ============================================================
 * 네온 드리프트 — 계기판 (등수 · 바퀴 · 시간 · 속도계 · 니트로 · 핸들 · 작은 지도 · 글씨)
 *
 *  3D 그림 위에 얹는 화면 글자. 바뀐 칸만 고쳐 그림 (느린 TV에서도 가볍게). 모양은 neon.css
 *  크기는 모두 --u (1920×1080 화면에서 1px)로 적어서 어떤 화면이든 같은 그림
 *
 *  start({ two, tr, cars, laps, ghost })   경기마다 새로. ghost: 유령 차 위에 띄울 이름 ('' 없음) → 등수 칸이 '0.4초 앞 · 뒤'로 바뀜
 *  update(초, 정보)     정보: { time 경기 시간, wheel [핸들 각도(도), …], gap 차 → 유령보다 몇 초 늦나 (없으면 null) }
 *  msg(사람, 글, 색, 작은 글, 초, 지금, 작은 일)   그 사람 화면에 잠깐. '작은 일'은 바퀴·로켓 스타트 글씨를 덮지 않음 · big(글, 모양, 작은 글) 화면 한가운데 (출발 신호 · 'where' 코스 이름)
 *  place(사람, 등수, 시간, 새 기록, 유령과 견준 말)  결승선을 지남 · ghostTag(사람, [가로 0~1, 세로 0~1] | null)  그 화면에서 유령 위의 이름 · toast(글) · resize() · show(보일까)
 *  keys(사람, [[버튼, 하는 일], …] | null, 달리는 중)  출발 전에 버튼 알려 주기, 달리는 중엔 한마디 · nitroKey(사람, 버튼 | '')  니트로 칸 옆의 버튼 이름
 * ============================================================ */
(() => {
  'use strict';
  const ND = window.ND = window.ND || {}, COLORS = ['#3688ff', '#fb729b'];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const fmt = t => { const c = Math.floor(t * 10 + 1e-6), m = Math.floor(c / 600), s = (c - m * 600) / 10; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`; }, fmt2 = t => { const c = Math.round(t * 100), m = Math.floor(c / 6000), s = (c - m * 6000) / 100; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; };
  let root = null, size = [1920, 1080], box = [], centre = null, mapBox = null, dots = [], G = null, last = 0, slow = 0, toastEl = null;
  const text = (el, v) => { if (el && el._v !== v) { el._v = v; el.textContent = v; } };
  const wheelArt = '<svg viewBox="-50 -50 100 100"><circle r="41" fill="none" stroke="#0c0a1c" stroke-width="15"/><circle r="41" fill="none" stroke="#e9ecff" stroke-width="10"/><path d="M-37 -4 H-13 M13 -4 H37 M0 13 V38" stroke="#0c0a1c" stroke-width="15" stroke-linecap="round"/><path d="M-37 -4 H-13 M13 -4 H37 M0 13 V38" stroke="#c9cfee" stroke-width="9" stroke-linecap="round"/><circle r="14" fill="#1b1836" stroke="#e9ecff" stroke-width="3"/><path class="top" d="M-8 -41 A42 42 0 0 1 8 -41" fill="none" stroke-width="10"/></svg>';
  const gauge = '<svg class="arc" viewBox="-100 -100 200 200"><path class="bg" d="M-69.3 40 A80 80 0 1 1 69.3 40" pathLength="100"/><path class="fg" d="M-69.3 40 A80 80 0 1 1 69.3 40" pathLength="100"/></svg>';

  function panel(p) {
    return `<section class="nh p${p + 1}"><div class="nh-place"><b>1</b><span>등</span></div><div class="nh-lap"><em>바퀴</em> <b>1</b><i>/3</i></div><div class="nh-time"><b>0:00.0</b><i></i></div>
      <div class="nh-speed">${gauge}<b>0</b><i>km/h</i></div><div class="nh-nitro"><kbd></kbd><em>니트로</em><span><u></u></span><span><u></u></span><span><u></u></span></div><div class="nh-wheel">${wheelArt}</div>
      <div class="nh-keys"></div><div class="nh-msg"><b></b><i></i></div><div class="nh-end"><b></b><i></i></div><div class="nh-tag">${window.Nolja.who(p)}</div>${G.ghost ? `<div class="nh-ghost"><b>${G.ghost}</b></div>` : ''}</section>`;
  }
  function start(o) {
    root = document.getElementById('neonHud'); if (!root) return; G = o; last = slow = 0;
    const hum = o.cars.filter(c => c.human >= 0).sort((a, b) => a.human - b.human);
    root.className = 'neon-hud' + (o.two ? ' two' : '') + (o.two && window.Nolja.who(1).length > 2 ? ' long' : '') + (o.ghost ? ' haunted' : ''); root.innerHTML = hum.map(c => panel(c.human)).join('') + '<div class="nh-map"></div><div class="nh-big"><b></b><i></i></div><div class="nh-toast"></div>' + (o.two ? '<div class="nh-split"></div>' : '');
    const q = (e, s) => (e.querySelector ? e.querySelector(s) : null), all = (e, s) => (e.querySelectorAll ? Array.from(e.querySelectorAll(s)) : []), list = all(root, '.nh');
    box = hum.map((c, k) => { const e = list[k]; if (!e) return null; return { c, e, place: q(e, '.nh-place'), placeN: q(e, '.nh-place b'), placeS: q(e, '.nh-place span'), name: q(e, '.nh-ghost'), lap: q(e, '.nh-lap b'), lapN: q(e, '.nh-lap i'), time: q(e, '.nh-time b'), best: q(e, '.nh-time i'), fg: q(e, '.arc .fg'), speed: q(e, '.nh-speed b'), nitro: q(e, '.nh-nitro'), tanks: all(e, '.nh-nitro u'), nk: q(e, '.nh-nitro kbd'), keys: q(e, '.nh-keys'), wheel: q(e, '.nh-wheel svg'), msg: q(e, '.nh-msg'), msgB: q(e, '.nh-msg b'), msgI: q(e, '.nh-msg i'), end: q(e, '.nh-end'), endB: q(e, '.nh-end b'), endI: q(e, '.nh-end i'), until: 0, was: 0, full: -1, flip: 0, kmh: -1, arc: -1, turn: 999 }; }).filter(Boolean);
    centre = q(root, '.nh-big'); toastEl = q(root, '.nh-toast'); mapBox = q(root, '.nh-map'); if (mapBox) drawMap(o); resize();
  }
  // 작은 지도: 길 모양은 한 번만 그리고 차 점만 옮김
  let M = null;
  function drawMap({ tr, cars }) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const P = tr.P; for (let i = 0; i < tr.n; i++) { x0 = Math.min(x0, P[i * 3]); x1 = Math.max(x1, P[i * 3]); z0 = Math.min(z0, P[i * 3 + 2]); z1 = Math.max(z1, P[i * 3 + 2]); }
    const W = 260, H = 200, k = Math.min((W - 40) / (x1 - x0), (H - 40) / (z1 - z0)), ox = (W - (x1 - x0) * k) / 2, oz = (H - (z1 - z0) * k) / 2; M = { x: i => ox + (P[i * 3] - x0) * k, y: i => oz + (P[i * 3 + 2] - z0) * k }; let d = '';
    for (let i = 0; i < tr.n; i += 3) d += `${i ? 'L' : 'M'}${M.x(i).toFixed(1)} ${M.y(i).toFixed(1)}`; const a = M.x(0), b = M.y(0), tx = P[3] - P[0], tz = P[5] - P[2], l = Math.hypot(tx, tz) || 1;
    mapBox.innerHTML = `<svg viewBox="0 0 ${W} ${H}"><path class="edge" d="${d}Z"/><path class="way" d="${d}Z"/><path class="line" d="M${(a - tz / l * 9).toFixed(1)} ${(b + tx / l * 9).toFixed(1)}L${(a + tz / l * 9).toFixed(1)} ${(b - tx / l * 9).toFixed(1)}"/></svg>` + cars.map(c => `<s class="${c.human >= 0 ? 'me' : c.ghost ? 'spirit' : ''}" style="background:${c.human >= 0 ? COLORS[c.human] : c.color || '#b9bfe0'}">${c.human >= 0 && G.two ? c.human + 1 : ''}</s>`).join('');
    dots = mapBox.querySelectorAll ? Array.from(mapBox.querySelectorAll('s')) : [];
  }
  function resize() { if (!root || !root.style || !root.style.setProperty) return; const w = root.clientWidth || window.innerWidth || 1920, h = root.clientHeight || window.innerHeight || 1080; size = [w, h]; root.style.setProperty('--u', Math.max(0.2, Math.min(w / 1920, h / 1080)).toFixed(4) + 'px'); }

  function update(t, info) {
    if (!G || !box.length) return; const tick = t - last >= 0.05 || t < last, lazy = tick && (t - slow >= 0.1 || t < slow); if (tick) last = t; if (lazy) slow = t;
    for (const b of box) {
      const c = b.c, p = c.human, deg = Math.round((info.wheel[p] || 0) * 2) / 2; if (b.wheel && b.turn !== deg) { b.turn = deg; b.wheel.style.transform = `rotate(${deg}deg)`; }
      if (b.until && t > b.until) { b.until = 0; if (b.msg) b.msg.classList.remove('on'); }
      if (!tick) continue;
      const kmh = Math.round(c.v * 3.6); if (Math.abs(kmh - b.kmh) >= 1) { b.kmh = kmh; text(b.speed, String(kmh)); const a = Math.round(clamp(kmh / 330, 0, 1) * 100); if (a !== b.arc && b.fg) { b.arc = a; b.fg.style.strokeDasharray = `${a} 200`; } }
      const hot = c.boost > 0.2; if (b.hot !== hot) { b.hot = hot; b.e.classList.toggle('hot', hot); } if (b.e.classList && b.dr !== !!c.drift) { b.dr = !!c.drift; b.e.classList.toggle('drifting', b.dr); }
      b.tanks.forEach((el, i) => { const f = Math.round(clamp(c.nitro - i, 0, 1) * 40) / 40; if (el._f !== f) { el._f = f; el.style.transform = `scaleX(${f})`; el.parentNode && el.parentNode.classList.toggle('full', f >= 1); } }); const full = Math.floor(c.nitro + 1e-6); if (full !== b.full) { if (full > b.full && b.full >= 0 && b.nitro) again(b.nitro, 'pop'); b.full = full; }
      if (G.ghost) { if (lazy) versus(b, info.gap ? info.gap(c) : null); } else if (c.place !== b.was) { text(b.placeN, String(c.place)); if (b.was && b.place) again(b.place, c.place < b.was ? 'up' : 'down'); b.e.classList.toggle('first', c.place === 1); b.was = c.place; }
      const lap = clamp(Math.floor(c.s / G.tr.len) + 1, 1, G.laps); text(b.lap, String(lap)); text(b.lapN, '/' + G.laps); if (b.e.classList && b.fin !== (lap === G.laps)) { b.fin = lap === G.laps; b.e.classList.toggle('final', b.fin); }
      if (lazy) { text(b.time, c.done ? fmt2(c.finishT) : fmt(Math.max(0, info.time))); const best = c.laps.length ? Math.min(...c.laps) : 0; text(b.best, best ? '최고 바퀴 ' + fmt2(best) : ''); }
    }
    if (lazy && M) { const n = G.tr.n, L = G.tr.len; G.cars.forEach((c, k) => { const e = dots[k]; if (!e) return; const i = Math.floor((((c.s % L) + L) % L) / L * n) % n, x = M.x(i), y = M.y(i); e.style.transform = `translate(calc(var(--u) * ${x.toFixed(1)}), calc(var(--u) * ${y.toFixed(1)}))`; }); }
  }
  function versus(b, gap) {   // 등수 대신: 유령보다 몇 초 앞인가 · 뒤인가
    const side = gap === null ? 0 : gap <= 0 ? 1 : -1; text(b.placeN, gap === null ? '0.0' : Math.min(99.9, Math.abs(gap)).toFixed(1)); text(b.placeS, side < 0 ? '초 뒤' : side ? '초 앞' : '초'); if (side === b.was) return;
    if (b.was && side && b.place) again(b.place, side > 0 ? 'up' : 'down'); b.e.classList.toggle('ahead', side > 0); b.e.classList.toggle('behind', side < 0); b.was = side;
  }
  function ghostTag(p, at) {
    const b = boxOf(p); if (!b || !b.name) return; const on = !!at && !b.over; if (b.named !== on) { b.named = on; b.name.classList.toggle('on', on); } if (!on) return;
    const x = Math.round(at[0] * size[0]), y = Math.round(at[1] * size[1] * (G.two ? 0.5 : 1)); if (b.nx !== x || b.ny !== y) { b.nx = x; b.ny = y; b.name.style.transform = `translate(${x}px, ${y}px)`; }
  }
  // 움직임을 처음부터 다시: 이름만 다른 똑같은 움직임 둘을 번갈아 (크기를 다시 재게 하지 않으려고)
  function again(el, name) { el._k = el._k ? 0 : 1; el.setAttribute('data-go', name + el._k); }
  const boxOf = p => box.find(b => b.c.human === p);
  function msg(p, s, color = '#ffffff', sub = '', sec = 1.5, t = last, small = false) { const b = boxOf(p); if (!b || !b.msg || (small && b.main && t < b.until)) return; b.main = !small; text(b.msgB, s); text(b.msgI, sub); b.msg.style.color = color; b.msg.classList.add('on'); again(b.msg, 'in'); b.until = t + sec; }
  function big(s, cls = '', sub = '') { if (!centre) return; const q = e => (centre.querySelector ? centre.querySelector(e) : null); text(q('b'), s); text(q('i'), sub); centre.className = 'nh-big' + (s ? ' on ' + cls : ''); if (s) again(centre, 'in'); }
  function place(p, n, t, rec, say) { const b = boxOf(p); if (!b || !b.end) return; b.over = true; if (b.msg) b.msg.classList.remove('on'); b.until = 0; text(b.endB, n && say ? '골인!' : n === 1 ? '1등! 골인!' : n ? `${n}등 골인!` : '시간 끝!'); text(b.endI, n ? (rec ? '새 기록! ' : '') + fmt2(t) + (say ? ` · ${say}` : '') : ''); b.end.classList.add('on'); b.e.classList.add('done'); }
  function keys(p, rows, tip) { const b = boxOf(p); if (!b || !b.keys) return; if (rows) b.keys.classList.toggle('tip', !!tip); const h = rows ? rows.map(([k, what]) => `<span><kbd>${k}</kbd> ${what}</span>`).join('') : ''; if (b.keysH === h) return; b.keysH = h; if (h) b.keys.innerHTML = h; b.keys.classList.toggle('on', !!h); }
  function nitroKey(p, name) { const b = boxOf(p); if (!b || !b.nk || b.nkV === name) return; b.nkV = name; if (name) text(b.nk, name); b.nk.classList.toggle('on', !!name); }
  let toastT = 0; function toast(s, ms = 3500) { if (!toastEl) return; text(toastEl, s); toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl && toastEl.classList.remove('on'), ms); }
  const show = on => { const e = root || document.getElementById('neonHud'); if (e) e.classList.toggle('hidden', !on); };

  ND.hud = { start, update, msg, big, place, ghostTag, keys, nitroKey, toast, resize, show, fmt, fmt2, COLORS };
})();
