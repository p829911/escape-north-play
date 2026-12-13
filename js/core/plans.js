// 건너기 계획 레이어 (DOM 없음 — sim에서도 쓴다)
// 고비 앞에서 '언제 · 어디로 · 무엇을 버릴지 · 누구를 믿을지'를 고른다.
// 결과는 (a) 퍼즐이 있는 장면이면 보드 조건(비=빛 짧아짐·시야 1, 교대=경비 하나 빠짐, 지류=얇은 얼음 많음, 매수=경비가 비켜 줌·가끔 배신)
//        (b) 퍼즐이 없는 장면이면 짧은 결과 연출(글 2~4줄 + 그림 + 소리).
// 확률은 보이지 않는다. 대신 계획 화면의 단서 줄(구름, 종소리, 안내인의 말버릇)로 판단할 수 있다.
// 근거 증언: #2 #4 #5 #6 #9 #10 #15 #17 (research/INTERVIEWS.md)
import { josa } from './josa.js';

const J = josa;
const by = (run, o) => (run.char in o ? o[run.char] : o._);

// 계획 화면을 열 때 한 번 정하는 단서(판마다 다르다)
export function planClues(run, id) {
  run.planClues ||= {};
  if (run.planClues[id]) return run.planClues[id];
  const r = run.rng;
  const c = id === 'river'
    ? { sky: r() < 0.55 ? 'low' : 'clear', bell: r() < 0.5, guideTell: r() < 0.5 ? 'a' : 'b' }
    : { crowd: r() < 0.5, driverTell: r() < 0.5 ? 'a' : 'b', ladyTell: r() < 0.5 };
  run.planClues[id] = c;
  return c;
}

export const PLANS = {
  // ---------------- 강 앞 ----------------
  river: {
    id: 'river', title: '건너기 계획', place: '강가',
    testimony: [2, 4, 5, 6, 9, 10, 15, 17],
    art: run => by(run, { boy: 'boy_scene1', crutch: 'crutch_scene1', _: 'river_night' }),
    lines: (run, c) => [
      by(run, {
        crutch: '물이 불었다. 형이 물살을 오래 들여다본다.',
        mother: `얼음은 단단하다. ${run.comp}의 입김이 하얗게 흩어진다.`,
        elder: '얼음은 단단하다. 어머니가 "오늘 가자"고 속삭인다.',
        _: '얼음은 아직 단단하다. 오늘 밤도 건널 수는 있다.',
      }),
      c.sky === 'low' ? '구름이 낮게 깔렸다. 바람에 물 냄새가 섞여 있다.' : '별이 맑다. 내일도 맑을지 모른다.',
      c.bell ? '어젯밤 자정에 초소 쪽에서 종이 두 번 울렸다. 그 뒤 한동안 불빛이 하나 비었다.' : '초소 쪽은 밤새 조용했다. 언제 사람이 바뀌는지 모른다.',
    ],
    rows: [
      {
        id: 'when', label: '언제',
        options: () => [
          { id: 'tonight', label: '오늘 밤', sub: '기다리지 않는다' },
          { id: 'rain', label: '비 오는 밤까지', sub: '하루 · 온기 −1' },
          { id: 'shift', label: '교대 시간까지', sub: '자정 넘어까지 · 같은 밤' },
        ],
      },
      {
        id: 'where', label: '어디로',
        options: run => [
          { id: 'wide', label: '넓고 얼어붙은 곳', sub: '단단하다 · 멀다' },
          { id: 'trib', label: '좁은 지류', sub: '가깝다 · 덜 얼었다' },
          { id: 'bribe', label: '안내인이 아는 길', sub: '돈 2 · 경비 하나가 비켜 준다', req: r => r.res.money >= 2 },
        ],
      },
      {
        id: 'pack', label: '짐',
        options: run => run.flags.heavy
          ? [{ id: 'keep', label: '식량 자루를 진다', sub: '무겁다 · 얇은 얼음은 못 간다' }, { id: 'drop', label: '자루를 두고 간다', sub: '온기 −1 · 가벼워진다' }]
          : [{ id: 'light', label: '가볍게 간다', sub: '그대로' }, { id: 'stones', label: '강돌 하나를 주머니에', sub: '퍼즐에서 돌 +1' }],
      },
      {
        id: 'trust', label: '누구를 믿을까', when: p => p.where === 'bribe',
        options: (run, c) => [
          { id: 'a', label: '말이 많은 안내인', sub: c.guideTell === 'a' ? '"돈은 지금 다 줘야 해."' : '"반은 건너편에서 받지."' },
          { id: 'b', label: '말이 없는 안내인', sub: c.guideTell === 'b' ? '"돈은 지금 다 줘야 해."' : '"반은 건너편에서 받지."' },
        ],
      },
    ],
    defaults: run => ({ when: 'tonight', where: 'wide', pack: run.flags.heavy ? 'keep' : 'light', trust: 'a' }),
    // 숨은 확률(단서로 판단 가능): 비는 구름이 낮으면 85%, 맑으면 35% · 교대는 종소리를 들었으면 85%, 아니면 45%
    // 하루를 기다리면 25%로 순찰이 는다(비가 와도 경비가 두 칸을 본다) · 매수 배신은 '돈 먼저'인 안내인 60%, 아니면 15%(앞사람 말이 있으면 10%)
    odds: (run, c, p) => ({
      rain: c.sky === 'low' ? 0.85 : 0.35,
      shift: c.bell ? 0.85 : 0.45,
      alert: 0.25,
      betray: run.clues?.guide ? 0.1 : ((p.trust === c.guideTell) ? 0.6 : 0.15),
    }),
    resolve(run, p, rng) {
      const c = planClues(run, 'river');
      const o = this.odds(run, c, p);
      const out = { cond: {}, text: [], delta: {}, sfx: [], art: null, tags: [] };
      const d = out.delta;
      // 언제
      if (p.when === 'rain') {
        run.day += 1; d.warmth = (d.warmth || 0) - 1;
        if (rng() < o.rain) { out.cond.rain = true; out.text.push('갈대 속에서 하루를 보냈다. 자정 무렵, 가는 비가 내리기 시작했다.'); out.tags.push('비 · 빛이 한 칸 짧고 경비는 한 칸만 본다'); out.sfx.push('rain'); }
        else { out.text.push('하루를 기다렸지만 비는 오지 않았다. 하늘은 다시 맑다.'); out.tags.push('비는 오지 않았다'); }
        if (rng() < o.alert) { out.cond.alert = true; out.text.push('저녁에 순찰이 한 번 더 돌았다. 경비들이 등불을 더 오래 든다.'); out.tags.push('순찰 강화 · 경비가 두 칸을 본다'); }
      } else if (p.when === 'shift') {
        if (rng() < o.shift) { out.cond.shift = true; out.text.push('자정. 종이 두 번 울리고, 얼음 위 불빛 하나가 초소 쪽으로 걸어갔다.'); out.tags.push('교대 · 경비 하나가 빠졌다'); out.sfx.push('bell'); }
        else { out.text.push('자정이 지나도 종은 울리지 않았다. 아무도 자리를 뜨지 않았다.'); out.tags.push('교대는 없었다'); }
      } else out.text.push(by(run, { mother: `"지금 가자." ${run.comp}의 손을 쥔다.`, _: '오늘 밤 간다. 기다릴수록 추워진다.' }));
      // 어디로
      if (p.where === 'trib') {
        out.cond.trib = true; d.warmth = (d.warmth || 0) + 1;
        out.text.push('둑을 따라 내려가 좁은 지류로 갔다. 가깝지만, 얼음 아래로 물소리가 들린다.');
        out.tags.push('지류 · 얇은 얼음이 많다 · 가까워서 온기 +1');
      } else if (p.where === 'bribe') {
        d.money = (d.money || 0) - 2;
        if (rng() < o.betray) {
          out.betrayed = true;
          out.text.push('돈을 건넸다. 안내인은 "여기서 기다려" 하고 둑 너머로 사라졌다. 돌아오지 않았다.');
          out.text.push('초소에는 그대로 사람이 서 있었다.');
          out.tags.push('배신 · 경비는 그대로다'); out.sfx.push('caught');
          out.learn = 'guide';
        } else {
          out.cond.bribe = true;
          out.text.push('안내인이 말한 대로, 둑의 틈을 지키던 경비가 등을 돌리고 담배를 문다.');
          out.tags.push('매수 · 경비 하나가 비켜 섰다');
        }
      }
      // 짐
      if (p.pack === 'drop') { run.flags.heavy = false; d.warmth = (d.warmth || 0) - 1; out.text.push('식량 자루를 갈대 속에 묻었다. 어깨가 가볍고, 배가 고프다.'); }
      else if (p.pack === 'stones') { out.cond.stones = 1; out.tags.push('주머니에 강돌 하나'); }
      if (out.cond.rain) run.flags.rain = true; else run.flags.rain = false;
      out.cond.note = out.cond.bribe ? '매수한 경비는 등을 돌리고 섰다(판에 없다).' : out.cond.shift ? '교대 시간. 경비 하나가 자리를 비웠다.' : null;
      out.art = out.cond.rain ? 'river_night' : null;
      return out;
    },
  },

  // ---------------- 검문소 앞 (퍼즐 없음 → 결과 연출) ----------------
  city: {
    id: 'city', title: '검문소 앞', place: '국경 너머 · 정류장',
    testimony: [4, 6, 11, 13, 16],
    art: () => 'city_edge',
    lines: (run, c) => [
      '도시로 가는 길에 검문이 있다고 했다. 버스는 하루 두 번.',
      c.crowd ? '첫차에는 장 보러 가는 사람들로 늘 붐빈다고 한다.' : '요즘은 첫차도 한산하다고 한다. 장이 서지 않는다.',
      c.driverTell === 'a' ? '트럭 운전수 하나가 짐칸을 보여 주지 않는다.' : '트럭 운전수 하나가 짐칸 문을 열어 보이며 값을 먼저 묻지 않는다.',
    ],
    rows: [
      {
        id: 'when', label: '언제',
        options: () => [
          { id: 'first', label: '첫차', sub: '사람 속에 섞인다' },
          { id: 'last', label: '막차', sub: '어둡다 · 사람이 적다' },
          { id: 'wait', label: '하루 더 숨는다', sub: '온기 −1 · 검문이 바뀔지도' },
        ],
      },
      {
        id: 'how', label: '어떻게',
        options: () => [
          { id: 'bus', label: '버스', sub: '검문을 견딘다' },
          { id: 'truck', label: '트럭 짐칸', sub: '돈 1 · 검문을 피한다', req: r => r.res.money >= 1 },
          { id: 'walk', label: '산길로 걸어서', sub: '체력 −1 · 밤바람' },
        ],
      },
      {
        id: 'pack', label: '짐',
        options: () => [
          { id: 'keep', label: '보따리를 든다', sub: '눈에 띈다' },
          { id: 'drop', label: '보따리를 버린다', sub: '갈아입을 옷도 버린다' },
        ],
      },
      {
        id: 'trust', label: '누구를 믿을까', when: p => p.how === 'bus',
        options: (run, c) => [
          { id: 'lady', label: '옆자리 아주머니에게 표를', sub: c.ladyTell ? '자꾸 운전석 쪽을 본다' : '말없이 사탕을 하나 건넨다' },
          { id: 'self', label: '내가 산다', sub: '말투가 들킬 수 있다' },
        ],
      },
    ],
    defaults: () => ({ when: 'first', how: 'bus', pack: 'keep', trust: 'self' }),
    // 숨은 확률: 첫차 붐빔(단서)이면 검문이 짧다 · 트럭 배신은 짐칸을 안 보여 준 운전수(단서 a)면 55%, 아니면 12%
    // 산길: 막차·하루 더면 추위 40% · 아주머니: 운전석을 자꾸 보면 30%로 표를 산 걸 일러바친다(검문이 길어진다)
    odds: (run, c, p) => ({ truckBetray: c.driverTell === 'a' ? 0.55 : 0.12, walkCold: p.when === 'first' ? 0.15 : 0.4, ladyBad: c.ladyTell ? 0.3 : 0.05, waitQuiet: 0.5 }),
    resolve(run, p, rng) {
      const c = planClues(run, 'city');
      const o = this.odds(run, c, p);
      const out = { text: [], delta: {}, sfx: [], art: 'city_edge', route: p.how, bus: { holdMul: 1, note: null }, tags: [] };
      const d = out.delta;
      if (p.when === 'wait') { run.day += 1; d.warmth = (d.warmth || 0) - 1; }
      if (p.how === 'truck') {
        d.money = (d.money || 0) - 1;
        out.art = 'city_edge';
        if (rng() < o.truckBetray) {
          out.art = 'bus_checkpoint';
          out.route = 'bus'; out.betrayed = true;
          out.text.push('짐칸 문이 닫혔다. 한 시간쯤 달렸을까, 트럭이 섰다.', '"여기서 내려. 더는 못 가." 검문소 불빛이 바로 앞이었다.', '돈은 돌려받지 못했다. 버스 정류장까지 걸었다.');
          out.sfx.push('caught'); out.learn = 'truck';
          out.tags.push('배신 · 결국 버스');
        } else {
          out.text.push('짐칸의 어둠 속에서 세 시간. 트럭이 두 번 섰고, 두 번 다시 출발했다.', '문이 열렸을 때 도시의 불빛이 보였다.');
          out.sfx.push('engine'); out.tags.push('검문을 피했다');
        }
      } else if (p.how === 'walk') {
        d.stamina = (d.stamina || 0) - 1;
        out.art = 'cornfield';
        out.text.push('산길로 돌았다. 검문소 불빛이 발아래에서 작아졌다.');
        if (rng() < o.walkCold) { d.warmth = (d.warmth || 0) - 1; out.text.push('능선에서 바람이 들이쳤다. 밤이 너무 길었다.'); out.tags.push('추웠다'); }
        else out.text.push(by(run, { elder: '어머니가 등에서 "다 왔나" 하고 물었다. 아직이라고 했다.', _: '새벽에 도시 변두리의 개 짖는 소리를 들었다.' }));
        out.sfx.push('footsteps');
        out.tags.push('검문을 피했다');
      } else {
        out.art = 'bus_checkpoint';
        let mul = 1;
        if (p.when === 'first') { mul *= c.crowd ? 0.65 : 0.9; out.text.push(c.crowd ? '첫차는 장꾼들로 붐볐다. 보따리 사이에 섞여 앉았다.' : '첫차는 한산했다. 빈자리가 많아 오히려 눈에 띈다.'); }
        else if (p.when === 'last') { mul *= 1.25; out.text.push('막차. 승객은 셋뿐이다. 창밖이 어둡다.'); }
        else { if (rng() < o.waitQuiet) { mul *= 0.6; out.text.push('하루를 숨어 기다렸다. 오늘은 검문이 느슨하다는 말이 돌았다.'); out.tags.push('느슨한 검문'); } else out.text.push('하루를 숨어 기다렸다. 검문은 그대로였다.'); }
        if (p.pack === 'keep') mul *= 1.15; else { mul *= 0.85; out.text.push('보따리는 정류장 뒤 도랑에 버렸다. 빈손이 오히려 덜 떨렸다.'); }
        if (p.trust === 'lady') {
          if (rng() < o.ladyBad) { mul *= 1.3; out.bus.note = { name: '옆자리 아주머니', text: '(표를 사 준 그 여자가 운전수에게 뭔가 속삭였다.)' }; out.tags.push('누군가 귀띔했다'); }
          else { mul *= 0.85; out.text.push('아주머니가 표를 사 와서 손에 쥐여 주었다. 아무것도 묻지 않았다.'); }
        }
        out.bus.holdMul = mul;
        out.tags.push(mul < 0.95 ? '검문이 짧을 것 같다' : mul > 1.1 ? '검문이 길 것 같다' : '');
      }
      out.tags = out.tags.filter(Boolean);
      return out;
    },
  },
};

// 계획 고르기: 보이는 선택지(조건 충족)만
export function visibleRows(run, planId, picks) {
  const P = PLANS[planId];
  const c = planClues(run, planId);
  return P.rows.filter(r => !r.when || r.when(picks)).map(r => ({ ...r, opts: r.options(run, c).map(o => ({ ...o, ok: !o.req || o.req(run) })) }));
}

export function applyPlan(run, planId, picks, rng) {
  const P = PLANS[planId];
  const res = P.resolve(run, picks, rng);
  run.plan[planId] = planId === 'river' ? { ...res.cond, picks } : { route: res.route, bus: res.bus, picks };
  if (res.learn && !run.learned.includes(res.learn)) run.learned.push(res.learn);
  return res;
}
