/* ============================================================
 * 별밤 야구 — 화면 글자 (점수판 · 볼카운트 · 주자 · 판정 글씨 · 버튼 안내 · 때 맞추기 눈금 · 더비의 공)
 *
 *  3D 그림 위에 얹음. 바뀐 칸만 고쳐 그림 (느린 TV에서도 가볍게). 모양은 baseball.css, 크기는 모두 --u (1920×1080 화면에서 1px)
 *
 *  start({ derby, two, sides: [{ name, tag, human, off }], innings, each })   경기마다 새로
 *  update(초, G)       점수 · 회 · 볼카운트 · 주자 · 지금 타자와 투수. 장면마다 불러도 바뀐 것만 고침
 *  call(글, 작은 글, 모양, 초, 지금)   판정을 가운데에 · big(글, 작은 글, 모양, 초, 지금)   시작 · 공수 교대 · 끝
 *  pitch(이름, 빠르기, 종류, 지금)   방금 던진 공 · timing(어긋난 만큼 -1.6 빠름 ~ 1.6 늦음, 지금)   언제 휘둘렀나
 *  keys(0 치는 쪽 · 1 던지는 쪽, [[버튼, 하는 일], …] | null)   버튼 안내 · gauge(0~1 | null)   던지는 힘
 *  toast(글) · resize() · show(보일까)
 * ============================================================ */
(() => {
  'use strict';
  const BB = window.BB = window.BB || {}, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const KIND = { fast: '#ff9a4d', slow: '#7cc4ff', left: '#c79bff', right: '#7dffb0', drop: '#ff8fc4' };
  let root = null, E = {}, O = null, was = {}, off = {}, toastEl = null;
  const text = (el, v) => { if (el && el._v !== v) { el._v = v; el.textContent = v; } }, cls = (el, name, on) => { if (el && el.classList) el.classList.toggle(name, !!on); };
  const q = s => (root && root.querySelector ? root.querySelector(s) : null), all = s => (root && root.querySelectorAll ? Array.from(root.querySelectorAll(s)) : []);
  // 움직임을 처음부터 다시: 이름만 다른 똑같은 움직임 둘을 번갈아 (크기를 다시 재게 하지 않으려고)
  const again = (el, name) => { if (!el) return; el._k = el._k ? 0 : 1; el.setAttribute('data-go', name + el._k); };

  function start(o) {
    root = document.getElementById('ballHud'); if (!root) return; O = o; was = {}; off = {};
    const dots = n => '<i></i>'.repeat(n), row = (s, k) => (s.off ? '' : `<div class="bh-row s${k}"><u></u><b class="nm">${s.name}</b><span class="tag">${s.tag}</span>${o.derby ? `<span class="balls n${o.each}">${dots(o.each)}</span>` : ''}<b class="pt">0</b></div>`);
    root.className = 'ball-hud' + (o.derby ? ' derby' : '') + (o.two ? ' two' : '');
    root.innerHTML = `<div class="bh-bug"><div class="bh-rows">${o.sides.map(row).join('')}</div>${o.derby ? '' : `<div class="bh-inn"><b></b><div class="bh-bases"><i class="b2"></i><i class="b3"></i><i class="b1"></i></div></div><div class="bh-count"><p class="s"><span>스트라이크</span>${dots(2)}</p><p class="b"><span>볼</span>${dots(3)}</p><p class="o"><span>아웃</span>${dots(2)}</p></div>`}</div>
      <div class="bh-card bat"><span class="who"></span><em></em><b></b></div><div class="bh-card pit"><span class="who"></span><em></em><b></b><div class="bh-gauge"><i></i></div></div>
      <div class="bh-keys bat"></div><div class="bh-keys pit"></div><div class="bh-pitch"><b></b><i></i></div>
      <div class="bh-time"><span>빨라요</span><div><u></u></div><span>늦어요</span></div>
      <div class="bh-call"><b></b><i></i></div><div class="bh-big"><b></b><i></i></div><div class="bh-toast"></div>`;
    E = { rows: [q('.bh-row.s0'), q('.bh-row.s1')], pt: [q('.bh-row.s0 .pt'), q('.bh-row.s1 .pt')], balls: [all('.bh-row.s0 .balls i'), all('.bh-row.s1 .balls i')], inn: q('.bh-inn > b'), base: [q('.bh-bases .b1'), q('.bh-bases .b2'), q('.bh-bases .b3')], S: all('.bh-count .s i'), B: all('.bh-count .b i'), O: all('.bh-count .o i'),
      bat: q('.bh-card.bat'), batW: q('.bh-card.bat .who'), batE: q('.bh-card.bat em'), batN: q('.bh-card.bat b'), pit: q('.bh-card.pit'), pitW: q('.bh-card.pit .who'), pitE: q('.bh-card.pit em'), pitN: q('.bh-card.pit b'), gauge: q('.bh-gauge'), gaugeI: q('.bh-gauge i'), keys: [q('.bh-keys.bat'), q('.bh-keys.pit')], pitch: q('.bh-pitch'), pitchB: q('.bh-pitch b'), pitchI: q('.bh-pitch i'), time: q('.bh-time'), mark: q('.bh-time u'), call: q('.bh-call'), callB: q('.bh-call b'), callI: q('.bh-call i'), big: q('.bh-big'), bigB: q('.bh-big b'), bigI: q('.bh-big i') };
    toastEl = q('.bh-toast'); resize();
  }
  function resize() { if (!root || !root.style || !root.style.setProperty) return; const w = root.clientWidth || window.innerWidth || 1920, h = root.clientHeight || window.innerHeight || 1080; root.style.setProperty('--u', Math.max(0.2, Math.min(w / 1920, h / 1080)).toFixed(4) + 'px'); }

  const lamps = (list, n) => list.forEach((el, i) => cls(el, 'on', i < n));
  function person(el, side, G) { const h = G.sides[side].human, c = G.duo ? (h >= 0 ? h : 2) : side; text(el, h >= 0 ? window.Nolja.who(h) : 'CPU'); if (el && el._s !== c) { el._s = c; el.className = 'who s' + c; } }   // 색: 팀 색. 둘이 한 팀이면 사람마다 (컴퓨터는 회색)
  function update(t, G) {
    if (!O || !root) return;
    for (const k of ['call', 'big', 'pitch', 'time']) if (off[k] && t > off[k]) { off[k] = 0; cls(E[k], 'on', false); }
    // 치고 던지는 동안만 아래 이름표를 보임 (공이 굴러갈 땐 가림)
    const on = ['set', 'wind', 'fly'].includes(G.ph) || (G.ph === 'call' && !G.fresh && G.said && G.said.cls !== 'hr'); if (was.on !== on) { was.on = on; cls(root, 'pitching', on); }
    for (const s of [0, 1]) if (was['p' + s] !== G.score[s]) { const up = was['p' + s] !== undefined && G.score[s] > was['p' + s]; was['p' + s] = G.score[s]; text(E.pt[s], String(G.score[s])); if (up) again(E.pt[s], 'pop'); }
    const key = [G.inn, G.half, G.outs, G.balls, G.strikes, G.bases.map(b => (b === null ? 0 : 1)).join(''), G.who, G.now, G.used[0], G.used[1], G.golden].join(); if (was.key === key) return; was.key = key;
    E.rows.forEach((el, s) => cls(el, 'on', s === G.bat)); const F = G.fld, B = G.bat;
    if (O.derby) for (const s of [0, 1]) E.balls[s].forEach((el, i) => { const d = G.stat[s].list[i], c = d ? d.k : s === B && i === G.used[s] ? 'now' : '', v = c + (i === O.each - 1 ? ' gold' : ''); if (el._c !== v) { el._c = v; el.className = v; } });
    else { text(E.inn, `${G.inn}회 ${G.half ? '말' : '초'}`); E.base.forEach((el, i) => cls(el, 'on', G.bases[i] !== null)); lamps(E.S, G.strikes); lamps(E.B, G.balls); lamps(E.O, G.outs); }
    person(E.batW, B, G); text(E.batE, O.derby ? (G.golden ? '황금 공! 점수 두 배' : `${G.used[B] + 1}번째 공`) : `${G.at[B] % G.sides[B].order.length + 1}번 타자`); cls(E.bat, 'gold', G.golden); text(E.batN, BB.nameOf(G.who, B));
    cls(E.pit, 'gone', O.derby); if (!O.derby) { person(E.pitW, F, G); text(E.pitE, '투수'); text(E.pitN, BB.nameOf(G.hurler, F)); }
  }
  const pop = (el, name, sec, t) => { if (!el) return; el.classList.add('on'); again(el, 'in'); off[name] = t + sec; };
  function call(s, sub, c, sec, t) { if (!E.call) return; text(E.callB, s); text(E.callI, sub || ''); E.call.className = 'bh-call ' + (c || ''); pop(E.call, 'call', sec, t); cls(E.big, 'on', false); off.big = 0; }
  function big(s, sub, c, sec, t) { if (!E.big) return; text(E.bigB, s); text(E.bigI, sub || ''); E.big.className = 'bh-big ' + (c || ''); pop(E.big, 'big', sec, t); cls(E.call, 'on', false); off.call = 0; }
  function pitch(name, kph, kind, t) { if (!E.pitch) return; text(E.pitchB, name); text(E.pitchI, `${kph}km/h`); E.pitch.style.color = KIND[kind] || '#fff'; pop(E.pitch, 'pitch', 2.2, t); }
  function timing(v, t) { if (!E.time) return; const a = clamp(v, -1.6, 1.6); E.mark.style.left = (50 + a / 1.6 * 48).toFixed(1) + '%'; E.time.className = 'bh-time ' + (Math.abs(a) < 0.27 ? 'best' : a < 0 ? 'early' : 'late'); pop(E.time, 'time', 1.5, t); }
  function keys(k, rows) { const el = E.keys && E.keys[k]; if (!el) return; const h = rows ? rows.map(([b, what]) => `<span><kbd>${b}</kbd> ${what}</span>`).join('') : ''; if (el._h === h) return; el._h = h; if (h) el.innerHTML = h; cls(el, 'on', !!h); }
  function gauge(v) { if (!E.gauge) return; const on = v !== null && v !== undefined; if (E.gauge._on !== on) { E.gauge._on = on; cls(E.gauge, 'on', on); } if (!on) return; const n = Math.round(clamp(v, 0, 1) * 50) / 50; if (E.gaugeI._n !== n) { E.gaugeI._n = n; E.gaugeI.style.transform = `scaleX(${n})`; cls(E.gauge, 'hot', n > 0.85); } }
  let toastT = 0; function toast(s, ms = 3500) { if (!toastEl) return; text(toastEl, s); toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl && toastEl.classList.remove('on'), ms); }
  const show = on => { const e = root || document.getElementById('ballHud'); if (e) e.classList.toggle('hidden', !on); };

  BB.hud = { start, update, call, big, pitch, timing, keys, gauge, toast, resize, show, KIND };
})();
