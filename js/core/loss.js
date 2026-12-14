// 구성원을 잃는 순간: 남은 사람 시점의 짧은 장면 + 관계에 따른 반응 + 다음 달의 제약. 퍼센트·폭력 묘사 없음.
import { ageOf, isYoung, isElder } from './data.js';
import { josa } from './josa.js';

const J = (w, a, b) => w + josa(w, a, b);

// 무리 안의 관계(누가 누구에게 무엇인가)
const REL = {
  jeongsun: { js: { eb: '큰딸', bm: '작은딸', hm: '시어머니' }, eb: { js: '엄마', bm: '동생', hm: '할머니' }, bm: { js: '엄마', eb: '언니', hm: '할머니' }, hm: { js: '며느리', eb: '손녀', bm: '손녀' } },
  gicheol: { gc: { ms: '동생', dy: '이웃 아이' }, ms: { gc: '형', dy: '이웃 아이' }, dy: { gc: '형', ms: '형' } },
  seokgu: { sg: { mo: '아내', nm: '어머니', hd: '아들' }, mo: { sg: '남편', nm: '시어머니', hd: '아들' }, nm: { sg: '아들', mo: '며느리', hd: '손자' }, hd: { sg: '아빠', mo: '엄마', nm: '할머니' } },
};
export const relOf = (run, a, b) => REL[run.preset]?.[a.id]?.[b.id] || b.name;
const PARENT = ['큰딸', '작은딸', '아들', '손녀', '손자'];

// 남은 사람 한 사람의 반응 한 줄
export function griefLine(run, s, lost, idx = 0, ctx = {}) {
  const L = lost[0];
  const rel = relOf(run, s, L);
  const who = lost.length > 1 ? lost.map(m => m.name).join(', ') : L.name;
  const age = ageOf(s);
  if (age <= 10) return `${J(s.name, '는', '은')} 아무것도 묻지 않았다. 밤새 ${rel === L.name ? who : rel}${rel === L.name ? '' : '가'} 덮던 쪽 이불 끝을 붙잡고 있었다.`;
  if (PARENT.includes(rel)) return ctx.witness ? `${J(s.name, '는', '은')} 소리 내어 울지 않았다. 갈대밭에서 ${L.name}의 신발 한 짝을 주워 품에 넣었다.` : `${J(s.name, '는', '은')} 소리 내어 울지 않았다. ${L.name}의 신발을 머리맡에 두고 잤다.`;
  if (age <= 17) return ctx.witness ? `${J(s.name, '는', '은')} 손을 놓친 자리만 보았다. "내가 더 꽉 잡았어야 했어."` : `${J(s.name, '는', '은')} 밤새 문 쪽을 보았다. "같이 갔어야 했어."`;
  if (isElder(s)) return `${J(s.name, '가', '이')} 한참 만에 말했다. "${rel}${josa(rel, '는', '은')} 다른 길로 갔을 거다." 아무도 대답하지 않았다.`;
  const others = ctx.present || 0;
  const adult = [
    others >= 2 ? `${J(s.name, '는', '은')} 둑을 다시 보러 가겠다고 했다. 모두가 말렸다. 밤새 신발 끈을 풀지 않았다.` : others === 1 ? `${J(s.name, '는', '은')} 둑을 다시 보러 가겠다고 했다. 곁에 남은 한 사람이 소매를 붙잡았다. 밤새 신발 끈을 풀지 않았다.` : `${J(s.name, '는', '은')} 둑을 다시 보러 가려다 문 앞에서 멈췄다. 밤새 신발 끈을 풀지 않았다.`,
    `${J(s.name, '는', '은')} ${who}의 몫으로 떠 둔 물그릇을 치우지 못했다.`,
    `${J(s.name, '는', '은')} 새벽까지 문 쪽을 보고 앉아 있었다. 발소리가 날 때마다 고개를 들었다.`,
  ];
  return adult[idx % adult.length];
}

// 같은 밤 같은 문장을 다른 사람이 이미 받았을 때의 다른 반응
export function griefAlt(run, s, lost, idx = 0) {
  const L = lost[0], who = lost.length > 1 ? lost.map(m => m.name).join(', ') : L.name;
  const alt = [
    `${J(s.name, '는', '은')} ${who}의 보따리를 끌어안고 앉아 새벽을 맞았다.`,
    `${J(s.name, '는', '은')} 아무에게도 말을 걸지 않았다. 손등만 계속 문질렀다.`,
    `${J(s.name, '는', '은')} ${who}${josa(who, '가', '이')} 늘 앉던 자리를 한 번 쓸고 그 옆에 누웠다.`,
  ];
  return alt[(idx + run.turn) % alt.length];
}
// 가장 크게 흔들리는 사람: 잃은 사람의 아이·부모·형제 순
export function mostAttached(run, survivors, lost) {
  const score = s => { const r = relOf(run, s, lost[0]); return ['엄마', '아빠'].includes(r) ? 4 : PARENT.includes(r) ? 3 : ['형', '언니', '동생'].includes(r) ? 2 : 1; };
  return [...survivors].sort((a, b) => score(b) - score(a))[0];
}

// 잡힌 장면 글(남은 사람 시점). place: 어디서, viewer: 지켜본 사람(없으면 null)
export function caughtScene(run, lost, viewer, place, waiter = null) {
  const who = lost.map(m => m.name).join(', ');
  const t = [];
  if (!viewer && waiter) {
    t.push(`${J(waiter.name, '는', '은')} ${run.flags.lodging === 'reed' || !run.flags.lodging ? '움막' : '숙소'}에서 새벽까지 기다렸다. ${J(who, '는', '은')} 돌아오지 않았다.`);
    t.push('강 건너편 마을의 불빛은 그대로였다. 아무 일도 없었던 것처럼.');
    return t;
  }
  if (viewer) {
    t.push(`${J(viewer.name, '는', '은')} 갈대 속에 엎드린 채 손을 뻗었다. 잡고 있던 손이 빠져나간 감각만 남았다.`);
    t.push(`둑 위로 손전등 몇 개가 멀어졌다. ${J(who, '는', '은')} 돌아보지 않았다. 돌아볼 수 없었을 것이다.`);
    t.push('강 건너편 마을의 불빛은 그대로였다. 아무 일도 없었던 것처럼.');
  } else {
    t.push(`${who}. 그 밤 둑에서 돌아오지 못했다.`);
    t.push('갈대밭에는 발자국만 남았다. 강 건너편 마을의 불빛은 그대로였다.');
  }
  return t;
}
