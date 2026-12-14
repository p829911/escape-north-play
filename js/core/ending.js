// 엔딩 첫 줄: 어디서 누구를 잃었는지(강·버스·공짜 방)와 몸에 남은 대가에 따라 달라진다. consistency가 상태와 맞는지 검사한다.
import { J } from './game.js';
import { payoff } from './callbacks.js';
import { MONTHS, LAST_TURN, isYoung } from './data.js';

// 판 끝 콜백 회수: 실제 로그(건넌 기록·남은 사람·끝 종류)를 보고 문장을 고른다
export function finalizeCallbacks(run) {
  const st = run.flags.stayed;
  if (st && !st.reunited && run.cb.promise && !run.cb.promise.payText) {
    const crossed = run.members.some(m => m.crossedTurn != null);
    payoff(run, 'promise', crossed ? `강을 건넌 뒤에도 ${st.name}의 몫으로 지폐 한 장을 접어 두었다 — 약속은 아직 지키지 못했다` : `${J(st.name, '를', '을')} 물안에 둔 채 여정이 끝났다 — 약속은 아직 지키지 못했다`, false, Math.min(LAST_TURN, Math.max(0, run.turn - 1, ...run.crossings.map(c => c.turn))));
  }
  if (run.cb.together && !run.cb.together.payOk) {
    const c = run.crossings.find(x => x.crossed.includes('gc') && x.crossed.includes('ms'));
    if (c) payoff(run, 'together', `${MONTHS[Math.min(c.turn, LAST_TURN)].num}월 ${c.night.day}일, 기철과 명수가 같은 밤 함께 강을 건넜다`, true, c.turn);
    else if (!run.cb.together.payText) payoff(run, 'together', '끝내 같은 밤에 함께 건너지는 못했다', false);
  }
  if (run.cb.wait_far && !run.cb.wait_far.payText) {
    const gc = run.members.find(m => m.id === 'gc'), ms = run.members.find(m => m.id === 'ms');
    if (gc?.crossedTurn != null && ms?.crossedTurn != null && ms.crossedTurn > gc.crossedTurn) payoff(run, 'wait_far', `${MONTHS[Math.min(ms.crossedTurn, LAST_TURN)].num}월, 명수가 혼자 강을 건너왔다 — 기철은 건너편 창고에서 ${ms.crossedTurn - gc.crossedTurn === 1 ? '한 달' : `${ms.crossedTurn - gc.crossedTurn}달`}을 기다렸다`, true, ms.crossedTurn);
    else if (gc?.crossedTurn != null && ms?.crossedTurn != null) payoff(run, 'wait_far', '먼저 가라던 말과 달리, 끝내 같은 밤에 함께 건넜다', null, ms.crossedTurn);
    else if (gc?.crossedTurn != null) payoff(run, 'wait_far', `기철은 건너편에서 기다렸다 — 명수는 끝내 건너오지 못했다`, false, Math.min(LAST_TURN, Math.max(0, run.turn - 1, ...run.crossings.map(c => c.turn))));
    else payoff(run, 'wait_far', ms?.crossedTurn != null ? '명수가 먼저 건넜다 — 기다리마던 기철은 끝내 건너오지 못했다' : '기다리마던 약속은 쓰이지 못했다 — 기철도 강을 건너지 못했다', false, Math.min(LAST_TURN, Math.max(0, run.turn - 1, ...run.crossings.map(c => c.turn))));
  }
  if (run.cb.photo && !run.cb.photo.payText) { const ok = run.end?.kind === 'arrived'; payoff(run, 'photo', ok ? '도시 변두리 방 벽에 안감 속 사진을 꺼내 붙였다' : '안감 속 사진은 끝까지 아무에게도 보이지 않았다', ok); }
}

export function endLine(run) {
  const end = run.end?.kind;
  const lostAll = run.members.filter(m => m.status === 'lost');
  const watchLost = lostAll.filter(m => /불려|감시가/.test(m.lostWhy || ''));
  const riverLost = lostAll.filter(m => !/버스|일자리|불려|감시가/.test(m.lostWhy || ''));
  const busLost = lostAll.filter(m => /버스/.test(m.lostWhy || ''));
  const roomLost = lostAll.filter(m => /일자리/.test(m.lostWhy || ''));
  const crossedAll = run.members.filter(m => m.crossedTurn != null);
  const harsh = (run.crossMarks || []).length;
  if (end === 'arrived') {
    const letter = run.flags.letter ? ' 문틈에 두고 온 편지는 지금쯤 누군가 읽었을 것이다.' : '';
    const behind = run.members.filter(m => (m.status === 'ok' && m.loc !== 'far') || m.status === 'stayed').map(m => m.name);
    const bh = behind.length ? ` ${behind.join(', ')}${J(behind[behind.length - 1], '는', '은').slice(-1)} 아직 강 저편에 있다.` : '';
    const nm = arr => arr.map(m => m.name).join(', ') + J(arr[arr.length - 1].name, '는', '은').slice(-1);
    let first;
    if (riverLost.length || watchLost.length) first = `강은 짧았지만, 모두가 건너지는 못했다.${riverLost.length ? ` ${nm(riverLost)} 강가에서 돌아오지 않았다.` : ''}${watchLost.length ? ` ${nm(watchLost)} 물안에서 불려 가 돌아오지 않았다.` : ''}${busLost.length ? ` ${nm(busLost)} 건넌 뒤 버스에서 내려졌다.` : ''}${roomLost.length ? ` ${nm(roomLost)} 건너편 공짜 방에서 따로 데려가졌다.` : ''}`;
    else if (busLost.length || roomLost.length) first = `${crossedAll.length === run.members.length && crossedAll.length > 1 ? `${['', '', '둘', '셋', '넷'][crossedAll.length] || '모두'} 다 강은 건넜다` : '강은 건넜다'}. 그러나 도시에 다 닿지는 못했다.${busLost.length ? ` ${nm(busLost)} 버스에서 내려졌다.` : ''}${roomLost.length ? ` ${nm(roomLost)} 건너편 공짜 방에서 따로 데려가졌다.` : ''}`;
    else {
      // 갈라져 건넌 판: 첫 문장이 그 사실을 기억한다
      const turns = [...new Set(crossedAll.map(m => m.crossedTurn))].sort((a, b) => a - b);
      if (turns.length > 1) { const early = crossedAll.filter(m => m.crossedTurn === turns[0]), late = crossedAll.filter(m => m.crossedTurn !== turns[0]); first = `강은 한 번에 건너지 못했다. ${early.map(m => m.name).join(', ')}${J(early[early.length - 1].name, '가', '이').slice(-1)} 먼저, ${late.map(m => m.name).join(', ')}${J(late[late.length - 1].name, '가', '이').slice(-1)} ${MONTHS[Math.min(late[0].crossedTurn, LAST_TURN)].num}월에 건넜다.${harsh ? ' 강은 그 값을 몸에 남겼다.' : ''}${run.cb.wait_far?.payOk ? ' "건너편에서 기다리마" — 그 말은 지켜졌다.' : ''}`; }
      else first = harsh ? '강은 건넜다. 강은 그 값을 몸에 남겼다.' : '강은 생각보다 짧았다. 다음은 신분 없이 사는 날들이다 — 들키면 다시 강 건너로 보내진다.';
    }
    const bus = run.after?.done && !busLost.length ? ' 버스는 검문을 지나 도시로 들어갔다.' : '';
    const st = run.flags.stayed && !run.flags.stayed.reunited ? ` ${run.flags.stayed.name}에게 한 "꼭 데리러 오겠다"는 약속은 아직 지키지 못했다.` : run.flags.stayed?.reunited ? ` ${J(run.flags.stayed.name, '와', '과')}는 물안에서 다시 만났다.` : '';
    const arrivedM = run.members.filter(m => m.status === 'ok' && m.loc === 'far');
    const kids = arrivedM.length && arrivedM.every(m => isYoung(m)) ? ` ${arrivedM.map(m => m.name).join(', ')}${J(arrivedM[arrivedM.length - 1].name, '는', '은').slice(-1)} 어른 없이 도시 끝에 닿았다. 잘 때마다 곁에 자리 하나를 비워 두었다.` : '';
    const tg = run.cb.together?.payOk ? ' 기철은 끝까지 명수와 같은 걸음으로 걸었다.' : '';
    // 업어 줄 사람 없이 닿은 사람: 그 처지가 끝에 남는다
    const rider = arrivedM.find(m => m.traits.includes('carried'));
    const rd = rider && !arrivedM.some(m => m !== rider && m.stats.str >= 4) ? (() => { const h = arrivedM.filter(m => m !== rider && !isYoung(m)); return h.length ? ` ${J(rider.name, '는', '은')} ${h.map(m => m.name).join(', ')}의 어깨에 기대 도시 끝 셋방까지 하루를 걸었다. 업어 줄 등이 없는 길이었다 — 가진 돈 ${run.money}장.` : ` ${J(rider.name, '는', '은')} 업어 줄 사람 없이 도시 끝에 닿았다 — 가진 돈 ${run.money}장.`; })() : '';
    return `${first}${bh}${st}${kids}${tg}${rd}${letter}${bus}`;
  }
  const st = run.flags.stayed && !run.flags.stayed.reunited ? ` ${run.flags.stayed.name}에게 한 "꼭 데리러 오겠다"는 약속은 아직 지키지 못했다.` : '';
  if (end === 'summer') return (crossedAll.length ? '여름이 끝났다. 강 이쪽에 남은 사람들의 여정은 여기서 멈췄다.' : '여름이 끝나도록 강은 그대로였다. 아무도 건너지 못했다.') + st;
  return (lostAll.length === run.members.length && run.members.length > 1 ? '그들의 이야기는 여기서 끊긴다. 아무도 남지 않았다.' : '그들의 이야기는 여기서 끊긴다.') + st;
}

