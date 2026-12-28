/* ============================================================
 * 놀자컵 대회 화면 — 점수판 · 종목 일곱 · 시상식 (규칙과 저장은 shared/cup.js)
 *  - 시작 전: 규칙을 알려 주고, '시작하기'면 첫 종목부터, 종목을 고르면 그 종목부터
 *  - 도중: 지금 점수 · 치른 종목에는 이긴 사람 · 남은 종목은 진 사람이 골라서 엶
 *  - 일곱 종목을 마치면: 이긴 친구가 커지고 우승컵과 색종이
 *  - 얼굴 밑에는 그 자리에 앉은 컨트롤러 이름. 버튼을 누르면 그 얼굴이 통통 튀어서 누가 P1이고 누가 P2인지 앎. 'P1 ↔ P2'로 자리를 바꿈 (모든 게임에 같이 먹힘)
 *  얼굴은 테니스·카트에서 고른 친구 (shared/characters.js), 종목 그림은 스티커 그림 (shared/stickers.js)
 * ============================================================ */
(() => {
  'use strict';
  const { cup: CUP, stickers: STK, characters: CH, audio: A, couch, joycon, pads, prefs, store } = window.Nolja, $ = id => document.getElementById(id);
  const hall = document.querySelector('.cup-hall'), sides = [...document.querySelectorAll('.cup-side')], { who, names: TAGS } = window.Nolja, ARROW = ' <span aria-hidden="true">→</span>';
  // 우승컵: 받침 · 다리 · 손잡이 둘 · 몸통 · 반짝임 · 별
  const TROPHY = '<svg class="trophy" viewBox="0 0 120 130" aria-hidden="true" focusable="false"><path d="M36 112h48l5 14H31Z" fill="#7b5a2e"/><path d="M40 100h40l4 13H36Z" fill="#94703d"/><path d="M53 72h14l5 30H48Z" fill="#e0a21c"/><path d="M31 20H12c-1 26 9 38 27 40M89 20h19c1 26-9 38-27 40" fill="none" stroke="#e6ac26" stroke-width="8" stroke-linecap="round"/><path d="M28 8h64c1 40-7 68-32 70C35 76 27 48 28 8Z" fill="#ffcb3d"/><path d="M28 8h64l-1 11H29Z" fill="#ffe08a"/><path d="M38 24c0 20 4 34 11 42" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="6" stroke-linecap="round"/><path d="m62 25 5.3 10.7 11.8 1.7-8.500 8.300 2 11.800L62 52l-10.600 5.500 2-11.800-8.500-8.300 11.800-1.700Z" fill="#fff6d6" stroke="#e0a21c" stroke-width="2.5" stroke-linejoin="round"/></svg>';

  const faces = () => {   // 테니스·카트에서 마지막에 고른 두 친구
    const l = prefs().chars; sides.forEach((s, i) => { const k = Array.isArray(l) && Number.isInteger(l[i]) && CH.CHARS[l[i]] ? l[i] : i; CH.portrait(s.querySelector('canvas'), CH.CHARS[k]); });
  };
  function say(c, done, champ) {
    if (done) {
      const [p, q, t] = CUP.cups(true), sum = p + q + t > 1 ? `<br><small>지금까지 우승 ${TAG[0]} ${p}번 · ${TAG[1]} ${q}번${t ? ` · 함께 ${t}번` : ''}</small>` : '';
      return (champ < 0 ? '끝까지 똑같이 잘했어요. 우승컵도 함께 들어요!' : `일곱 종목 끝에 ${SUB[champ]} 우승컵을 들었어요!`) + sum;
    }
    if (!c || !c.list.length) return '둘이서 일곱 게임을 짧게 한 판씩!<br>이기면 1점 · 비기면 둘 다 1점<br><b>마지막 종목은 2점!</b>';
    const last = c.won[c.list[c.list.length - 1]], [a, b] = CUP.points(c), old = Date.now() - c.at > 6 * 3600000 ? '지난번에 하던 대회예요. ' : '', who = last < 0 ? '다음 종목은 같이 골라요' : `<b>${SUB[1 - last]}</b> 다음 종목을 골라요`;
    if (CUP.order(c).length > 1) return `${old}${who}`;
    const gap = Math.abs(a - b), lag = a < b ? 0 : 1;
    return `${old}마지막 종목은 <b>2점</b>! ${gap < CUP.LAST ? '여기서 이기는 사람이 우승이에요' : gap === CUP.LAST ? `${SUB[lag]} 이기면 함께 우승이에요` : '끝까지 신나게 놀아요'}`;
  }
  let TAG = [], SUB = [];
  function tags() { who.reload(); TAG = [who(0), who(1)]; SUB = [who(0, '이', '가'), who(1, '이', '가')]; who.paint(); $('btnSwap').textContent = `${TAG[0]} ↔ ${TAG[1]} 자리 바꾸기`; }   // 가족 이름표 (shared/names.js)
  function render() {
    tags();
    const c = CUP.read(), done = CUP.over(c), champ = done ? CUP.champ(c) : -1, [a, b] = CUP.points(c), left = CUP.order(c), n = c ? c.list.length : 0, first = CUP.of(left[0] || CUP.EVENTS[0].key);
    hall.className = `cup-hall${n ? ' on' : ''}${done ? ` over won${champ < 0 ? 2 : champ}` : ''}`; $('cupTitle').textContent = !done ? '놀자컵' : champ < 0 ? '함께 우승!' : `${TAG[champ]} 우승!`;
    $('cupScore').innerHTML = n ? `<b class="b1">${a}</b><i>:</i><b class="b2">${b}</b>` : TROPHY; $('cupScore').setAttribute('aria-label', n ? `${TAG[0]} ${a}점, ${TAG[1]} ${b}점` : ''); $('cupSay').innerHTML = say(c, done, champ);
    sides.forEach((s, i) => { s.classList.toggle('win', done && champ !== 1 - i); const t = s.querySelector('.trophy'); if (t) t.remove(); if (done && champ !== 1 - i) s.querySelector('.cup-pic').insertAdjacentHTML('beforeend', TROPHY); });
    $('cupEvents').innerHTML = CUP.EVENTS.map(e => {
      const at = c ? c.list.indexOf(e.key) : -1, w = at < 0 ? null : c.won[e.key], art = `<span class="ev-art">${STK.svg(e.icon, true)}</span><h2>${e.name}</h2><p>${e.rule}</p>`, two = left.length === 1;
      if (at >= 0) return `<div class="ev ${e.key} done w${w < 0 ? 2 : w}" role="group" aria-label="${e.name}, ${w < 0 ? '비겼어요' : `${SUB[w]} 이겼어요`}">${art}<em>${w < 0 ? '비겼어요' : `${TAG[w]} 승!`}</em></div>`;
      return `<a class="ev ${e.key}${two ? ' final' : ''}" href="${CUP.href(e.key)}"${n && e === first ? ' data-first' : ''}>${art}<em>${two ? '2점 종목!' : n ? '고르기' : `${CUP.EVENTS.indexOf(e) + 1}번째`}</em></a>`;
    }).join('');
    const go = $('btnGo'); go.href = CUP.href(first.key); go.innerHTML = (done ? '한 번 더 겨루기' : n ? `${left.length > 1 ? '다음' : '마지막'} 종목 · ${first.name}` : `시작하기 · ${first.name}부터`) + ARROW; go.toggleAttribute('data-first', !n || done);
    const re = $('btnReset'); re.textContent = done ? '첫 종목 고르기' : '처음부터 다시'; re.classList.toggle('gone', !n); re.classList.remove('sure'); clearTimeout(sureT);
    return { done, champ };
  }

  // 시작 전이거나 끝난 뒤에 누르면 새 대회부터 (주소가 바뀌기 전에 적음)
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a.ev, #btnGo'); if (!a) return; const c = CUP.read(); if (!c || CUP.over(c)) CUP.start(); });
  let sureT = 0;
  $('btnReset').onclick = () => {   // 도중이면 한 번 더 물어봄
    const re = $('btnReset'); if (!CUP.over(CUP.read()) && !re.classList.contains('sure')) { re.classList.add('sure'); re.textContent = '정말요? 한 번 더 누르면 처음부터'; clearTimeout(sureT); sureT = setTimeout(() => { re.classList.remove('sure'); re.textContent = '처음부터 다시'; }, 4500); return; }
    CUP.drop(); render(); party(false); hint();
  };

  // ---------- 누가 어느 자리인가 ----------
  const seated = i => [...joycon.list.filter(j => j.ok && j.player === i), ...pads.live().filter(p => p.player === i)], names = sides.map(s => s.querySelector('small')), last = [Infinity, Infinity], held = [true, true], hopAt = [0, 0];
  function seats() {   // 하나라도 켜져 있을 때만: 이름 · 빈자리면 키보드(PC)나 켜는 법(TV)
    const l = [0, 1].map(seated), any = l[0].length + l[1].length > 0; names.forEach((e, i) => { e.textContent = !any ? '' : l[i].map(x => x.name).join(' · ') || (pads.tv ? '버튼을 한 번 눌러요' : '키보드'); }); $('btnSwap').classList.toggle('gone', !any);
  }
  const hop = i => { const s = sides[i]; s.classList.remove('hi'); void s.offsetWidth; s.classList.add('hi'); };   // 하던 것을 끊고 처음부터 다시 튐
  setInterval(() => {   // 방금 누른 사람의 얼굴이 튐
    const now = Date.now(); for (const i of [0, 1]) {
      const t = pads.usedAt(i), h = joycon.list.some(j => j.ok && j.player === i && !!j.hold), hit = t > last[i] || (h && !held[i]); last[i] = t; held[i] = h; if (hit && now - hopAt[i] > 300) { hopAt[i] = now; hop(i); }
    }
  }, 80);
  $('btnSwap').onclick = () => { joycon.swapped = !joycon.swapped; store.set('swapped', joycon.swapped); joycon.assign(); seats(); hop(0); hop(1); };

  // ---------- 시상식: 색종이와 축하 음악 ----------
  const paper = $('cupConfetti'), COLORS = ['#3688ff', '#fb729b', '#ffcb3d', '#7ad3a4', '#9b84e6', '#ff9d5c'], still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); let sing = 0;
  function party(on) {
    clearInterval(sing); paper.innerHTML = ''; if (!on) return;
    if (!still) { const r = (a, b) => (a + Math.random() * (b - a)).toFixed(2); paper.innerHTML = Array.from({ length: 46 }, (_, i) => `<i style="left:${r(0, 100)}%;background:${COLORS[i % COLORS.length]};width:${r(7, 13)}px;height:${r(10, 20)}px;animation-duration:${r(3.2, 6)}s;animation-delay:-${r(0, 6)}s"></i>`).join(''); }
    // 소리는 누가 이 페이지를 한 번 눌러야 나는 브라우저가 있어서, 날 때까지 잠깐씩 살핌
    A.init(); const t0 = Date.now(); sing = setInterval(() => { if (A.live()) { A.jingle(true); A.cheer(2.4); } else if (Date.now() - t0 < 30000) return; clearInterval(sing); }, 200);
  }
  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => A.init());
  window.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.altKey || e.ctrlKey || e.metaKey || TAGS.on() || e.target.closest('a, button')) return; e.preventDefault(); $('btnGo').click(); });
  window.addEventListener('pageshow', e => { if (e.persisted) party(render().done); });   // 뒤로 가기로 되살아난 화면은 옛날 점수라서 새로 읽음

  $('btnNames').onclick = () => TAGS.open(render); faces(); const now = render();
  couch.attach({ pads: true, skip: '.brand', audio: A, tick: () => { A.init(); A.tick(); }, layers: [TAGS.layer, { el: document.querySelector('.cup'), on: () => true, first: '[data-first]', auto: true, home: '#btnHome' }] });
  const hint = () => {
    const held = pads.live().length || joycon.list.some(j => j.ok), c = CUP.read(), over = CUP.over(c), out = [];
    if (!over) out.push(`${held ? '스틱으로' : pads.tv ? '리모컨 방향키로' : '방향키나 마우스로'} 종목을 골라요`); if (held) out.push('‘뒤로’ 버튼을 두 번 누르면 놀자 라운지'); if (!c || !c.list.length) out.push('일곱 종목을 다 하면 20분 남짓 걸려요'); $('cupHint').textContent = out.join(' · ');
  };
  const both = () => { hint(); seats(); }; both(); joycon.on('change', both); pads.on('change', both);
  joycon.start(); party(now.done);
  window.Nolja.ready = true;   // 끝까지 돌았음 (shared/load.js)
})();
