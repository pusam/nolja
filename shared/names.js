/* ============================================================
 * 놀자 가족 이름표 — P1 · P2 대신 부를 이름을 고르는 창 (홈 · 놀자컵에서 엶)
 *  - 자리(P1~P4)를 고르고 이름을 누르면 붙음. P1에 붙이면 저절로 P2 차례로. 다른 자리에 붙어 있던 이름을 고르면 두 자리가 서로 바뀜
 *  - 자주 쓰는 이름은 미리 적혀 있어서 TV에서도 글자를 안 침. 직접 적은 이름은 마지막 여섯 개까지 같이 나옴 (store 'nameList')
 *  - 붙인 이름은 이 기기에만 남고, 모든 게임의 이름표 · 결과 · 오늘의 대결 · 스티커에 나옴 (읽고 쓰는 것은 shared/store.js의 N.who)
 *
 *  open(다 고른 뒤 부를 것) · on() 열려 있나 · title() '아빠와 지우의 게임 클럽' · layer  couch.attach의 layers 맨 앞에 넣을 것
 * ============================================================ */
(function () {
  'use strict';
  const N = window.Nolja, who = N.who, S = N.store, COMMON = ['아빠', '엄마', '형', '누나', '오빠', '언니', '동생', '할머니', '할아버지', '삼촌', '이모', '친구'], MINE = 6;
  const box = document.createElement('dialog'); let seat = 0, after = null, writing = false; box.className = 'name-dialog'; box.setAttribute('aria-labelledby', 'nameTitle');
  box.innerHTML = `<p class="eyebrow">WHO'S PLAYING?</p><h2 id="nameTitle">가족 이름표</h2><p class="name-note">P1, P2 대신 이름으로 불러 줘요. 자리를 고르고 이름을 붙여요.</p>
    <div class="name-seats">${[0, 1, 2, 3].map(p => `<button type="button" class="name-seat s${p + 1}" data-seat="${p}"><small>P${p + 1}${p > 1 ? ' · 볼링' : ''}</small><b></b></button>`).join('')}</div>
    <div class="name-chips"></div>
    <form class="name-form"><input type="text" maxlength="8" autocomplete="off" spellcheck="false" placeholder="네 글자까지" aria-label="이름 직접 적기"><button type="submit">붙이기</button></form>
    <div class="name-foot"><button type="button" class="name-write">직접 적기</button><button type="button" class="name-peel">이 자리는 떼기</button><button type="button" class="name-done">다 됐어요</button></div>`;
  document.body.appendChild(box);
  const $ = s => box.querySelector(s), seats = Array.from(box.querySelectorAll('.name-seat')), chips = $('.name-chips'), form = $('.name-form'), input = $('.name-form input');

  const mine = () => { const v = S.get('nameList', null); return (Array.isArray(v) ? v : []).map(who.tidy).filter((s, i, l) => s && !COMMON.includes(s) && l.indexOf(s) === i).slice(0, MINE); };
  function fill() {   // 이름 단추: 미리 적힌 것 + 직접 적은 것
    chips.innerHTML = COMMON.concat(mine()).map(s => `<button type="button" class="name-chip" data-name="${s}">${s}<i></i></button>`).join('');
  }
  function draw() {
    const l = who.list();
    seats.forEach((e, p) => { e.classList.toggle('on', p === seat); e.classList.toggle('bare', !l[p]); e.setAttribute('aria-pressed', String(p === seat)); e.querySelector('b').textContent = l[p] || '이름표'; });
    for (const e of Array.from(chips.querySelectorAll('.name-chip'))) { const at = l.indexOf(e.dataset.name); e.className = `name-chip${at < 0 ? '' : ` at s${at + 1}`}${at === seat ? ' on' : ''}`; e.querySelector('i').textContent = at < 0 ? '' : `P${at + 1}`; e.toggleAttribute('data-first', at === seat); }
    $('.name-peel').disabled = !l[seat]; form.classList.toggle('open', writing); $('.name-write').classList.toggle('on', writing);
  }
  function choose(s) { who.set(seat, s); if (s && seat === 0 && !who.named(1)) seat = 1; draw(); }
  const write = on => { writing = on; draw(); if (on) { input.value = ''; input.focus(); } };

  box.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button'); if (!b) { if (e.target === box) box.close(); return; }   // 창 바깥을 누르면 닫힘
    if (b.dataset.seat) { seat = +b.dataset.seat; draw(); } else if (b.dataset.name) choose(b.dataset.name);
    else if (b.classList.contains('name-write')) write(!writing); else if (b.classList.contains('name-peel')) choose(''); else if (b.classList.contains('name-done')) box.close();
  });
  form.addEventListener('submit', e => {
    e.preventDefault(); const s = who.tidy(input.value); if (!s) { input.focus(); return; }
    if (!COMMON.includes(s)) { S.set('nameList', [s].concat(mine().filter(q => q !== s)).slice(0, MINE)); fill(); } choose(s); write(false); $('.name-write').focus();
  });
  input.addEventListener('click', () => input.focus());   // 패드로 눌렀을 때도
  input.addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); input.blur(); } });   // 리모컨으로 글자 칸에서 빠져나오게
  box.addEventListener('close', () => { writing = false; if (after) after(); });

  N.names = {
    open(fn) { after = fn || null; seat = who.named(0) && !who.named(1) ? 1 : 0; writing = false; fill(); draw(); box.showModal(); },
    on: () => !!box.open, layer: { el: box, on: () => !!box.open, dialog: true, first: '[data-first]' },
    title() { const [a, b] = who.list(); return a && b ? `${who.with(a, '과', '와')} ${b}의 게임 클럽` : a || b ? `${a || b}의 게임 클럽` : '우리 집 게임 클럽'; },
  };
})();
