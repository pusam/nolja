/* ============================================================
 * 하늘섬 골프 — 화면 글자 (홀 이름 · 바람 · 점수 · 지도 · 골프채 · 세기 막대 · 홀 소개 · 점수표)
 *
 *  3D 그림 위에 얹음. 바뀐 칸만 고쳐 그림 (느린 TV에서도 가볍게). 모양은 golf.css, 크기는 모두 --u (1920×1080 화면에서 1px)
 *
 *  start({ sides: [{ tag 'P1'·'CPU', name }], kind 'stroke' | 'near' | 'pair' })   한 판마다 새로
 *  hole(R, 지도 canvas)                         홀이 바뀜
 *  intro({ no, of, name, par, len, say, wind, skip } | null)   홀 소개
 *  card({ title, sub, rows, cols, foot } | null)               점수표
 *  update(초, R, { tag(p) → [x, y] | null, flag → [x, y] | null, gauge, club, quiet })   장면마다 불러도 바뀐 것만 고침
 *    gauge { show, pow 채워진 만큼 0~1.15, now 움직이는 바늘 | null, mark 이만큼 필요, reach 끝까지 몇 m, zone 딱 맞출 칸을 보일까, ghost 연습 때 세기 | null, tip 할 일, cls }
 *  word(p, 글, 모양, 지금) 머리 위의 말 · big(글, 작은 글, 모양, 초, 지금) · keys([[버튼, 하는 일] …] | null, p) · toast(글) · resize() · show(보일까)
 *  nameOf(타수, 파) → { s 이름, c 모양, d 파보다 몇 타 }
 * ============================================================ */
(() => {
  'use strict';
  const GF = window.GF = window.GF || {}, { clamp, CLUBS, LIE, PUTTER, wrap } = GF;
  let root = null, E = {}, O = null, was = {}, off = {}, PX = 1, HL = null;
  const text = (el, v) => { if (el && el._v !== v) { el._v = v; el.textContent = v; } }, cls = (el, name, on) => { if (el && el['_' + name] !== !!on) { el['_' + name] = !!on; el.classList.toggle(name, !!on); } }, move = (el, v) => { if (el && el._m !== v) { el._m = v; el.style.transform = v; } }, html = (el, v) => { if (el && el._h !== v) { el._h = v; el.innerHTML = v; } };
  const q = s => root.querySelector(s), all = s => Array.from(root.querySelectorAll(s)), again = (el, name) => { if (!el) return; el._k = el._k ? 0 : 1; el.setAttribute('data-go', name + el._k); };   // 움직임을 처음부터 다시: 이름만 다른 똑같은 움직임 둘을 번갈아
  const U = n => `calc(${n.toFixed(1)} * var(--u))`, signed = d => (d > 0 ? '+' + d : d < 0 ? '−' + -d : '0'), metres = v => (v < 10 ? v.toFixed(1) : String(Math.round(v))) + 'm';

  // ---------- 그림 ----------
  const FLAG = '<svg viewBox="0 0 24 30" aria-hidden="true"><path d="M6 2v26" class="p"/><path d="M6 3l15 5.500L6 14Z" class="f"/></svg>';
  const ICON = [   // 우드 · 아이언 · 퍼터
    '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M50 6 26 44" class="p"/><path d="M27 40c-9-3-19 0-20 8-1 6 6 9 13 8 6-1 10-6 11-11Z" class="h r"/></svg>',
    '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M50 6 28 46" class="p"/><path d="M31 42 13 40c-4 5-5 11-3 16l17 2Z" class="h s"/></svg>',
    '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M44 6 34 48" class="p"/><path d="M10 47h27v10H10Z" class="h y"/></svg>'], iconOf = c => ICON[c === PUTTER ? 2 : c < 2 ? 0 : 1];
  const ARROW = '<svg viewBox="-50 -50 100 100" aria-hidden="true"><path d="M0 -40 26 -4H10V38H-10V-4H-26Z"/></svg>';

  const NAMES = [['알바트로스!', 'ace'], ['이글!', 'ace'], ['버디!', 'gold'], ['파!', 'good'], ['보기', 'so'], ['더블 보기', 'so']];
  function nameOf(n, par) { const d = n - par; if (n === 1) return { s: '홀인원!', c: 'ace', d }; const a = NAMES[clamp(d + 3, 0, 5)]; return { s: d > 2 ? `${n}타` : a[0], c: a[1], d }; }

  // ---------- 막대의 자리: 세기 -0.12 ~ 1.15 → 가로 0 ~ 1180 ----------
  const BAR = 1180, ZERO = 128, UNIT = 906, X = p => ZERO + p * UNIT;

  function start(o) {
    root = document.getElementById('golfHud'); if (!root) return; O = o; was = {}; off = {}; HL = null; const n = o.sides.length, each = f => o.sides.map((s, p) => f(s, p)).join('');
    root.className = `golf-hud ${o.kind} n${n}`; root._quiet = root._carded = false;
    root.innerHTML = `<div class="gh-hole"><span class="no"></span><b class="nm"></b><i class="par"></i></div><div class="gh-wind"><div class="ar">${ARROW}</div><b></b><span></span></div>
      <div class="gh-score">${o.kind === 'pair' ? `<div class="row s0 team"><span class="tag">한 팀</span><b class="nm">${o.sides.map(s => s.name).join('·')}</b><i class="st"></i><em class="tt"></em></div>` : each((s, p) => `<div class="row s${p}"><span class="tag">${s.tag}</span><b class="nm">${s.name}</b><i class="st"></i><em class="tt"></em></div>`)}</div>
      <div class="gh-map"><div class="pic"></div><s class="line"></s><u class="fl">${FLAG}</u>${each((s, p) => `<u class="dot s${p}"></u>`)}</div>
      <div class="gh-flag">${FLAG}<b></b></div>${each((s, p) => `<div class="gh-tag s${p}"><span>${s.tag}</span><b>${s.name}</b></div><div class="gh-word s${p}"><b></b></div>`)}
      <div class="gh-club"><div class="ic"></div><div class="tx"><b></b><span></span></div><i class="lie"></i></div>
      <div class="gh-gauge"><div class="tip"></div><div class="bar"><i class="fill"></i><u class="hot"></u><u class="zone"></u>${[0.25, 0.5, 0.75, 1].map(v => `<s style="left:${U(X(v))}"></s>`).join('')}<s class="zero" style="left:${U(X(0))}"></s></div><div class="nums">${[0.25, 0.5, 0.75, 1].map(v => `<em style="left:${U(X(v))}"></em>`).join('')}</div><div class="ghost"></div><div class="mark">${FLAG}</div><div class="now"></div></div>
      <div class="gh-keys"></div><div class="gh-big"><b></b><i></i></div><div class="gh-intro"></div><div class="gh-card"></div><div class="gh-toast"></div>`;
    E = { hole: q('.gh-hole'), no: q('.gh-hole .no'), nm: q('.gh-hole .nm'), par: q('.gh-hole .par'), wind: q('.gh-wind'), ar: q('.gh-wind .ar'), windB: q('.gh-wind b'), windS: q('.gh-wind span'), row: all('.gh-score .row'), st: all('.gh-score .st'), tt: all('.gh-score .tt'), map: q('.gh-map'), pic: q('.gh-map .pic'), line: q('.gh-map .line'), fl: q('.gh-map .fl'), dot: all('.gh-map .dot'), flag: q('.gh-flag'), flagB: q('.gh-flag b'), tag: all('.gh-tag'), word: all('.gh-word'), wordB: all('.gh-word b'), club: q('.gh-club'), ic: q('.gh-club .ic'), clubB: q('.gh-club b'), clubS: q('.gh-club .tx span'), lie: q('.gh-club .lie'), gauge: q('.gh-gauge'), tip: q('.gh-gauge .tip'), bar: q('.gh-gauge .bar'), fill: q('.gh-gauge .fill'), zone: q('.gh-gauge .zone'), nums: all('.gh-gauge .nums em'), ghost: q('.gh-gauge .ghost'), mark: q('.gh-gauge .mark'), now: q('.gh-gauge .now'), keys: q('.gh-keys'), big: q('.gh-big'), bigB: q('.gh-big b'), bigI: q('.gh-big i'), intro: q('.gh-intro'), card: q('.gh-card'), toast: q('.gh-toast') };
    resize();
  }
  function resize() { if (!root || !root.style || !root.style.setProperty) return; const w = root.clientWidth || window.innerWidth || 1920, h = root.clientHeight || window.innerHeight || 1080; PX = Math.max(0.2, Math.min(w / (w < h ? 1340 : 1920), h / 1080)); root.style.setProperty('--u', PX.toFixed(4) + 'px'); if (HL) fit(); }

  // ---------- 홀 ----------
  function hole(R, pic) {
    if (!root) return; const H = HL = R.H, near = R.kind === 'near'; text(E.no, near ? `${R.i + 1}번째 공` : `${R.i + 1} / ${R.list.length}`); text(E.nm, H.name); text(E.par, near ? '' : `파 ${H.par}`); if (E.pic && pic) { E.pic.innerHTML = ''; E.pic.appendChild(pic); } fit(); was.mv = ''; for (const k in was) if (/^[xs]/.test(k)) delete was[k];
  }
  function fit() { const [x0, y0, x1, y1] = HL.box, h = 430, w = h * (x1 - x0) / (y1 - y0); E.map.style.width = U(w); E.map.style.height = U(h); E.mw = w; E.mh = h; place(E.fl, HL.pin[0], HL.pin[1]); }
  function place(el, x, y) { const [x0, y0, x1, y1] = HL.box; move(el, `translate(${U((x - x0) / (x1 - x0) * E.mw)}, ${U((1 - (y - y0) / (y1 - y0)) * E.mh)})`); }

  // ---------- 장면마다 ----------
  const at = (el, x, y, W, H, more = '') => move(el, `translate(${(x * W).toFixed(1)}px, ${(y * H).toFixed(1)}px)${more}`);
  function update(t, R, o) {
    if (!O || !root || !HL) return; const W = root.clientWidth || 1920, H = root.clientHeight || 1080, ph = R.ph, playing = ph === 'aim' || ph === 'fly' || ph === 'rest', near = R.kind === 'near', w = R.who; for (const k in off) if (off[k] && t > off[k]) { off[k] = 0; cls(k === 'w0' ? E.word[0] : k === 'w1' ? E.word[1] : E[k], 'on', false); }
    cls(root, 'quiet', !!o.quiet || !playing);
    // 점수
    E.row.forEach((el, i) => { const s = R.p[i], c = R.card[i] || [], sum = c.reduce((a, b) => a + b, 0), done = ph === 'card' || ph === 'over'; cls(el, 'on', playing && (R.kind === 'pair' || i === w)); if (near) { const last = done ? null : s.done ? s.d : null; text(E.st[i], last === null ? (c.length ? `${c.length}번` : '') : s.out ? (s.out === 'water' ? '퐁당' : '구름 속') : `${Math.min(40, s.d).toFixed(2)}m`); text(E.tt[i], c.length ? `합 ${sum.toFixed(2)}m` : ''); } else { const n = R.kind === 'pair' ? (R.half !== undefined && R.keep ? R.keep.n : R.p[w === undefined ? 0 : w].n) : s.n; text(E.st[i], done ? '' : `${n}타`); if (was['s' + i] !== undefined && was['s' + i] !== n && !done) again(E.st[i], 'pop'); was['s' + i] = n; text(E.tt[i], c.length ? `합 ${signed(sum - R.parSoFar())}` : ''); } });
    // 바람: 겨눈 쪽에서 본 화살표
    if (R.windPow !== undefined && R.dir !== undefined) { const a = wrap(R.windDir - (ph === 'intro' ? 0 : R.dir)), d = Math.abs(a) * 180 / Math.PI, calm = R.windPow < 0.35; move(E.ar, `rotate(${Math.round(a * 180 / Math.PI)}deg)`); text(E.windB, calm ? '잔잔' : `${R.windPow.toFixed(1)}m`); cls(E.wind, 'calm', calm); text(E.windS, calm ? '바람 없음' : d < 50 ? '뒷바람' : d > 130 ? '맞바람' : a > 0 ? '오른쪽으로' : '왼쪽으로'); cls(E.wind, 'hard', R.windPow > 3.5); }
    // 지도
    const b = R.ball, fly = ph === 'fly' || ph === 'rest'; R.p.forEach((s, i) => { const own = fly && i === w && b, x = own ? b.x : s.x, y = own ? b.y : s.y; cls(E.dot[i], 'on', playing && (own || !s.done) && (i === w || s.n > 0)); place(E.dot[i], Math.round(clamp(x, HL.box[0], HL.box[2]) * 2) / 2, Math.round(clamp(y, HL.box[1], HL.box[3]) * 2) / 2); });
    cls(E.line, 'on', ph === 'aim' && R.clubNo !== PUTTER); if (ph === 'aim' && R.goal && R.clubNo !== PUTTER) { const s = R.cur, k = E.mw / (HL.box[2] - HL.box[0]), v = `${s.x.toFixed(1)} ${s.y.toFixed(1)} ${R.goal[0].toFixed(1)} ${R.goal[1].toFixed(1)}`; if (was.line !== v) { was.line = v; const d = Math.hypot(R.goal[0] - s.x, R.goal[1] - s.y), [x0, , , y1] = HL.box; E.line.style.transform = `translate(${U((s.x - x0) * k)}, ${U((y1 - s.y) * k)}) rotate(${(R.dir * 180 / Math.PI + 180).toFixed(1)}deg)`; E.line.style.height = U(d * k); } }
    // 깃발까지
    const g = o.flag, D = playing && R.cur ? (fly && b ? R.dist(b) : R.dist(R.cur)) : 0, seen = g && g[0] > 0.02 && g[0] < 0.98 && g[1] > 0.02 && g[1] < 0.98, flag = !!g && playing && D > 0.3 && !off.big && (ph === 'aim' || seen) && !(fly && b && b.st === 'in'), gx = g ? clamp(g[0], 0.06, 0.85) : 0.5, gy = g ? clamp(g[1], gx < 0.27 ? 0.31 : 0.09, 0.8) : 0; cls(E.flag, 'on', flag); if (g) { at(E.flag, gx, gy, W, H); text(E.flagB, metres(D)); } const wy = flag && Math.abs(gx - 0.5) < 0.32 && Math.abs(gy - 0.33) < 0.14 ? (gy > 0.29 ? gy - 0.075 : gy + 0.12) : 0.36;   // wy 머리가 안 보일 때 말의 자리 (깃발 이름표와 안 겹치게)
    // 이름표 · 머리 위의 말
    R.p.forEach((s, p) => { const h = o.tag ? o.tag(p) : null; cls(E.tag[p], 'on', !!h && h[1] > 0.08 && !o.quiet && (ph === 'aim' || ph === 'rest')); cls(E.tag[p], 'me', p === w && ph === 'aim'); if (h) { const y = Math.max(0.17, h[1]); at(E.tag[p], clamp(h[0], 0.06, 0.94), y, W, H); at(E.word[p], clamp(h[0], 0.16, 0.84), Math.max(0.24, y - 0.05), W, H); } else if (off['w' + p]) at(E.word[p], 0.5, wy, W, H); });
    // 골프채 · 세기 막대
    const c = o.club, G = o.gauge; cls(E.club, 'on', !!c); if (c) { if (was.club !== c.no) { was.club = c.no; html(E.ic, iconOf(c.no)); text(E.clubB, CLUBS[c.no].name); again(E.club, 'pop'); } text(E.clubS, c.reach); text(E.lie, c.lie); cls(E.lie, 'bad', !!c.bad); cls(E.club, 'can', !!c.can); }
    cls(E.gauge, 'on', !!(G && G.show)); if (G && G.show) {
      if (E.gauge._c !== G.cls) { E.gauge._c = G.cls; E.gauge.className = `gh-gauge on ${G.cls || ''}`; E.gauge._on = true; } text(E.tip, G.tip || ''); move(E.fill, `scaleX(${(X(Math.max(0, G.pow || 0)) / BAR - ZERO / BAR).toFixed(4)})`); cls(E.zone, 'on', !!G.zone); cls(E.mark, 'on', G.mark !== null && G.mark !== undefined); if (G.mark) move(E.mark, `translateX(${U(X(G.mark))})`); cls(E.now, 'on', G.now !== null && G.now !== undefined); if (G.now !== null && G.now !== undefined) move(E.now, `translateX(${U(X(G.now))})`); cls(E.ghost, 'on', !!G.ghost); if (G.ghost) move(E.ghost, `translateX(${U(X(G.ghost))})`);
      const k = G.reach ? G.reach.toFixed(1) : ''; if (was.reach !== k) { was.reach = k; E.nums.forEach((el, i) => text(el, k ? metres(G.reach * (i + 1) / 4) : '')); }
    }
  }
  const pop = (el, name, sec, t, inner) => { cls(el, 'on', true); again(inner || el, 'in'); off[name] = t + sec; };   // inner: 자리는 바깥 칸이 옮기고 튀어나오는 움직임은 안쪽 글자가
  function word(p, s, c, t) { const el = E.word && E.word[p]; if (!el) return; text(E.wordB[p], s); const v = `s${p} ${c || ''}`; if (el._c !== v) { el._c = v; el.className = 'gh-word ' + v; el._on = undefined; } pop(el, 'w' + p, 1.3, t, E.wordB[p]); }
  function big(s, sub, c, sec, t) { if (!E.big) return; text(E.bigB, s); text(E.bigI, sub || ''); E.big.className = 'gh-big ' + (c || ''); E.big._on = undefined; pop(E.big, 'big', sec, t); }
  const hush = () => { for (const k in off) off[k] = 0; cls(E.big, 'on', false); (E.word || []).forEach(e => cls(e, 'on', false)); };
  function keys(rows, p = 0) { const el = E.keys; if (!el) return; if (rows) html(el, rows.map(([b, what]) => `<span><kbd>${b}</kbd> ${what}</span>`).join('')); cls(el, 's1', p === 1); cls(el, 'on', !!rows); }
  function intro(o) { if (!E.intro) return; cls(E.intro, 'on', !!o); if (!o) return; html(E.intro, `<div class="hd"><span class="no">${o.no}</span><b>${o.name}</b><em>${o.par}</em></div><p>${o.say}</p><small>${o.skip}</small>`); }

  // ---------- 점수표 ----------
  function card(o) {
    if (!E.card) return; cls(root, 'carded', !!o); cls(E.card, 'on', !!o); if (!o) return;
    html(E.card, `<h3>${o.title}</h3>${o.sub ? `<p>${o.sub}</p>` : ''}<table class="c${o.cols.length}"><thead><tr><th></th>${o.cols.map(c => `<th${c.now ? ' class="now"' : ''}>${c.s}</th>`).join('')}<th>합계</th></tr></thead><tbody>${o.rows.map(r => `<tr class="${r.cls || ''}"><th>${r.tag ? `<span class="tag">${r.tag}</span>` : ''}${r.name}</th>${r.cells.map(c => `<td${c.now ? ' class="now"' : ''}>${c.v === '' ? '' : `<b class="${c.c || ''}">${c.v}</b>`}</td>`).join('')}<td class="sum">${r.sum}</td></tr>`).join('')}</tbody></table><small>${o.foot || ''}</small>`);
  }
  let toastT = 0; function toast(s, ms = 3500) { if (!E.toast) return; text(E.toast, s); E.toast.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => E.toast && E.toast.classList.remove('on'), ms); }
  const show = on => { const e = root || document.getElementById('golfHud'); if (e) e.classList.toggle('hidden', !on); };
  GF.hud = { start, hole, intro, card, update, word, big, hush, keys, toast, resize, show, nameOf, signed, metres, iconOf };
})();
