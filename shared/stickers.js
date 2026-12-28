/* ============================================================
 * 놀자 스티커북 — 게임을 하다 재미있는 일을 해내면 스티커를 한 장씩 모음 (일곱 게임 × 열 장) · 날마다 하나씩 '오늘의 도전'
 *  - 게임: N.stickers.give('t-ace', 0)   처음 해낸 것이면 저장하고 화면에 알림(그림 + 소리). 두 번째부터는 스티커는 그대로고 '오늘의 도전'만 셈 → 해낼 때마다 한 번씩 부름. 새로 받았으면 true
 *      who 0~3 = P1~P4 · -1 = 혼자이거나 함께(누구인지 안 가림). 컴퓨터가 한 일이나 시범 경기에서는 부르지 않음
 *  - got() 모은 것 { 번호: [받은 때(ms), 누구] } · fresh() 스티커북을 닫은 뒤에 새로 받은 것의 번호들 · seen() 다 봤다고 적어 둠
 *  - look(알릴까, 누구) 적힌 기록(트로피·최고 기록)으로 해낸 것이 분명한 스티커를 챙겨 줌. 돌려주는 값: 새로 챙긴 수
 *      이 파일이 실릴 때 조용히 한 번(스티커북이 생기기 전부터 놀던 사람 것), 게임은 기록을 적은 바로 뒤에 알리면서 부름
 *  - 오늘의 도전: 날짜마다 정해진 일 하나(GOALS)를 그날 안에 정해진 만큼 해내면 도장. today() 오늘 것 { id, game, need, text, day, have, done } · week() 이번 주 이레 · streak() 며칠째 이어서 · stamp() 도장 그림
 *      그 게임을 열면 무엇인지 한 번 알려 주고, 해낼 때마다 give()가 셈. 첫 화면은 그 게임 카드에 쪽지를 붙임
 *  - 스티커북(games/stickers): GAMES를 그대로 늘어놓고 svg(번호, 받았나)로 그림
 *  - 저장: 'stickers' got()의 모양 그대로 · 'stickersSeen' 스티커북을 마지막으로 본 때 (그 뒤에 받은 것은 '새로!') · 'daily' { d 날짜, g 그날의 스티커 번호, n 몇 번 해냈나, ok 도장 받은 날들 }
 *  - 그림은 모두 여기서 만든 것: 모양(둥근 것 쉬움 · 꽃 보통 · 별 어려움) 위에 무늬 하나
 * ============================================================ */
(function () {
  'use strict';
  const N = window.Nolja = window.Nolja || {}, S = N.store;

  // ---------- 무늬를 그리는 도구 (모두 100 × 100 안에) ----------
  const f1 = v => Math.round(v * 10) / 10;
  const path = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`, line = (d, color, w = 4, more = '') => path(d, 'none', `stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}`);
  const dot = (x, y, r, fill, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${more}/>`, box = (x, y, w, h, r, fill, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${more}/>`;
  const at = (x, y, s, deg, art) => `<g transform="translate(${x} ${y}) rotate(${deg}) scale(${s}) translate(-50 -50)">${art}</g>`;   // 무늬를 (x, y)에 s배로, deg도 돌려서
  const spikes = (cx, cy, R, r, n, turn = -90) => { let d = ''; for (let i = 0; i < n * 2; i++) { const a = (turn + i * 180 / n) * Math.PI / 180, q = i % 2 ? r : R; d += `${i ? 'L' : 'M'}${f1(cx + Math.cos(a) * q)} ${f1(cy + Math.sin(a) * q)}`; } return d + 'Z'; };
  const petals = (R, n) => { let d = ''; const a = i => (i / n) * Math.PI * 2 - Math.PI / 2, r = R * Math.sin(Math.PI / n) * 1.12; for (let i = 0; i <= n; i++) { const x = f1(50 + Math.cos(a(i)) * R), y = f1(50 + Math.sin(a(i)) * R); d += i ? `A${f1(r)} ${f1(r)} 0 0 1 ${x} ${y}` : `M${x} ${y}`; } return d + 'Z'; };
  const word = (t, y, size, fill = '#fff', more = '') => `<text x="50" y="${y}" text-anchor="middle" font-family="Arial Black, Pretendard, Noto Sans KR, sans-serif" font-weight="900" font-size="${size}" fill="${fill}" ${more}>${t}</text>`;
  const spark = (x, y, r, fill = '#fff') => path(spikes(x, y, r, r * 0.34, 4), fill);

  // ---------- 무늬 ----------
  const star = (x, y, r, fill) => path(spikes(x, y, r, r * 0.5, 5), fill, `stroke="${fill}" stroke-width="${f1(r * 0.2)}" stroke-linejoin="round"`);
  const face = (x, y, r, fill, ear) => (ear || '') + dot(x, y, r, fill) + dot(f1(x - r * 0.36), f1(y - r * 0.08), f1(r * 0.13), '#2b2340') + dot(f1(x + r * 0.36), f1(y - r * 0.08), f1(r * 0.13), '#2b2340') + line(`M${f1(x - r * 0.26)} ${f1(y + r * 0.26)}q${f1(r * 0.26)} ${f1(r * 0.3)} ${f1(r * 0.52)} 0`, '#2b2340', f1(r * 0.13));
  const G = {
    ball: dot(50, 50, 24, '#dcee45') + line('M32 34q13 16 0 32M68 34q-13 16 0 32', '#fff', 4.5) + path('M38 33a20 20 0 0 1 14-5', 'none', 'stroke="#fff" stroke-opacity=".6" stroke-width="4" stroke-linecap="round"'),
    racket: line('M50 60v24', '#ffcf5c', 8) + `<ellipse cx="50" cy="40" rx="18" ry="22" fill="#fff" fill-opacity=".25"/>` + line('M42 21v38M50 18v44M58 21v38M33 32h34M32 40h36M33 48h34', '#fff', 1.8) + `<ellipse cx="50" cy="40" rx="18" ry="22" fill="none" stroke="#ff6f7d" stroke-width="5.5"/>`,
    bolt: path('M58 16 30 55h16l-6 29 31-42H53z', '#ffe14d', 'stroke="#fff" stroke-width="4" stroke-linejoin="round"'),
    flame: path('M51 14c3 14 21 21 21 42a22 22 0 0 1-44 0c0-10 5-15 9-23 3 4 5 7 6 11 5-8 8-17 8-30z', '#ff7a3d') + path('M51 44c2 7 11 10 11 19a11.500 11.500 0 0 1-23 0c0-7 8-10 12-19z', '#ffe27a'),
    heart: path('M50 77 26 53a14.500 14.500 0 0 1 20-21l4 4 4-4a14.500 14.500 0 0 1 20 21z', '#ff6b8f') + path('M33 40a8 8 0 0 1 8-4', 'none', 'stroke="#fff" stroke-opacity=".8" stroke-width="4" stroke-linecap="round"'),
    crown: path('M26 65 21 34l15 12 14-21 14 21 15-12-5 31z', '#ffd54a', 'stroke="#ffd54a" stroke-width="3" stroke-linejoin="round"') + box(26, 67, 48, 8, 3, '#ffab2e') + dot(21, 32, 4, '#fff') + dot(50, 22, 4.5, '#fff') + dot(79, 32, 4, '#fff') + dot(50, 55, 4.5, '#ff5f7e') + dot(36, 57, 3.2, '#58c7ff') + dot(64, 57, 3.2, '#58c7ff'),
    cup: line('M34 30H23c0 12 6 17 14 17M66 30h11c0 12-6 17-14 17', '#ffd54a', 5) + path('M33 22h34v18a17 17 0 0 1-34 0z', '#ffd54a') + path('M46 55h8v11h-8z', '#efa92a') + box(35, 65, 30, 9, 3, '#9a5a2c') + path('M39 26v14a11 11 0 0 0 3 8', 'none', 'stroke="#fff" stroke-opacity=".85" stroke-width="4" stroke-linecap="round"'),
    medal: path('M34 14h13l8 26H44zM66 14H53l-8 26h11z', '#ff6374') + dot(50, 57, 21, '#ffd54a') + dot(50, 57, 15.5, '#ffbf2f') + word('1', 66, 25),
    rocket: path('M44 72q6 18 12 0z', '#ffd54a', 'stroke="#ff7a3d" stroke-width="5" stroke-linejoin="round"') + path('M38 50 26 64l1 9 13-5zM62 50l12 14-1 9-13-5z', '#ff5f7e') + path('M50 13c12 10 16 26 12 55H38c-4-29 0-45 12-55z', '#fff') + path('M50 13c5 4 9 10 11 17H39c2-7 6-13 11-17z', '#ff5f7e') + dot(50, 43, 7, '#58c7ff', 'stroke="#3b4c8f" stroke-width="3"'),
    target: dot(50, 50, 26, '#fff') + dot(50, 50, 19.500, '#ff5f6e') + dot(50, 50, 13, '#fff') + dot(50, 50, 6.500, '#ff5f6e') + line('M52 48 77 23', '#5b3a20', 4.500) + path('M71 29V17l12-6v10l10 1-8 10H72z', '#ffd54a'),
    map: path('M22 32l18-7v44l-18 7z', '#fff4d6') + path('M40 25l20 7v44l-20-7z', '#ffe3a3') + path('M60 32l18-7v44l-18 7z', '#fff4d6') + line('M28 62c6-14 14-4 20-14s10-8 20-6', '#ff6374', 4, 'stroke-dasharray="1 8"') + path('M70 20a9 9 0 0 1 9 9c0 7-9 15-9 15s-9-8-9-15a9 9 0 0 1 9-9z', '#ff5f6e') + dot(70, 29, 3.500, '#fff'),
    globe: dot(50, 55, 24, '#4fb6ff') + path('M33 45c5-8 15-8 18-4s-4 7-3 11-6 6-9 3-8-4-6-10zM56 60c6-3 13-1 13 4s-7 10-12 9-6-10-1-13z', '#7fd66b') + line('M50 31V12', '#8b5a2b', 4) + path('M51 12h20l-5 6 5 6H51z', '#ff5f6e'),
    pin: path('M43 20c-1-8 2-13 7-13s8 5 7 13l-2 14c-1 9 11 22 11 35 0 14-6 22-16 22s-16-8-16-22c0-13 12-26 11-35z', '#fffaf0') + line('M45 32h10M45 39h10', '#ff5f6e', 4.500),
    strike: line('M31 31 69 69M69 31 31 69', '#fff', 13),
    neonCar: path('M16 62c0-8 5-11 13-13l13-11c4-3 8-4 14-4h8c6 0 10 3 14 9l3 5c5 1 8 5 8 11v5H16z', '#ff3fa4') + path('M45 41c2-2 5-3 9-3h1v10H37zM59 38h5c4 0 7 2 9 6l2 4H59z', '#8ef4ff') + dot(32, 65, 8.500, '#1a1033', 'stroke="#fff" stroke-width="3.500"') + dot(72, 65, 8.500, '#1a1033', 'stroke="#fff" stroke-width="3.500"') + line('M22 78h58', '#46f0ff', 3.500),
    skid: line('M20 74c2-30 20-48 50-50M35 80c2-24 16-38 42-40', '#fff', 6, 'stroke-dasharray="9 7"') + star(70, 66, 10, '#ffe14d') + spark(28, 34, 9, '#8ef4ff'),
    bottle: box(38, 33, 24, 44, 8, '#36c9ff') + box(43, 21, 14, 10, 3, '#fff') + box(38, 45, 24, 15, 0, '#fff') + path('M52 46 43 55h6l-2 8 10-10h-6z', '#ff3fa4') + line('M43 38v3', '#fff', 3) + line('M57 24c8-3 10 2 16-3', '#8ef4ff', 4),
    night: box(20, 44, 15, 34, 1, '#7a4bff') + box(37, 30, 16, 48, 1, '#ff3fa4') + box(55, 39, 12, 39, 1, '#36c9ff') + box(69, 50, 12, 28, 1, '#7a4bff') + [[24, 50], [30, 50], [24, 58], [30, 66], [41, 36], [48, 36], [41, 45], [48, 54], [41, 63], [59, 45], [59, 54], [63, 63], [73, 56], [77, 64]].map(([x, y]) => box(x, y, 3, 4, 0.500, '#ffe88a')).join('') + path('M70 16a10 10 0 1 0 10 13 8 8 0 0 1-10-13z', '#ffe88a'),
    stitch: dot(50, 50, 24, '#fff') + line('M33 33q14 17 0 34M67 33q-14 17 0 34', '#e8455a', 3) + line('M35 40l6-3M38 48h6M37 56l6 3M65 40l-6-3M62 48h-6M63 56l-6 3', '#e8455a', 2.500),
    bat: `<g transform="rotate(45 50 50)">${path('M46 88V58c0-9-6-17-6-34a10 10 0 0 1 20 0c0 17-6 25-6 34v30z', '#e9b271') + box(44, 84, 12, 6, 3, '#a8652f') + line('M46.500 26c0 12 2 18 3 24', '#fff', 3, 'stroke-opacity=".6"')}</g>`,
    moon: dot(50, 50, 27, '#ffe88a') + dot(41, 42, 5, '#f5cf5c') + dot(60, 58, 6.500, '#f5cf5c') + dot(45, 63, 3.500, '#f5cf5c') + dot(61, 38, 3, '#f5cf5c'),
    bases: line('M50 24 76 50 50 76 24 50z', '#fff', 4) + [[50, 24], [76, 50], [24, 50]].map(([x, y]) => `<rect x="${x - 7.500}" y="${y - 7.500}" width="15" height="15" rx="2.500" fill="#ffe14d" stroke="#fff" stroke-width="2.500" transform="rotate(45 ${x} ${y})"/>`).join('') + path('M43 70h14v7l-7 6-7-6z', '#fff'),
    fire: [0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => { const c = ['#ffe14d', '#ff7ab8', '#8ef4ff', '#b7f27a'][i % 4], q = a * Math.PI / 180, x = Math.cos(q), y = Math.sin(q); return line(`M${f1(50 + x * 10)} ${f1(50 + y * 10)}L${f1(50 + x * 21)} ${f1(50 + y * 21)}`, c, 5) + dot(f1(50 + x * 30), f1(50 + y * 30), 3.600, c); }).join('') + star(50, 50, 6, '#fff'),
    flags: line('M31 84 44 26M69 84 56 26', '#fff', 5) + path('M44 25c-8-6-15 3-25-2l3 20c9 5 16-3 25 2z', '#3f8cf0', 'stroke="#fff" stroke-width="2.500" stroke-linejoin="round"') + path('M56 25c8-6 15 3 25-2l-3 20c-9 5-16-3-25 2z', '#fff', 'stroke="#ff6374" stroke-width="2.500" stroke-linejoin="round"') + star(33, 34, 5, '#fff') + star(67, 34, 5, '#ff6374'),
    hurdle: line('M31 80V48M69 80V48M23 80h16M61 80h16', '#fff', 5) + box(24, 42, 52, 13, 3, '#fff') + [28, 42, 56].map(x => path(`M${x} 42h8l-4 13h-8z`, '#ff5f6e')).join('') + line('M22 38C32 14 62 12 75 29M75 29l1-10M75 29l-10-2', '#ffe14d', 4.500),
    tug: line('M16 58c12-6 22 5 34-1s22-5 34 1', '#e8c48b', 9) + line('M20 57l5 3M30 57l5 3M40 58l5 2M56 56l5 3M66 55l5 3M76 56l5 2', '#b98a4d', 2.500) + path('M44 48h12l-1 17 7 14-12-6-12 6 7-14z', '#ff5f6e', 'stroke="#fff" stroke-width="2.500" stroke-linejoin="round"') + line('M36 36H20l7-7M20 36l7 7M64 36h16l-7-7M80 36l-7 7', '#fff', 5),
    gourd: path('M49 30A25 25 0 0 0 20 58c10 2 21-4 26-13z', '#ff8fb0', 'stroke="#fff" stroke-width="2.500" stroke-linejoin="round"') + path('M51 30a25 25 0 0 1 29 28c-10 2-21-4-26-13z', '#7cc4ff', 'stroke="#fff" stroke-width="2.500" stroke-linejoin="round"') + line('M50 14v15', '#fff', 3.500) + box(44, 43, 12, 31, 1.500, '#fff') + line('M47.500 50h5M47.500 57h5M47.500 64h5', '#ff6374', 2.500) + [[33, 68, '#ffe14d'], [67, 70, '#b7f27a'], [28, 80, '#8ef4ff'], [73, 82, '#ffe14d'], [39, 80, '#ff8fb0'], [61, 80, '#fff'], [66, 60, '#ff8fb0'], [35, 58, '#b7f27a']].map(([x, y, c], i) => `<rect x="${x - 2.500}" y="${y - 2.500}" width="5" height="5" rx="1" fill="${c}" transform="rotate(${i * 37} ${x} ${y})"/>`).join(''),
    rope: line('M25 38C16 96 84 96 75 38', '#fff', 5) + line('M27 20 25 38M73 20 75 38', '#ffcf5c', 9.5) + line('M27 24 26.4 29M73 24 73.6 29', '#e08a1e', 9.5),
    spoon: line('M22 78 52 48', '#fff', 7) + `<ellipse cx="62" cy="40" rx="19" ry="14" fill="#e9edf5" stroke="#fff" stroke-width="3" transform="rotate(-45 62 40)"/>` + dot(60, 32, 14, '#ffd54a') + path('M52 28a10 10 0 0 1 8-6', 'none', 'stroke="#fff" stroke-width="3.500" stroke-linecap="round"') + line('M77 23l5-5M80 34h7M69 17l1-7', '#ffe14d', 3.500),
    baton: `<g transform="rotate(-38 50 50)">${box(18, 42, 64, 16, 8, '#ff5f6e')}${box(30, 42, 7, 16, 0, '#fff')}${box(63, 42, 7, 16, 0, '#fff')}${line('M25 46h48', '#fff', 2.500, 'stroke-opacity=".6"')}</g>` + line('M22 40 34 29M17 57l9-8M66 72l12-11M75 82l8-7', '#ffe14d', 4.500),
    first: `<g transform="rotate(-10 50 50)">${dot(50, 50, 28, '#fff', 'stroke="#c22f6a" stroke-width="5"')}${word('1등', 60, 28, '#c22f6a')}</g>` + star(24, 26, 6, '#ffe14d') + star(78, 30, 5, '#ffe14d') + star(72, 80, 6, '#ffe14d'),
    golf: dot(50, 50, 24, '#fff') + [[43, 37], [53, 34], [62, 40], [36, 47], [47, 46], [57, 49], [67, 51], [41, 58], [52, 60], [62, 62], [47, 69]].map(([x, y]) => dot(x, y, 2.600, '#c3cce0')).join(''),
    pole: '<ellipse cx="50" cy="76" rx="31" ry="10" fill="#9be276"/><ellipse cx="50" cy="75" rx="8.500" ry="3.200" fill="#2c4a2b"/>' + line('M50 75V20', '#fff', 4.500) + path('M52 19c9 5 16-3 26 2l-7 9 7 9c-10-5-17 3-26-2z', '#ff5f6e'),
    club: line('M50 22v52', '#fff', 5) + line('M50 14v18', '#26365c', 7) + path('M45 71h9c12 0 19 5 19 13H50c-6 0-7-7-5-13z', '#ffd54a', 'stroke="#fff" stroke-width="2.500" stroke-linejoin="round"'),
    bird: path('M33 52 15 42l3 12-9 7 23-1z', '#ffab2e') + '<ellipse cx="49" cy="52" rx="23" ry="17" fill="#ffd54a"/>' + dot(66, 40, 13, '#ffd54a') + path('M77 35l13 5-13 6z', '#ff7a3d') + dot(70, 38, 2.600, '#2b2340') + path('M37 50C24 36 30 20 40 14c9 9 15 22 12 35z', '#ff9d2e', 'stroke="#fff" stroke-width="2.500" stroke-linejoin="round"'),
    eagle: path('M50 42C41 27 25 21 8 25c5 4 7 8 7 12 4 0 7 2 8 6 4-1 7 1 9 5 4-1 7 1 9 5l9 11 9-11c2-4 5-6 9-5 2-4 5-6 9-5 1-4 4-6 8-6 0-4 2-8 7-12-17-4-33 2-42 17z', '#9a6440', 'stroke="#fff" stroke-width="2.500" stroke-linejoin="round"') + path('M43 58h14l5 17-6-3-6 6-6-6-6 3z', '#fff', 'stroke="#fff" stroke-width="2" stroke-linejoin="round"') + dot(50, 38, 11, '#fff') + path('M46 42h8l-4 9z', '#ffd54a') + dot(45.500, 36, 2.300, '#2b2340') + dot(54.500, 36, 2.300, '#2b2340'),
    isle: path('M17 55h66L68 77 54 89 37 79z', '#8d74c4') + path('M54 89 60 55h23L68 77z', '#6f59a5') + path('M13 53c4-9 70-9 74 0 0 6-74 6-74 0z', '#9be276'),
    mitt: path('M27 50c-1-13 4-25 10-25 4 0 5 3 6 7 0-6 3-11 7-11s6 5 6 10c1-5 4-8 8-7s6 6 5 13c5-1 8 4 6 11-3 14-12 29-26 29-13 0-21-12-22-27z', '#b9713a') + path('M35 53c4-6 24-8 30-3-1 10-7 18-15 18s-14-6-15-15z', '#8f5226') + at(51, 51, 0.560, 15, '%B%'),
  };
  G.mitt = G.mitt.replace('%B%', G.stitch);
  const small = (x, y, s) => at(x, y, s, 0, G.golf), ringO = '<ellipse cx="52" cy="49" rx="19" ry="28" fill="none" stroke="#efeafb" stroke-width="12"/><ellipse cx="52" cy="49" rx="19" ry="28" fill="none" stroke="#b3a6d8" stroke-width="12" stroke-dasharray="2 11.300"/>';
  const pins = at(35, 52, 0.620, -14, G.pin) + at(65, 52, 0.620, 14, G.pin);
  const count = n => word(n, 60, n.length > 2 ? 27 : 33, '#fff', 'stroke="#fff" stroke-width="1.200"') + star(50, 26, 7, '#ffe14d') + star(32, 74, 5, '#ffe14d') + star(68, 74, 5, '#ffe14d');

  // ---------- 스티커 (모양 1 둥근 것 · 2 꽃 · 3 별) ----------
  const LIST = [
    // 테니스
    ['t-nice', 1, '#8f79dc', '나이스 샷', '박자를 딱 맞춰 치기', G.ball + spark(72, 28, 10) + spark(28, 70, 7)],
    ['t-rally', 1, '#58b98a', '열다섯 번 랠리', '공 하나로 열다섯 번 주고받기', at(50, 40, 0.78, 0, G.ball) + word('15', 79, 24)],
    ['t-ace', 1, '#4a8fe0', '번개 서브', '상대가 못 받는 서브 넣기', G.bolt],
    ['t-winner', 1, '#2f9fb5', '위너!', '못 받을 곳으로 쳐서 점수 내기', line('M27 79V31h48', '#fff', 5) + at(62, 57, 0.62, 0, G.ball) + line('M36 77c3-8 7-12 12-14', '#ffe14d', 4.5) + spark(41, 45, 8, '#ffe14d')],
    ['t-smash', 2, '#f0843c', '스매시!', '높이 뜬 공을 내리꽂아 점수 내기', path(spikes(50, 50, 32, 19, 9), '#ffe14d') + at(50, 50, 0.62, 0, G.ball)],
    ['t-special', 2, '#6a4bc4', '필살 샷', '랠리를 오래 이어 필살 샷 치기', at(50, 48, 1, 0, G.flame) + at(50, 62, 0.42, 0, G.ball)],
    ['t-team', 2, '#ff9db2', '찰떡궁합', '함께 랠리에서 모두 예순 번', face(34, 52, 17, '#7db8ff') + face(66, 52, 17, '#ffd27a') + at(50, 26, 0.4, 0, G.heart)],
    ['t-love', 2, '#a83a78', '러브 게임', '한 점도 안 주고 한 게임 따기', at(50, 51, 1.08, 0, G.heart) + word('0', 63, 32)],
    ['t-hundred', 3, '#e0526e', '백 번의 랠리', '함께 랠리에서 공 하나로 백 번', count('100')],
    ['t-champ', 3, '#3d3b8f', '코트의 왕', 'CPU ‘어려움’을 이기기', at(50, 61, 0.78, 38, G.racket) + at(50, 30, 0.5, 0, G.crown)],
    // 카트
    ['k-start', 1, '#5577dd', '로켓 출발', '출발 숫자 1이 뜰 때 가속 버튼 꾹 누르기', at(50, 50, 0.96, 38, G.rocket)],
    ['k-drift', 1, '#6b7280', '미끄럼 박사', '길게 미끄러져 가장 센 터보 쓰기', G.skid],
    ['k-item', 1, '#3fae9b', '명중!', '아이템으로 앞차 맞히기', G.target],
    ['k-shield', 1, '#3b84cc', '방울 보호막', '방울 보호막으로 공격 막기', dot(50, 50, 27, '#9be7ff', 'fill-opacity=".5" stroke="#fff" stroke-width="4"') + star(50, 52, 12, '#ffe14d') + line('M31 42a21 21 0 0 1 12-12', '#fff', 5)],
    ['k-gold', 2, '#4b9b57', '첫 금메달', 'CPU와 달려서 1등 하기', G.medal],
    ['k-cup', 2, '#c9632f', '그랑프리 우승', '그랑프리 컵에서 종합 1등', G.cup + spark(76, 62, 8) + spark(25, 66, 6)],
    ['k-trip', 2, '#7f9c4a', '여덟 코스 여행', '코스 여덟 곳에서 트로피 받기', G.map],
    ['k-trick', 2, '#cf6a2c', '점프 트릭', '점프대에서 날아올라 트릭 하기', path('M25 77h38V59z', '#fff') + at(56, 38, 0.6, 52, G.rocket) + line('M26 50c1-10 6-17 13-20', '#ffe14d', 4.5) + spark(77, 60, 8, '#ffe14d')],
    ['k-crown', 3, '#9b3fa8', '카트의 왕', 'CPU ‘어려움’에서 1등 하기', G.crown],
    ['k-world', 3, '#253a7a', '모든 코스 정복', '열여섯 코스 모두에서 트로피 받기', G.globe],
    // 볼링
    ['b-spare', 1, '#4aa3b8', '스페어', '남은 핀을 두 번째 공으로 다 넘기기', at(42, 50, 0.72, -12, G.pin) + line('M66 26 50 78', '#ffe14d', 8)],
    ['b-strike', 1, '#e0526e', '스트라이크!', '첫 공으로 열 개를 다 넘기기', G.strike + spark(50, 22, 9, '#ffe14d') + spark(78, 50, 9, '#ffe14d') + spark(50, 78, 9, '#ffe14d') + spark(22, 50, 9, '#ffe14d')],
    ['b-hundred', 1, '#6f8f3e', '백 점', '열 프레임을 치고 100점 넘기', count('100')],
    ['b-gold', 1, '#7d5a1e', '금핀 찾기', '핀 잔치에서 금핀 맞히기', at(50, 50, 0.92, 0, G.pin.replace('#fffaf0', '#ffd54a').replace('#ff5f6e', '#fff4c4')) + spark(26, 36, 9) + spark(75, 45, 8) + spark(29, 67, 6)],
    ['b-split', 2, '#5b6bd0', '떨어진 핀 잡기', '멀리 떨어져 남은 핀을 다 넘기기', at(28, 52, 0.6, -10, G.pin) + at(72, 52, 0.6, 10, G.pin) + line('M41 52h18M54 46l6 6-6 6M46 46l-6 6 6 6', '#ffe14d', 4)],
    ['b-clean', 2, '#3f9d78', '도랑 없는 한 판', '범퍼 없이 열 프레임 동안 도랑에 안 빠뜨리기', at(50, 50, 0.84, 0, G.pin) + spark(26, 34, 10, '#ffe14d') + spark(75, 42, 8, '#ffe14d') + spark(29, 68, 7, '#ffe14d') + spark(72, 70, 9, '#ffe14d')],
    ['b-turkey', 2, '#b8562f', '터키', '스트라이크 세 번 연속', at(28, 58, 0.46, 0, G.strike) + at(50, 42, 0.56, 0, G.strike) + at(72, 58, 0.46, 0, G.strike) + star(50, 73, 7, '#ffe14d')],
    ['b-all', 2, '#b93a86', '몽땅!', '핀 잔치에서 핀을 하나도 안 남기기', path(spikes(50, 52, 36, 23, 12), '#ff9d2e') + at(25, 52, 0.46, -34, G.pin) + at(75, 52, 0.46, 34, G.pin) + at(50, 42, 0.5, -4, G.pin) + star(37, 76, 5, '#fff') + star(63, 76, 5, '#fff')],
    ['b-150', 3, '#4a3b9b', '백오십 점', '열 프레임을 치고 150점 넘기', count('150')],
    ['b-200', 3, '#a82f55', '이백 점', '열 프레임을 치고 200점 넘기', count('200')],
    // 네온 드리프트
    ['n-nitro', 1, '#2a1b63', '니트로 슝', '니트로를 가득 모아 쓰기', G.bottle],
    ['n-drift', 1, '#5a1f7a', '반짝 드리프트', '길게 미끄러져 불꽃 색을 끝까지 바꾸기', G.skid],
    ['n-duel', 1, '#17406b', '옆자리 대결', '둘이 화면을 나눠 끝까지 달리기', at(38, 42, 0.62, 0, G.neonCar) + at(62, 66, 0.62, 0, G.neonCar.replace(/#ff3fa4/g, '#ffd54a'))],
    ['n-trick', 1, '#46239c', '공중 묘기', '점프대에서 휙 돌고 내려앉기', path('M22 78h28l19-14z', '#46f0ff') + at(54, 45, 0.7, -22, G.neonCar) + line('M24 46c1-13 9-21 20-23M44 23l-9-3M44 23l-6 7', '#ffe14d', 4.5)],
    ['n-trip', 2, '#1d1650', '밤길 여행', '코스 세 곳에서 트로피 받기', G.night],
    ['n-gold', 2, '#0f6f7a', '네온 금메달', '컴퓨터와 달려서 1등 하기', G.medal],
    ['n-record', 2, '#8a1f6b', '바람보다 빠르게', '가장 빠른 한 바퀴 기록을 새로 쓰기', G.neonCar + spark(74, 26, 9, '#ffe14d') + spark(28, 28, 7, '#8ef4ff')],
    ['n-wisp', 2, '#123c5e', '도깨비불 다섯', '도깨비불 다섯 개를 이어서 모으기', G.flame.replace('#ff7a3d', '#46d3ff').replace('#ffe27a', '#eafcff') + dot(45, 60, 2.8, '#123c5e') + dot(56, 60, 2.8, '#123c5e') + line('M46.5 66q4 3 8 0', '#123c5e', 2.4) + at(24, 36, 0.24, 0, G.flame.replace('#ff7a3d', '#8ef4ff').replace('#ffe27a', '#fff')) + at(77, 38, 0.24, 0, G.flame.replace('#ff7a3d', '#8ef4ff').replace('#ffe27a', '#fff'))],
    ['n-cup', 3, '#3a1a8c', '밤길 컵 우승', '네온 컵이나 별빛 컵에서 종합 1등', G.cup + spark(76, 62, 8, '#8ef4ff') + spark(25, 66, 6, '#ff7ab8')],
    ['n-crown', 3, '#8c1450', '밤길의 왕', '컴퓨터 ‘어려움’에서 1등 하기', G.crown],
    // 별밤 야구
    ['s-hit', 1, '#2f7a4f', '첫 안타', '공을 쳐서 1루에 살아 나가기', at(57, 55, 0.95, 0, G.bat) + at(33, 33, 0.55, 0, G.stitch)],
    ['s-homer', 1, '#22307e', '홈런!', '담장 밖으로 넘기기', at(58, 44, 0.95, 0, G.moon) + line('M22 82 35 68', '#8ef4ff', 6) + at(42, 61, 0.56, 0, G.stitch)],
    ['s-out', 1, '#c0503a', '삼진 아웃', '던져서 삼진 잡기', G.mitt],
    ['s-duo', 1, '#2b6ca3', '둘이 한 팀', '둘이 한 팀으로 컴퓨터를 이기기', at(35, 58, 0.7, -10, G.mitt) + at(68, 47, 0.78, 6, G.bat) + star(44, 25, 8, '#ffe14d')],
    ['s-derby', 2, '#d08a1e', '더비 스타', '홈런 더비에서 홈런 다섯 개', star(50, 52, 27, '#fff') + at(50, 53, 0.62, 0, G.stitch)],
    ['s-double', 2, '#3b7fb0', '한 번에 둘', '던져서 병살 잡기', at(36, 42, 0.62, 0, G.stitch) + at(64, 62, 0.62, 0, G.stitch) + line('M62 26q12 4 12 16M38 78q-12-4-12-16', '#ffe14d', 5)],
    ['s-back', 2, '#4c2a8a', '뒤집기 한 판', '지고 있다가 점수를 뒤집어 이기기', G.fire],
    ['s-zero', 2, '#84305a', '완봉승', '한 점도 안 주고 이기기', at(50, 50, 1.1, 0, G.stitch) + word('0', 64, 38, '#84305a')],
    ['s-slam', 3, '#157a6e', '만루 홈런', '주자가 가득 찼을 때 홈런', G.bases],
    ['s-ace', 3, '#1b2560', '별밤의 에이스', '혼자서 컴퓨터 ‘어려움’을 이기기', at(50, 57, 0.86, 0, G.bat) + at(50, 57, 0.86, 90, G.bat) + star(50, 30, 12, '#ffe14d')],
    // 동물 운동회
    ['f-win', 1, '#2f8f5b', '이겼다!', '운동회 종목 하나를 이기기', G.flags],
    ['f-hurdle', 1, '#3a78c9', '훌쩍 훌쩍', '허들을 하나도 안 넘어뜨리고 달리기', G.hurdle],
    ['f-spoon', 1, '#7a5fc0', '흔들흔들 숟가락', '공을 한 번도 안 떨어뜨리고 달리기', G.spoon],
    ['f-rope', 1, '#e07a3a', '폴짝 열 번', '긴 줄넘기를 이어서 열 번 넘기', G.rope + word('10', 61, 30)],
    ['f-tug', 2, '#4b7f3a', '영차 영차', '줄다리기에서 이기기', G.tug],
    ['f-gourd', 2, '#2a5a9e', '박 터졌다!', '박을 먼저 터뜨리기', G.gourd],
    ['f-baton', 2, '#2a9d94', '바통 착!', '이어달리기에서 바통을 두 번 이상 딱 맞게 건네기', G.baton],
    ['f-day', 2, '#d9527f', '손등에 1등 도장', '여섯 종목 운동회에서 우승하기', G.first],
    ['f-long', 3, '#b2542a', '줄넘기 대장', '긴 줄넘기를 이어서 스물다섯 번 넘기', G.rope + word('25', 58, 28) + star(50, 70, 7, '#ffe14d')],
    ['f-sweep', 3, '#1f4e9c', '운동회의 왕', '한 종목도 안 내주고 운동회에서 우승하기', at(50, 37, 0.62, 0, G.crown) + word('7 : 0', 78, 24, '#fff')],
    // 하늘섬 골프
    ['g-par', 1, '#3f9d5a', '파 성공!', '정해진 타수(파) 안에 넣기', at(43, 48, 0.95, 0, G.pole) + line('M57 60l9 10 17-24', '#ffe14d', 7.500)],
    ['g-near', 1, '#e0526e', '깃발에 딱', '깃발 1m 안에 공을 붙이기', '<ellipse cx="50" cy="68" rx="33" ry="15" fill="#9be276" stroke="#fff" stroke-width="3"/><ellipse cx="50" cy="68" rx="19" ry="8" fill="none" stroke="#fff" stroke-width="3"/>' + line('M50 68V19', '#fff', 4.500) + path('M52 18c8 5 14-3 23 2l-6 8 6 8c-9-5-15 3-23-2z', '#ffd54a') + small(63, 68, 0.36)],
    ['g-bunker', 1, '#c07f2e', '모래 탈출', '모래에서 쳐서 바로 그린에 올리기', path('M14 80c5-15 17-22 36-22s31 7 36 22z', '#ffe3a3') + path('M38 60c-2-9-8-15-14-18M50 57c0-9-2-16-5-22M61 60c3-7 9-12 16-14', 'none', 'stroke="#ffe3a3" stroke-width="5" stroke-linecap="round"') + small(60, 28, 0.62) + [[31, 31], [41, 24], [76, 35], [83, 49], [21, 53]].map(([x, y]) => dot(x, y, 2.800, '#fff4d6')).join('')],
    ['g-win', 1, '#3a63c9', '섬에서 이겼다', '하늘섬 골프에서 상대를 이기기', at(50, 55, 0.86, 40, G.club) + at(50, 55, 0.86, -40, `<g transform="translate(100 0) scale(-1 1)">${G.club}</g>`) + small(50, 27, 0.5)],
    ['g-birdie', 2, '#2a9d94', '버디', '정해진 타수보다 하나 적게 넣기', at(50, 45, 0.98, 0, G.bird) + small(53, 79, 0.36)],
    ['g-long', 2, '#2f8fb5', '시원한 장타', '한 번에 200m 넘게 날려 잔디 길에 올리기', line('M17 57 38 48M22 40l18-7M31 25l12-4', '#ffe14d', 4.500) + small(65, 36, 0.78) + word('200', 82, 27)],
    ['g-ring', 2, '#6a55b8', '돌고리 통과', '초승달섬의 돌고리 사이로 공을 날리기', line('M52 53 73 36', '#ffe14d', 5) + ringO + line('M15 73C28 70 41 62 52 53', '#ffe14d', 5) + small(77, 32, 0.42)],
    ['g-nine', 2, '#4a7fd0', '아홉 섬 여행', '아홉 섬을 한 바퀴 다 돌기', at(50, 57, 0.92, 0, G.isle) + at(70, 38, 0.5, 0, G.pole.replace(/<ellipse[^>]+>/g, '')) + at(38, 36, 1, 0, word('9', 64, 42, '#fff'))],
    ['g-eagle', 3, '#2f3f8f', '이글', '정해진 타수보다 둘 적게 넣기', at(50, 50, 0.8, 0, G.eagle) + small(50, 83, 0.24)],
    ['g-ace', 3, '#c22f55', '홀인원!', '단 한 번에 쳐서 넣기', at(50, 48, 0.8, 0, G.pole) + at(60.500, 28.500, 0.34, 0, word('1', 62, 62)) + small(37, 45, 0.36) + line('M23 58c1-9 5-14 9-16', '#ffe14d', 4) + star(74, 60, 6, '#ffe14d') + star(29, 71, 5, '#ffe14d')],
  ].map(([id, shape, color, name, how, art]) => ({ id, shape, color, name, how, art }));
  const GAMES = [['t', 'tennis', '몬스터 테니스'], ['k', 'kart', '몬스터 카트'], ['b', 'bowling', '몬스터 볼링'], ['n', 'neon', '네온 드리프트'], ['s', 'baseball', '별밤 야구'], ['f', 'field', '동물 운동회'], ['g', 'golf', '하늘섬 골프']].map(([key, folder, name]) => ({ key, folder, name, list: LIST.filter(s => s.id[0] === key) }));
  const BY = {}; for (const s of LIST) BY[s.id] = s;

  // ---------- 그리기: 흰 테두리를 두른 모양 + 색 + 무늬. 아직 못 받은 것은 회색 그림자만 ----------
  const SHAPE = [null, 'M50 6a44 44 0 1 0 .01 0Z', petals(38, 9), spikes(50, 50, 45, 37, 14)];
  function svg(id, on = true) {
    const s = BY[id]; if (!s) return ''; const d = SHAPE[s.shape];
    const body = on ? path(d, s.color) + path('M22 34a34 34 0 0 1 24-19', 'none', 'stroke="#fff" stroke-opacity=".35" stroke-width="5" stroke-linecap="round"') + s.art : path(d, '#d8d5e0') + word('?', 66, 46, '#fff');
    return `<svg class="stk" viewBox="-2 -2 104 106" aria-hidden="true" focusable="false">${path(d, 'rgba(38,28,70,.2)', 'transform="translate(0 3)" stroke="rgba(38,28,70,.2)" stroke-width="7" stroke-linejoin="round"')}${path(d, '#fff', 'stroke="#fff" stroke-width="7" stroke-linejoin="round"')}${body}</svg>`;
  }

  // ---------- 모은 것 ----------
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}), load = key => obj(S && S.get(key, null));
  let have = null;   // 이 페이지에서 벌써 아는 것 (경기 중에 자주 불러도 저장소를 안 뒤지게. 저장이 막힌 브라우저에서도 한 번만 알림)
  function got() { const v = load('stickers'), out = {}; for (const s of LIST) { const q = v[s.id]; if (!Array.isArray(q) || !(q[0] > 0)) continue; const p = [0, 1, 2, 3].includes(q[1]) ? q[1] : -1, name = p >= 0 && q[2] ? N.who.tidy(q[2]) : ''; out[s.id] = name ? [q[0], p, name] : [q[0], p]; } return out; }   // [받은 때, 자리, 그때 붙인 이름표]
  function give(id, who = -1, quiet) {
    if (!BY[id]) return false; if (!quiet) count1(id); if (!have) have = new Set(Object.keys(got())); if (have.has(id)) return false; have.add(id); const all = got(); if (all[id]) return false;   // 다른 탭에서 받았을 수도
    all[id] = who >= 0 && N.who.named(who) ? [Date.now(), who, N.who(who)] : [Date.now(), who]; if (S) S.set('stickers', all); if (!quiet) tell(id, who); return true;
  }
  const line1 = []; let telling = false;   // 한꺼번에 여러 장을 받으면 한 장씩 차례로
  const tell = (id, who) => say(`${who >= 0 ? `${N.who(who)} ` : ''}새 스티커! ${BY[id].name}`, svg(id), 3600, true);
  function say(text, art, ms, loud) { line1.push([text, art, ms, loud]); if (!telling) next(); }
  function next() {
    const q = line1.shift(); telling = !!q; if (!q) return; const C = N.couch, A = N.audio, el = C && C.toast ? C.toast(q[0], q[2]) : null;
    if (el) { el.classList.add('sticker'); el.insertAdjacentHTML('afterbegin', q[1]); } if (q[3] && A && A.sticker) A.sticker(); setTimeout(next, q[2] + 300);
  }
  const seenAt = () => { const v = S && S.get('stickersSeen', 0); return v > 0 ? v : 0; }, fresh = () => { const all = got(), t = seenAt(); return Object.keys(all).filter(id => all[id][0] > t); }, seen = () => { if (S) S.set('stickersSeen', Date.now()); };

  // ---------- 오늘의 도전: 날마다 게임을 바꿔 가며 하나 (모두 혼자서, 처음인 사람도 한두 판이면 할 만한 것). [스티커 번호, 몇 번, 할 일] ----------
  const GOALS = {
    t: [['t-nice', 10, '나이스 샷 열 번 치기'], ['t-winner', 1, '못 받을 곳으로 쳐서 위너 내기'], ['t-rally', 1, '공 하나로 열다섯 번 주고받기'], ['t-special', 1, '필살 샷 치기'], ['t-ace', 1, '상대가 못 받는 서브 넣기'], ['t-smash', 1, '스매시로 점수 내기']],
    k: [['k-item', 2, '아이템으로 앞차 두 번 맞히기'], ['k-trick', 3, '점프해서 트릭 세 번 하기'], ['k-start', 1, '로켓 출발 하기'], ['k-drift', 1, '가장 센 터보 쓰기'], ['k-item', 3, '아이템으로 앞차 세 번 맞히기'], ['k-start', 2, '로켓 출발 두 번 하기']],
    b: [['b-strike', 2, '스트라이크 두 번 치기 (핀 잔치 말고요)'], ['b-gold', 2, '핀 잔치에서 금핀 두 개 맞히기'], ['b-spare', 2, '스페어 두 번 하기 (핀 잔치 말고요)'], ['b-gold', 4, '핀 잔치에서 금핀 네 개 맞히기'], ['b-strike', 3, '스트라이크 세 번 치기 (핀 잔치 말고요)'], ['b-spare', 1, '스페어 하기 (핀 잔치 말고요)']],
    n: [['n-nitro', 2, '니트로를 가득 채워 두 번 쓰기'], ['n-trick', 3, '공중 묘기 세 번 하기'], ['n-drift', 1, '슈퍼 드리프트 하기'], ['n-wisp', 1, '한옥마을에서 도깨비불 다섯 모으기'], ['n-trick', 5, '공중 묘기 다섯 번 하기'], ['n-nitro', 4, '니트로를 가득 채워 네 번 쓰기']],
    s: [['s-hit', 3, '안타 세 개 치기'], ['s-homer', 1, '홈런 치기'], ['s-out', 2, '삼진 두 번 잡기'], ['s-derby', 1, '더비에서 홈런 다섯 개 치기'], ['s-hit', 5, '안타 다섯 개 치기'], ['s-homer', 3, '홈런 세 개 치기 (더비도 돼요)']],
    f: [['f-win', 2, '운동회 종목 두 번 이기기'], ['f-rope', 1, '긴 줄넘기 이어서 열 번 넘기'], ['f-hurdle', 1, '허들을 하나도 안 넘어뜨리기'], ['f-spoon', 1, '공 안 떨어뜨리고 숟가락 달리기'], ['f-gourd', 1, '박을 먼저 터뜨리기'], ['f-win', 3, '운동회 종목 세 번 이기기']],
    g: [['g-near', 1, '깃발 1m 안에 공 붙이기'], ['g-long', 1, '한 번에 200m 넘게 날리기'], ['g-birdie', 1, '버디 하기 (한 타 적게 넣기)'], ['g-par', 3, '세 홀을 파 안에 넣기 (정해진 타수)'], ['g-win', 1, '골프 한 판 이기기 (컴퓨터도 좋아요)'], ['g-birdie', 2, '버디 두 번 하기 (한 타 적게 넣기)']],
  };
  const two = n => (n < 10 ? '0' : '') + n, dayKey = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, shift = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n), mod = (a, b) => ((a % b) + b) % b;
  let memo = null;   // 저장이 막힌 브라우저에서도 이 페이지에서는 이어 셈
  function marks() { const v = load('daily'), a = { d: typeof v.d === 'string' ? v.d : '', g: typeof v.g === 'string' ? v.g : '', n: v.n > 0 ? Math.floor(v.n) : 0, ok: Array.isArray(v.ok) ? v.ok.filter(q => /^\d{4}-\d\d-\d\d$/.test(q)) : [] }; return memo && (memo.d > a.d || (memo.d === a.d && (memo.g !== a.g || memo.n > a.n))) ? memo : a; }
  function today(date = new Date()) {
    const day = dayKey(date), i = Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(2026, 0, 1)) / 864e5), n = GAMES.length, game = GAMES[mod(i + (n % 7 ? 0 : Math.floor(i / 7)), n)], list = GOALS[game.key], [id, need, text] = list[mod(Math.floor(i / n), list.length)], v = marks(), done = v.ok.includes(day);   // 게임이 일곱이면 요일마다 늘 같은 게임이 되니(주말에만 하는 집은 두 게임뿐) 한 주에 하나씩 밀어 줌 · g가 없거나 다르면(새 게임이 늘어 그날 도전이 바뀌었으면) 처음부터 셈
    return { id, game, need, text, day, have: done ? need : v.d === day && v.g === id ? Math.min(v.n, need) : 0, done };
  }
  function count1(id) {   // 오늘의 도전에 해당하는 일이면 하나 셈. 다 했으면 도장
    const g = today(); if (id !== g.id || g.done) return; const v = marks(), n = g.have + 1, done = n >= g.need; memo = { d: g.day, g: g.id, n, ok: done ? v.ok.concat(g.day).slice(-400) : v.ok }; if (S) S.set('daily', memo);
    if (done) say(`오늘의 도전 성공! 도장 쾅${streak() > 1 ? ` · ${streak()}일째 이어서` : ''}`, stamp(), 3600, true); else if (g.need < 6 || n % 5 === 0) say(`오늘의 도전 ${n} / ${g.need}`, svg(id), 1900);
  }
  const week = (date = new Date()) => { const ok = marks().ok, from = shift(date, -mod(date.getDay() - 1, 7)), now = dayKey(date); return ['월', '화', '수', '목', '금', '토', '일'].map((name, i) => { const day = dayKey(shift(from, i)); return { name, day, done: ok.includes(day), today: day === now, later: day > now }; }); };
  function streak(date = new Date()) { const ok = new Set(marks().ok); let n = 0, d = ok.has(dayKey(date)) ? date : shift(date, -1); while (ok.has(dayKey(d))) { n++; d = shift(d, -1); } return n; }   // 오늘 아직 안 했으면 어제까지
  const stamp = () => `<svg class="stk" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><g transform="rotate(-9 50 50)">${path(petals(37, 14), '#fff', 'stroke="#e2496b" stroke-width="5"')}${dot(50, 50, 32, 'none', 'stroke="#e2496b" stroke-width="2.5"')}${word('참', 40, 19, '#e2496b')}${word('잘했어요', 60, 15, '#e2496b')}${star(36, 73, 4, '#e2496b')}${star(50, 75, 4, '#e2496b')}${star(64, 73, 4, '#e2496b')}</g></svg>`;
  // 오늘의 도전이 있는 게임을 열면 무엇인지 한 번 (놀자컵으로 들어온 판이면 말 안 함)
  function remind() { const g = today(), at = window.location || {}; if (g.done || /^#cup/.test(at.hash || '') || !String(at.pathname || '').includes(`/games/${g.game.folder}/`)) return; say(`오늘의 도전${g.have ? ` ${g.have} / ${g.need}` : ''} · ${g.text}`, svg(g.id), 5200); }

  // ---------- 적힌 기록에서 챙기기 ----------
  function look(loud, who = -1) {
    const add = [], yes = (ok, id) => { if (ok) add.push(id); }, tro = v => Object.entries(obj(v)).filter(([, t]) => t && [1, 2, 3].includes(t.p)), top = l => l.some(([, t]) => t.p === 1), king = l => l.some(([, t]) => t.p === 1 && t.lv === 2);
    const k = tro(load('kart.records').trophy), kc = k.filter(([key]) => /^\d+$/.test(key)); yes(top(kc), 'k-gold'); yes(top(k.filter(([key]) => /^gp/.test(key))), 'k-cup'); yes(kc.length >= 8, 'k-trip'); yes(kc.length >= 16, 'k-world'); yes(king(kc), 'k-crown');
    const n = tro(load('neon.records').trophy), isCup = ([key]) => /^cup/.test(key), nc = n.filter(t => !isCup(t)); yes(top(nc), 'n-gold'); yes(top(n.filter(isCup)), 'n-cup'); yes(nc.length >= 3, 'n-trip'); yes(king(nc), 'n-crown');
    const b = +obj(load('bowling.best')[10]).score; yes(b >= 100, 'b-hundred'); yes(b >= 150, 'b-150'); yes(b >= 200, 'b-200');
    yes(Object.values(load('tennis.coopBest')).some(v => v >= 60), 't-team'); const beat = load('baseball.records').beat; yes(Array.isArray(beat) && beat[2] === true, 's-ace');
    return add.filter(id => give(id, who, !loud)).length;
  }

  N.stickers = { LIST, GAMES, GOALS, svg, stamp, total: LIST.length, give, got, fresh, seen, look, today, week, streak };
  look();   // 실릴 때 한 번은 조용히: 예전 기록으로 받을 것이 이번 판에 해낸 것처럼 보이지 않게
  setTimeout(remind, 1400);
})();
