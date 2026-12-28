/* ============================================================
 * 별밤 야구 — 선수 명단과 두 팀. 글자와 숫자만 (모양과 몸짓은 kids.js)
 *
 *  동물 친구 여덟 가지 × 털 색 둘 = 열여섯. 달님 팀은 첫째 털, 별님 팀은 둘째 털이라 두 사람이 같은 동물을 골라도 헷갈리지 않음
 *  KIDS[n] { id, name [첫째 털, 둘째 털], desc, fur [[큰 색, 밝은 색], …], hand 치는 손 1 오른손 · -1 왼손 }
 *  lineup(주장) → 치는 순서 여덟 (주장이 1번 타자이자 투수) · nameOf(선수, 쪽) · handOf(선수)
 * ============================================================ */
(() => {
  'use strict';
  const BB = window.BB = window.BB || {};
  const KIDS = [
    { id: 'rabbit', kind: '토끼', name: ['보름', '초롱'], desc: '달에서 온 토끼. 보름달만 뜨면 공이 커 보인대요.', fur: [['#f4f1ff', '#ffd9e6'], ['#c89a72', '#ffe9d2']] },
    { id: 'fox', kind: '여우', name: ['노을', '서리'], desc: '해 질 녘 하늘빛 여우. 꼬리로 중심을 잡아요.', fur: [['#f2792f', '#fff1de'], ['#b9c6da', '#ffffff']] },
    { id: 'bear', kind: '곰', name: ['북두', '우박'], desc: '이마에 북두칠성이 반짝. 힘이 장사예요.', fur: [['#8a5a3c', '#e6c29a'], ['#e8edf6', '#fff8ea']] },
    { id: 'cat', kind: '고양이', name: ['그믐', '단풍'], desc: '그믐달 무늬 고양이. 왼손으로 쳐요.', fur: [['#4a4668', '#cfc8ee'], ['#eaa45a', '#fff0d6']], hand: -1 },
    { id: 'owl', kind: '부엉이', name: ['새벽', '이슬'], desc: '밤눈이 밝은 부엉이. 밤 경기가 제일 좋대요.', fur: [['#6d5fb0', '#f1e3c8'], ['#2f9d92', '#e6f7e4']] },
    { id: 'penguin', kind: '펭귄', name: ['은하', '윤슬'], desc: '미끄러지기 선수 펭귄. 왼손으로 쳐요.', fur: [['#2b3a78', '#f8fbff'], ['#4aa3df', '#ffffff']], hand: -1 },
    { id: 'raccoon', kind: '너구리', name: ['자정', '모래'], desc: '한밤중에 가장 쌩쌩한 너구리.', fur: [['#7f8798', '#eceff6'], ['#c9ab7c', '#fbf2dc']] },
    { id: 'dog', kind: '강아지', name: ['샛별', '구름'], desc: '공만 보면 신나는 강아지. 끝까지 달려요.', fur: [['#f2cf8f', '#fff6e2'], ['#dfe6f2', '#ffffff']] },
  ];
  const TEAMS = [{ name: '달님 팀', color: '#2f7dff', trim: '#ffe27a', pants: '#f3f6ff' }, { name: '별님 팀', color: '#ff4d74', trim: '#fff2b0', pants: '#fff4f1' }];
  const lineup = c => KIDS.map((k, i) => (c + i) % KIDS.length), nameOf = (n, side) => (KIDS[n] ? KIDS[n].name[side ? 1 : 0] : ''), handOf = n => (KIDS[n] && KIDS[n].hand) || 1;
  Object.assign(BB, { KIDS, TEAMS, lineup, nameOf, handOf });
})();
