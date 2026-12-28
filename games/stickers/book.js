/* ============================================================
 * 놀자 스티커북 — 일곱 게임에서 모은 스티커를 한눈에 (게임마다 한 줄, 열 장)
 *  - 위쪽: 오늘의 도전(누르면 그 게임으로)과 이번 주에 받은 도장
 *  - 아직 못 받은 것은 회색 그림자. 고르면(스틱 · 방향키 · 마우스) 아래 칸에 어떻게 받는지 나옴
 *  - 지난번에 본 뒤로 새로 받은 것에는 '새로!'
 *  스티커 목록과 그림, 받은 기록은 shared/stickers.js
 * ============================================================ */
(() => {
  'use strict';
  const { stickers: STK, couch, joycon, pads } = window.Nolja, $ = id => document.getElementById(id), WHO = q => (q[1] < 0 ? '' : `${q[2] ? window.Nolja.who.with(q[2], '이', '가') : ['P1이', 'P2가', 'P3이', 'P4가'][q[1]]} `);
  const mine = STK.got(), fresh = new Set(STK.fresh()), count = Object.keys(mine).length, all = STK.total; STK.seen();

  const day = ms => { const d = new Date(ms); return `${d.getMonth() + 1}월 ${d.getDate()}일`; }, of = id => STK.LIST.find(s => s.id === id), gameOf = id => STK.GAMES.find(g => g.key === id[0]).name;
  $('bookCount').textContent = `${count} / ${all}`; $('bookBar').style.width = `${count / all * 100}%`; document.querySelector('.book').classList.toggle('full', count === all);
  // 다음에 받을 만한 것: 아직 없는 것 가운데 쉬운 것부터, 적게 모은 게임 것을 먼저
  const have = key => STK.GAMES.find(g => g.key === key).list.filter(s => mine[s.id]).length, next = STK.LIST.filter(s => !mine[s.id]).sort((a, b) => a.shape - b.shape || have(a.id[0]) - have(b.id[0]))[0];
  // 오늘의 도전과 이번 주 도장
  const goal = STK.today(), run = STK.streak(), today = $('bookToday'), week = STK.week(), stamps = week.filter(d => d.done).length;
  today.href = `../${goal.game.folder}/index.html`; today.classList.toggle('done', goal.done);
  today.innerHTML = `<span class="book-goal">${goal.done ? STK.stamp() : STK.svg(goal.id)}</span><span><small>${goal.done ? '오늘의 도전 성공!' : '오늘의 도전'} · ${goal.game.name}</small><b>${goal.text}</b></span><em>${goal.done ? (run > 1 ? `${run}일째 이어서!` : '도장 쾅!') : goal.need > 1 ? `${goal.have} / ${goal.need}` : '하러 가기 →'}</em>`;
  $('bookWeek').innerHTML = week.map(d => `<span class="${d.today ? 'today' : ''}${d.done ? ' done' : ''}${d.later ? ' later' : ''}"><small>${d.name}</small><i>${d.done ? STK.stamp() : ''}</i></span>`).join(''); $('bookWeek').setAttribute('aria-label', `이번 주에 받은 도장 ${stamps}개`);

  $('bookRows').innerHTML = STK.GAMES.map(g => {
    const n = have(g.key); return `<section class="book-row ${g.folder}${n === g.list.length ? ' done' : ''}" aria-label="${g.name}"><h2>${g.name}<small>${n === g.list.length ? '다 모았어요!' : `${n} / ${g.list.length}`}</small></h2><div class="book-slots">${g.list.map(s => { const on = !!mine[s.id]; return `<button type="button" class="slot${on ? ' got' : ''}${fresh.has(s.id) ? ' new' : ''}" data-id="${s.id}" aria-label="${s.name}. ${s.how}. ${on ? '받았어요' : '아직 못 받았어요'}">${STK.svg(s.id, on)}</button>`; }).join('')}</div></section>`;
  }).join('');

  const slots = [...document.querySelectorAll('.slot')], info = $('bookInfo'); let shown = '';
  function show(id) {
    if (id === shown) return; shown = id; const s = of(id), q = mine[id]; for (const el of slots) el.classList.toggle('on', el.dataset.id === id);
    info.innerHTML = `<span class="book-art">${STK.svg(id, !!q)}</span><div><b>${s.name}</b><p>${s.how}</p></div><em>${q ? `${WHO(q)}${day(q[0])}에 받았어요` : gameOf(id) + '에서'}</em>`; info.classList.toggle('got', !!q);
  }
  for (const el of slots) { el.addEventListener('focus', () => show(el.dataset.id)); el.addEventListener('mouseenter', () => show(el.dataset.id)); el.addEventListener('click', () => { show(el.dataset.id); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }); }
  const first = fresh.size ? STK.LIST.find(s => fresh.has(s.id)) : next || STK.LIST[0]; slots.find(el => el.dataset.id === first.id).dataset.first = ''; show(first.id);   // 새로 받은 것 · 다음에 받을 것부터

  couch.attach({ pads: true, skip: '.brand', layers: [{ el: document.querySelector('.book'), on: () => true, first: '[data-first]', auto: true, home: '#btnHome' }] });
  const hint = () => { const held = pads.live().length || joycon.list.some(j => j.ok); $('bookHint').textContent = `${next ? '' : '와, 일흔 장을 다 모았어요! 이제 놀자 박사예요. '}${held ? '스틱으로' : pads.tv ? '리모컨 방향키로' : '방향키나 마우스로'} 골라 보면 어떻게 받는지 나와요${held ? ' · ‘뒤로’ 버튼을 두 번 누르면 놀자 라운지' : ''}`; };
  hint(); joycon.on('change', hint); pads.on('change', hint);
  joycon.start();
  window.Nolja.ready = true;   // 끝까지 돌았음 (shared/load.js)
})();
