// 엔딩 첫 줄: 어디서 누구를 잃었는지(강·버스·공짜 방)와 몸에 남은 대가에 따라 달라진다. consistency가 상태와 맞는지 검사한다.
import { J } from './game.js';

export function endLine(run) {
  const end = run.end?.kind;
  const lostAll = run.members.filter(m => m.status === 'lost');
  const riverLost = lostAll.filter(m => !/버스|일자리/.test(m.lostWhy || ''));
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
    if (riverLost.length) first = `강은 짧았지만, 모두가 건너지는 못했다. ${nm(riverLost)} 강가에서 돌아오지 않았다.${busLost.length ? ` ${nm(busLost)} 건넌 뒤 버스에서 내려졌다.` : ''}${roomLost.length ? ` ${nm(roomLost)} 건너편 공짜 방에서 따로 데려가졌다.` : ''}`;
    else if (busLost.length || roomLost.length) first = `${crossedAll.length === run.members.length && crossedAll.length > 1 ? `${['', '', '둘', '셋', '넷'][crossedAll.length] || '모두'} 다 강은 건넜다` : '강은 건넜다'}. 그러나 도시에 다 닿지는 못했다.${busLost.length ? ` ${nm(busLost)} 버스에서 내려졌다.` : ''}${roomLost.length ? ` ${nm(roomLost)} 건너편 공짜 방에서 따로 데려가졌다.` : ''}`;
    else first = harsh ? '강은 건넜다. 강은 그 값을 몸에 남겼다.' : '강은 생각보다 짧았다. 다음은 신분 없이 사는 날들이다 — 들키면 다시 강 건너로 보내진다.';
    const bus = run.after?.done && !busLost.length ? ' 버스는 검문을 지나 도시로 들어갔다.' : '';
    return `${first}${bh}${letter}${bus}`;
  }
  if (end === 'summer') return crossedAll.length ? '여름이 끝났다. 강 이쪽에 남은 사람들의 여정은 여기서 멈췄다.' : '여름이 끝나도록 강은 그대로였다. 아무도 건너지 못했다.';
  return lostAll.length === run.members.length && run.members.length > 1 ? '그들의 이야기는 여기서 끊긴다. 아무도 남지 않았다.' : '그들의 이야기는 여기서 끊긴다.';
}

