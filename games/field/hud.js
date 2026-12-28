/* ============================================================
 * 동물 운동회 — 화면 글자 (점수 · 종목 소개 카드 · 얼마나 왔나 · 이름표 · 박자 북 · 잘했다는 말 · 셋 둘 하나)
 *
 *  3D 그림 위에 얹음. 바뀐 칸만 고쳐 그림 (느린 TV에서도 가볍게). 모양은 field.css, 크기는 모두 --u (1920×1080 화면에서 1px)
 *
 *  start({ id 종목, title, no '3번째 종목', sides: [{ name 팀, tag 'P1'·'CPU', kid 이름 }], score })   종목마다 새로
 *  card({ no, of, title, rule, note, sides: [{ tag, name, art 몸짓 그림, rows [[버튼, 하는 일] …], ok 준비했나, wait 기다리는 말 }] } | null)   종목 소개
 *  update(초, G, { score, tag(p) → [x, y] 0~1 | null, name(p) })   장면마다 불러도 바뀐 것만 고침
 *  word(p, 글, 모양, 지금) 머리 위에 튀어나오는 말 · big(글, 작은 글, 모양, 초, 지금) 가운데 큰 글씨 · count(글, 지금) 셋 둘 하나
 *  final(글, 작은 글, 모양, 지금) 폐회식 (점수판과 이름표를 치우고 큰 글씨만)
 *  keys(p, [[버튼, 하는 일] …] | null) 아래쪽 버튼 안내 · toast(글) · resize() · show(보일까) · art(몸짓, 'joy' | 'key' | 그 밖은 패드, 키 이름) 몸짓 그림
 * ============================================================ */
(() => {
  'use strict';
  const FD = window.FD = window.FD || {}, { clamp, DASH, TUG, GOURD, ROPE, SPOON, RELAY } = FD;
  let root = null, E = {}, O = null, was = {}, off = {}, PX = 1;
  const text = (el, v) => { if (el && el._v !== v) { el._v = v; el.textContent = v; } }, cls = (el, name, on) => { if (el && el['_' + name] !== !!on) { el['_' + name] = !!on; el.classList.toggle(name, !!on); } }, move = (el, v) => { if (el && el._m !== v) { el._m = v; el.style.transform = v; } };
  const q = s => root.querySelector(s), all = s => Array.from(root.querySelectorAll(s)), again = (el, name) => { if (!el) return; el._k = el._k ? 0 : 1; el.setAttribute('data-go', name + el._k); };   // 움직임을 처음부터 다시: 이름만 다른 똑같은 움직임 둘을 번갈아
  const U = n => `calc(${n.toFixed(1)} * var(--u))`, two = f => [0, 1].map(f);

  // ---------- 몸짓 그림: 조이콘이나 패드가 할 일을 보여 줌 ----------
  const JOY = '<rect x="-15" y="-46" width="30" height="92" rx="15" class="body"/><rect x="-15" y="-46" width="30" height="9" rx="4.500" class="rail"/><circle cx="0" cy="-20" r="7.500" class="stick"/><circle cx="0" cy="7" r="3" class="btn"/><circle cx="-7" cy="14" r="3" class="btn"/><circle cx="7" cy="14" r="3" class="btn"/><circle cx="0" cy="21" r="3" class="btn"/>';
  const PAD = '<path d="M-44 -20C-30 -30 30 -30 44 -20C56 -6 60 24 50 30C42 34 32 14 24 10H-24C-32 14 -42 34 -50 30C-60 24 -56 -6 -44 -20Z" class="body"/><circle cx="-26" cy="-6" r="9" class="stick"/><circle cx="26" cy="-13" r="3.500" class="btn"/><circle cx="19" cy="-6" r="3.500" class="btn"/><circle cx="33" cy="-6" r="3.500" class="btn"/><circle cx="26" cy="1" r="3.500" class="btn"/>';
  const HINT = { run: '<path d="M-52 -18a58 58 0 0 1 16 -28M52 -18a58 58 0 0 0 -16 -28" class="way"/>', pull: '<path d="M46 -8h-22m9 -9l-9 9 9 9M-46 -8h22m-9 -9l9 9-9 9" class="way"/>', throw: '<path d="M-44 10a50 50 0 0 1 62 -52m-13 -5l13 5-6 13" class="way"/>', flick: '<path d="M-40 12v-34m-9 9l9-9 9 9M40 12v-34m-9 9l9-9 9 9" class="way"/>', tilt: '<path d="M-54 26a62 20 0 0 0 108 0m-13 -2l13 2 2-13" class="way"/>' };
  // 키보드: 첫 줄에 적힌 키를 그대로 그림 ('A · D' → 두 개를 번갈아, 'W A S D' → 화살표 키처럼 놓음, 하나면 크게)
  const cap = (x, y, w, name, cls, late) => `<rect x="${x - w / 2}" y="${y - w / 2}" width="${w}" height="${w}" rx="${w * 0.22}" class="sh ${cls}"${late ? ` style="animation-delay:-${late}s"` : ''}/><text x="${x}" y="${y + w * 0.17}" font-size="${w * 0.52}">${name}</text>`;
  function keyArt(kind, names) {
    const k = names.split(/[ ·]+/).filter(Boolean), four = k[0] === '←' && k.length > 3 ? [k[1], k[0], k[2], k[3]] : k;
    return `<svg class="fh-art pad key ${k.length > 3 ? 'four' : k.length > 1 ? 'run' : kind}" viewBox="-64 -48 128 96" aria-hidden="true">${k.length > 3 ? [[0, -19], [-37, 18], [0, 18], [37, 18]].map(([x, y], i) => cap(x, y, 33, four[i], '', i * 0.42)).join('') : k.length > 1 ? cap(-29, 0, 50, k[0], 'l') + cap(29, 0, 50, k[1], 'r') : `<circle cx="0" cy="0" r="43" class="tap"/>${cap(0, 0, 54, k[0], '')}`}</svg>`;
  }
  const art = (kind, hold, names) => (hold === 'key' && names ? keyArt(kind, names) : hold === 'joy' ? `<svg class="fh-art joy ${kind}" viewBox="-64 -64 128 128" aria-hidden="true">${HINT[kind] || ''}<g class="mv">${kind === 'tilt' ? `<g transform="rotate(90)">${JOY}</g>` : JOY}</g></svg>`
    : `<svg class="fh-art pad ${kind}" viewBox="-64 -48 128 96" aria-hidden="true"><rect x="-42" y="-33" width="24" height="11" rx="5" class="sh l"/><rect x="18" y="-33" width="24" height="11" rx="5" class="sh r"/>${PAD}<circle cx="26" cy="-6" r="13" class="tap"/>${kind === 'tilt' ? '<circle cx="-26" cy="-6" r="13" class="tap"/>' : ''}</svg>`);

  // ---------- 종목마다의 가운데 띠 ----------
  const track = marks => `<div class="line">${marks.map(([k, t]) => `<s style="left:${(k * 100).toFixed(2)}%">${t || ''}</s>`).join('')}<em></em></div><u class="m s0"></u><u class="m s1"></u>`, hearts = p => `<span class="hearts s${p}">${'<svg viewBox="0 0 24 22"><path d="M12 21 2.500 11.300a5.700 5.700 0 0 1 8-8.100L12 4.700l1.500-1.500a5.700 5.700 0 0 1 8 8.100Z"/></svg>'.repeat(ROPE.hearts)}</span>`;
  const STRIP = {
    dash: () => track(DASH.hurdles.map(h => [h / DASH.len])), relay: () => track([1, 2, 3].map(i => [i / 4, i + 1])), spoon: () => track([]),
    gourd: () => two(p => `<div class="hp s${p}"><i></i><b></b></div>`).join('<span class="vs">박</span>'), rope: () => `${hearts(0)}<b class="n"></b>${hearts(1)}`, tug: () => '<div class="pull"><i class="z s0"></i><i class="z s1"></i><s></s><em></em></div>',
  };

  function start(o) {
    root = document.getElementById('fieldHud'); if (!root) return; O = o; was = {}; off = {}; const side = p => `<div class="fh-side s${p}"><span class="tag">${o.sides[p].tag}</span><b class="nm">${o.sides[p].name}</b><b class="pt">${o.score[p]}</b></div>`;
    root.className = `field-hud ${o.id}`; root._intro = root._fin = root._won = false; near.lift[0] = near.lift[1] = near.word = 0; near.snap = true; root.innerHTML = `<div class="fh-top">${side(0)}<div class="fh-mid"><span>${o.no}</span><b>${o.title}</b><i class="tm"></i></div>${side(1)}</div><div class="fh-strip ${o.id}">${STRIP[o.id]()}</div>
      ${two(p => `<div class="fh-ring s${p}"><i></i><u></u></div><div class="fh-tag s${p}"><span>${o.sides[p].tag}</span><b></b></div><div class="fh-word s${p}"><b></b></div><div class="fh-keys s${p}"></div>`).join('')}
      ${o.id === 'tug' ? `<div class="fh-beat"><div class="lane">${'<u class="l"></u><u class="r"></u>'.repeat(4)}</div><div class="drum"><b></b></div></div>` : ''}<div class="fh-count"></div><div class="fh-big"><b></b><i></i></div><div class="fh-card"></div><div class="fh-toast"></div>`;
    E = { top: q('.fh-top'), pt: all('.fh-side .pt'), tm: q('.tm'), strip: q('.fh-strip'), m: all('.fh-strip .m'), hp: all('.hp'), hpI: all('.hp i'), hpB: all('.hp b'), hearts: two(p => all(`.hearts.s${p} svg`)), n: q('.fh-strip .n'), flag: q('.pull em'), ring: all('.fh-ring'), ringI: all('.fh-ring i'), tag: all('.fh-tag'), tagB: all('.fh-tag b'), word: all('.fh-word'), wordB: all('.fh-word b'), keys: all('.fh-keys'), beat: q('.fh-beat'), notes: all('.lane u'), drum: q('.drum'), drumB: q('.drum b'), count: q('.fh-count'), big: q('.fh-big'), bigB: q('.fh-big b'), bigI: q('.fh-big i'), card: q('.fh-card'), toast: q('.fh-toast') };
    resize();
  }
  function resize() { if (!root || !root.style || !root.style.setProperty) return; const w = root.clientWidth || window.innerWidth || 1920, h = root.clientHeight || window.innerHeight || 1080; PX = Math.max(0.2, Math.min(w / (w < h ? 1520 : 1920), h / 1080)); root.style.setProperty('--u', PX.toFixed(4) + 'px'); }

  // ---------- 종목 소개 ----------
  function card(o) {
    if (!E.card) return; cls(root, 'intro', !!o); cls(E.card, 'on', !!o); if (!o) return;
    const h = `<div class="hd">${o.of > 1 ? `<span class="no">${o.no} / ${o.of}</span>` : ''}<b>${o.title}</b>${o.worth ? `<em>이기면 +${o.worth}점</em>` : ''}</div><p>${o.rule}</p><div class="cols">${o.sides.map((s, p) => `<div class="col s${p}${s.ok ? ' ok' : ''}${s.rows ? '' : ' cpu'}"><div class="who"><span class="tag">${s.tag}</span><b>${s.name}</b></div>${s.rows ? `${s.art || ''}<div class="rows">${s.rows.map(([b, w]) => `<span><kbd>${b}</kbd> ${w}</span>`).join('')}</div>` : ''}<strong>${s.ok ? '준비 완료!' : s.wait}</strong></div>`).join('')}</div>${o.note ? `<small>${o.note}</small>` : ''}`; if (E.card._h !== h) { E.card._h = h; E.card.innerHTML = h; }
  }

  // ---------- 장면마다 ----------
  const at = (el, x, y, W, H, more = '') => move(el, `translate(${(x * W).toFixed(1)}px, ${(y * H).toFixed(1)}px)${more}`), LANE = 560;
  function ring(p, k) { cls(E.ring[p], 'on', k !== null); if (k === null) return; move(E.ringI[p], `scale(${(1 + Math.max(0, k) * 2.6).toFixed(2)})`); cls(E.ring[p], 'now', k < 0.12); }   // 고리가 줄어들어 겹치면 할 때
  // 둘이 나란히 달리면 이름표와 튀어나오는 말이 겹침 → 뒤에 선 쪽 이름표를 들어 올리고, 말은 글자 길이만큼 좌우로 벌려 같은 높이에. 앞뒤가 확실히 바뀌면 말도 좌우를 바꾸는데, 그때 하나는 아래로 비켜 지나감
  const near = { t: 0, lift: [0, 0], word: 0, sep: 0, to: 1, snap: true, wide: [300, 300] };   // sep: 두 말 사이 (점수판 칸, +면 백군이 오른쪽) · to 어느 쪽에 둘지 · wide 가장 최근에 뜬 말의 너비
  const wide = (s, c) => ({ gold: 86, so: 58 }[c] || 68) * [...String(s)].reduce((n, ch) => n + (ch >= '가' && ch <= '힣' ? 0.94 : ch === ' ' ? 0.22 : 0.34), 0);
  function apart(t, g, W, H) {
    const k = 1 - Math.exp(-clamp(t - near.t, 0, 0.1) * 12), to = [0, 0], need = (near.wide[0] + near.wide[1]) / 2 + 36, both = g[0] && g[1], D = both ? (g[1][0] - g[0][0]) * W / PX : 0; let word = 0; near.t = t;
    if (both) {
      const dx = Math.abs(D), dy = Math.abs(g[0][1] - g[1][1]) * H / PX; to[g[1][1] <= g[0][1] ? 1 : 0] = clamp((230 - dx) / 40, 0, 1) * Math.max(0, 62 - dy); if (dx > 80 || near.word < 0.05) near.to = D < 0 ? -1 : 1; if (dy < 140) word = clamp((need - dx) / 120, 0, 1);
      const sep = dy < 220 ? near.to * Math.max(need, D * near.to) : D; near.sep = near.snap ? sep : near.sep + (sep - near.sep) * k;
    }
    near.snap = !both; for (const p of [0, 1]) near.lift[p] += (to[p] - near.lift[p]) * k; near.word += (word - near.word) * k; const top = both ? Math.min(...[0, 1].map(p => g[p][1] - near.lift[p] * PX / H)) : 0, q = near.sep / need, low = both ? 112 * Math.sqrt(Math.max(0, 1 - q * q)) * near.word : 0;
    return [0, 1].map(p => g[p] && { x: g[p][0], y: g[p][1] - near.lift[p] * PX / H, wx: g[p][0] + (both ? (p ? 0.5 : -0.5) * (near.sep - D) * PX / W : 0), wy: g[p][1] + (top - g[p][1]) * near.word, low: p ? 0 : low * PX / H });
  }
  function update(t, G, o) {
    if (!O || !root) return; const W = root.clientWidth || 1920, H = root.clientHeight || 1080, on = G.ph !== 'over', id = O.id; for (const k in off) if (off[k] && t > off[k]) { off[k] = 0; cls(k === 'w0' ? E.word[0] : k === 'w1' ? E.word[1] : E[k], 'on', false); }
    const heads = [0, 1].map(p => (o.tag ? o.tag(p) : null)), put = apart(t, heads.map(g => g && [clamp(g[0], 0.06, 0.94), Math.max(0.2, g[1])]), W, H);
    for (const p of [0, 1]) { if (was['p' + p] !== o.score[p]) { const up = was['p' + p] !== undefined; was['p' + p] = o.score[p]; text(E.pt[p], String(o.score[p])); if (up) again(E.pt[p], 'pop'); } const g = heads[p], P = put[p]; cls(E.tag[p], 'on', !!g && !o.quiet); if (g) { text(E.tagB[p], o.name(p)); at(E.tag[p], P.x, P.y, W, H); at(E.word[p], clamp(P.wx, 0.12, 0.88), Math.max(0.29, P.wy - 0.055) + P.low, W, H); at(E.ring[p], g[0], g[1] + 0.1, W, H); } else if (!was.w) move(E.word[p], `translate(${W * (p ? 0.78 : 0.22)}px, ${H * 0.4}px)`); }
    const race = G.r || G.s, T = G.ph === 'ready' ? 0 : !G.over ? G.t : (race && race[G.over.win].done) || G.endT; if (race) {   // T: 승부가 나면 이긴 사람 기록에서 멈춤
      const L = id === 'dash' ? DASH.len : id === 'relay' ? RELAY.leg * RELAY.legs : SPOON.len; for (const p of [0, 1]) move(E.m[p], `translateX(${U(1400 * Math.round(clamp(race[p].x / L, 0, 1) * 700) / 700)})`); text(E.tm, `${T.toFixed(1)}초`);
      for (const p of [0, 1]) { const r = race[p]; let k = null; if (on && G.ph === 'play' && !r.done && o.human && o.human[p]) { if (id === 'dash') { const h = DASH.hurdles[r.next]; if (h !== undefined && r.air <= 0 && r.trip <= 0) { const s = (h - r.x) / Math.max(2.5, r.v) - DASH.jump * 0.5; if (s < 0.8 && s > -0.14) k = s / 0.8; } } else if (id === 'relay' && r.leg < RELAY.legs - 1 && r.gave < 0) { const d = (r.leg + 1) * RELAY.leg - r.x - RELAY.best; if (d < 6 && d > -0.6) k = d / 6; } } ring(p, k); }
    } else if (id === 'gourd') { for (const p of [0, 1]) { const g = G.g[p]; let k = null; if (on && G.ph === 'play' && o.human && o.human[p] && g.hp > 0) { const w = Math.PI * 2 / G.per(g), r = (((-(g.ph + w * 0.56)) % Math.PI) + Math.PI) % Math.PI, s = r / w; k = s > Math.PI / w - 0.12 ? 0 : s < 0.7 && g.cool <= s ? s / 0.7 : null; } ring(p, k); }   // 지금 던지면 콩주머니가 닿을 때 박이 한가운데
      text(E.tm, G.golden ? '먼저 맞히면!' : `${Math.max(0, Math.ceil(GOURD.limit - T))}초`); cls(E.tm, 'hot', GOURD.limit - G.t < 10 && G.ph === 'play'); for (const p of [0, 1]) { const v = Math.round(G.g[p].hp / GOURD.hp * 100); if (was['h' + p] !== v) { if (was['h' + p] !== undefined) again(E.hp[p], 'hit'); was['h' + p] = v; move(E.hpI[p], `scaleX(${v / 100})`); text(E.hpB[p], v ? `${v}%` : '펑!'); cls(E.hp[p], 'low', v < 34); } } }
    else if (id === 'rope') { text(E.tm, G.best > 4 ? `가장 길게 ${G.best}번` : '하트 셋'); text(E.n, G.passed ? `${G.passed}번` : ''); if (was.n !== G.passed) { was.n = G.passed; if (G.passed) again(E.n, 'pop'); } for (const p of [0, 1]) if (was['l' + p] !== G.j[p].hearts) { const lost = was['l' + p] !== undefined; was['l' + p] = G.j[p].hearts; E.hearts[p].forEach((el, i) => { const gone = i >= G.j[p].hearts; if (lost && gone && !el._gone) again(el, 'gone'); cls(el, 'gone', gone); }); } }
    else if (id === 'tug') {
      text(E.tm, `${TUG.win}m 끌어오면 승리`); const d = clamp(G.d / TUG.win, -1, 1); move(E.flag, `translateX(${U(Math.round(d * 640))})`); cls(E.strip, 'near', Math.abs(d) > 0.66); cls(E.beat, 'on', G.ph === 'play'); if (G.ph !== 'play') return; const list = [...G.beats, ...G.next].filter(b => b.at > G.t - 0.02).slice(0, 4);
      for (let i = 0; i < 4; i++) { const b = list[i], k = b ? (b.at - G.t) / 2.2 : 9, vis = k < 1; for (const s of [0, 1]) { const el = E.notes[i * 2 + s]; cls(el, 'on', vis); if (vis) { cls(el, 'gold', b.big); move(el, `translateX(${U((s ? 1 : -1) * Math.round(k * LANE))})`); } } } text(E.drumB, list[0] && list[0].big ? '영~차!' : ''); cls(E.drum, 'gold', !!(list[0] && list[0].big));
    }
  }
  const pop = (el, name, sec, t, inner) => { cls(el, 'on', true); again(inner || el, 'in'); off[name] = t + sec; };   // inner: 자리는 바깥 칸이 옮기고 튀어나오는 움직임은 안쪽 글자가
  function word(p, s, c, t) { const el = E.word && E.word[p]; if (!el) return; { const o = off['w' + (1 - p)]; near.wide[p] = wide(s, c); if (!o || o > t + 0.8) near.snap = true; } text(E.wordB[p], s); const v = `s${p} ${c || ''}`; if (el._c !== v) { el._c = v; el.className = 'fh-word ' + v; el._on = undefined; } pop(el, 'w' + p, 0.85, t, E.wordB[p]); }
  function big(s, sub, c, sec, t) { if (!E.big) return; cls(root, 'won', /^win/.test(c || '')); text(E.bigB, s); text(E.bigI, sub || ''); E.big.className = 'fh-big ' + (c || ''); E.big._on = undefined; pop(E.big, 'big', sec, t); }
  function final(s, sub, c, t) { if (!root) return; card(null); cls(root, 'fin', true); big(s, sub, c + ' end', 4.4, t); }
  function count(s, t, c) { if (!E.count) return; text(E.count, s); E.count.className = 'fh-count ' + (c || ''); E.count._on = undefined; pop(E.count, 'count', 0.85, t); }
  function beat() { if (E.drum) again(E.drum, 'hit'); }
  function keys(p, rows) { const el = E.keys && E.keys[p]; if (!el) return; const h = rows ? rows.map(([b, what]) => `<span><kbd>${b}</kbd> ${what}</span>`).join('') : ''; if (el._h !== h) { el._h = h; if (h) el.innerHTML = h; } cls(el, 'on', !!h); }
  let toastT = 0; function toast(s, ms = 3500) { if (!E.toast) return; text(E.toast, s); E.toast.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => E.toast && E.toast.classList.remove('on'), ms); }
  const show = on => { const e = root || document.getElementById('fieldHud'); if (e) e.classList.toggle('hidden', !on); };

  FD.hud = { start, card, update, word, big, final, count, beat, keys, toast, resize, show, art };
})();
