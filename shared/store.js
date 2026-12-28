/* ============================================================
 * 놀자 공용 저장소 — 브라우저(localStorage)에 설정을 저장
 *
 * 모든 게임이 같은 키를 쓰면 설정이 이어진다.
 *   chars        [P1, P2] 캐릭터 번호 (shared/characters.js의 CHARS 순서)
 *   sensitivity  조이콘 스윙 감도 (0.6 ~ 1.6, 기본 1)
 *   latencyMs    화면·블루투스 지연 보정 (ms, 기본 50)
 *   quality      그래픽 단계 auto · high · mid · low · lowest · 2d
 *   swapped      조이콘 P1 ↔ P2 바꿈 여부
 *   sound        소리 크기 { music, sfx, crowd } (0~1, shared/audio.js)
 *   versus       오늘 둘의 대결 { day, wins: { 게임: [P1이 이긴 판, P2가 이긴 판] } }
 *   cup · cups   놀자컵 진행 상황 · 우승 횟수 (shared/cup.js)
 *   stickers · stickersSeen · daily   모은 스티커 · 스티커북을 본 때 · 오늘의 도전과 도장 (shared/stickers.js)
 * 게임 전용 설정은 '게임이름.키' 형식으로 저장 (예: tennis.mode)
 * ============================================================ */
(function () {
  'use strict';
  const N = window.Nolja = window.Nolja || {};
  const PREFIX = 'nolja.', held = new Set();   // held: 이 페이지에선 저장하지 않을 것

  N.store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(PREFIX + key);
        return v === null ? fallback : JSON.parse(v);
      } catch (e) { return fallback; }
    },
    set(key, value) {
      if (held.has(key)) return;
      try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch (e) { /* 저장이 막힌 환경은 무시 */ }
    },
    hold(key) { held.add(key); },   // 놀자컵의 짧은 규칙이 평소 설정을 덮어쓰지 않게
    // 컨트롤러 이름 → 마지막에 앉은 자리 (joycon.js · pads.js). 페이지가 바뀌면 컨트롤러가 깨어나는 차례대로 앉게 되어, 놀자컵에서 다음 종목으로 넘어갈 때 P1과 P2가 뒤바뀔 수 있음
    //  → 이 탭에만 적어 두고 다음 페이지가 이어받음. 30분 넘게 쉬었으면 처음부터. 돌려주는 값: [기억, 바뀌었으면 적는 함수]
    seats(name) {
      const key = PREFIX + 'seats.' + name, kept = () => {
        const out = {}; try { const v = JSON.parse(sessionStorage.getItem(key)); if (v && v.map && Math.abs(Date.now() - v.at) < 30 * 60000) for (const k of Object.keys(v.map)) if (v.map[k] === 0 || v.map[k] === 1) out[k] = v.map[k]; } catch (e) { /* 저장이 막힌 환경 */ } return out;
      }, memo = kept(); let was = '{}';
      const keep = again => { const s = JSON.stringify(memo); if (s === was && !again) return; was = s; try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), map: Object.assign(kept(), memo) })); } catch (e) { /* 저장이 막힌 환경 */ } };   // kept(): 이 페이지가 모르는 컨트롤러는 그대로 둠
      if (window.addEventListener) window.addEventListener('pagehide', () => keep(true));   // 한 게임을 오래 했어도 떠날 때부터 30분
      return [memo, keep];
    },
  };

  // 공용 설정 읽기 (값이 이상하면 기본값으로)
  N.prefs = function () {
    const S = N.store;
    const p = {
      chars: S.get('chars', [0, 1]),
      sensitivity: +S.get('sensitivity', 1),
      latencyMs: +S.get('latencyMs', 50),
      quality: S.get('quality', 'auto'),
    };
    if (!['auto', 'high', 'mid', 'low', 'lowest', '2d'].includes(p.quality)) p.quality = 'auto';
    if (!(p.sensitivity >= 0.6 && p.sensitivity <= 1.6)) p.sensitivity = 1;
    if (!(p.latencyMs >= 0 && p.latencyMs <= 200)) p.latencyMs = 50;
    return p;
  };

  // 오늘 둘이 몇 판씩 이겼나: 두 사람이 붙은 판이 끝날 때 한 번 부르면 결과 화면에 넣을 한 줄을 돌려줌. winner 0 = P1 · 1 = P2 · -1 = 비김
  //  밤늦게 놀다 자정을 넘겨도 이어지게 새벽 5시에 새로 셈
  let today = null;   // 저장이 막힌 브라우저에서도 페이지를 떠날 때까지는 셈
  N.versus = function (game, winner) {
    const w = N.versus.wins(game);
    if (winner === 0 || winner === 1) w[winner]++;
    today.wins[game] = w; N.store.set('versus', today); const cup = N.cup && N.cup.line(game, winner); if (cup) return cup;   // 놀자컵으로 치른 판이면 놀자컵 점수를
    return `<p class="versus">오늘 둘의 대결 <span class="badge b1">P1</span> <b>${w[0]} : ${w[1]}</b> <span class="badge b2">P2</span></p>`;
  };
  // 오늘 그 게임에서 [P1, P2]가 이긴 판 수. 세지 않고 읽기만 함 (홈 화면이 씀)
  N.versus.wins = function (game) {
    const day = new Date(Date.now() - 5 * 3600000).toDateString(), kept = N.store.get('versus', today);
    today = kept && kept.day === day && kept.wins && typeof kept.wins === 'object' ? kept : { day, wins: {} };
    return [0, 1].map(i => Math.max(0, Math.floor((today.wins[game] || [])[i]) || 0));
  };
})();
