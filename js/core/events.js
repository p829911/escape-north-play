// 사건 카드 데이터 (DOM 없음). 공통 사건은 인물마다 문장·선택지·결과가 달라진다.
// 고유 사건은 for: [인물]. 문장은 여러 증언의 감각을 섞어 바꾼 것이다(단일 증언을 그대로 옮기지 않는다).
// choice.effect(run) → { text:[...], delta:{money,warmth,stamina} }
import { charById } from './characters.js';
import { josa } from './josa.js';

const cid = run => run.char;
const by = (run, m) => (cid(run) in m ? m[cid(run)] : m._);
const J = (w, a, b) => w + josa(w, a, b);
export function learnKey(run, key) { if (!run.learned.includes(key)) run.learned.push(key); }

export const EVENTS = {
  // ======================= 공통: 마을 =======================
  v_money: {
    section: 'village', art: 'village', place: '마을 · 집', title: '돈', testimony: [3, 11, 16],
    text: run => [by(run, {
      boy: '역 앞에서 짐을 날라 모은 지폐 몇 장.',
      mother: '꼬깃한 지폐 몇 장. 딸이 잠든 사이 세어 본다.',
      crutch: '형이 장터에서 바꿔 온 지폐. 반은 형이, 반은 내가.',
      elder: '어머니가 이불 속에서 꺼낸 돈. 오래 접혀 종이가 부드럽다.',
    }), '찾는 사람은 늘 같은 곳부터 뒤진다.'],
    choices: run => [
      { label: '신발 밑창에', effect: r => { r.flags.moneyAt = 'shoe'; return { text: ['밑창을 뜯고 다시 붙였다. 걸을 때마다 종이가 느껴진다.'] }; } },
      { label: '옷 솔기 안에', effect: r => { r.flags.moneyAt = 'seam'; return { text: [by(r, { mother: '바늘로 한 땀씩. 딸의 솜옷 안쪽에도 한 장.', _: '바늘로 한 땀씩. 손이 떨려 두 번 찔렸다.' })] }; } },
      ...(cid(run) === 'crutch' ? [{ label: '목발 속 빈 곳에', sub: '아무도 목발은 뒤지지 않는다', effect: r => { r.flags.moneyAt = 'crutch'; return { text: ['나무 속을 파내고 말아 넣었다. 목발이 조금 무거워졌다.'] }; } }] : []),
      ...(cid(run) === 'elder' ? [{ label: '어머니 버선 속에', effect: r => { r.flags.moneyAt = 'seam'; return { text: ['어머니가 발가락을 오므리며 웃었다. "간지럽다."'] }; } }] : []),
      { label: '짐 속에', effect: r => { r.flags.moneyAt = 'pack'; return { text: ['꺼내기 쉬운 곳. 잃기도 쉬운 곳.'] }; } },
    ],
  },
  v_neighbor: {
    section: 'village', art: 'village', place: '마을 · 골목', title: '옆집 창', testimony: [1, 11],
    text: run => ['옆집 창에 불이 켜진다. 창호지에 그림자 하나.', by(run, {
      mother: `${J(run.comp, '가', '이')} 손을 흔들려 한다.`,
      elder: '등 뒤에서 어머니가 옆집 사람 이름을 부르려 한다.',
      crutch: '목발 끝이 얼어붙은 돌을 긁는다. 소리가 크다.',
      _: '발밑의 눈이 사각거린다. 소리가 크다.',
    })],
    choices: run => [
      { label: '그림자가 사라질 때까지 기다린다', sub: '온기 −1', effect: () => ({ text: ['손가락이 굳을 때까지 담 밑에 있었다. 불이 꺼졌다.'], delta: { warmth: -1 } }) },
      { label: by(run, { mother: '딸의 손을 내리고 지나간다', elder: '어머니 입을 손으로 막고 지나간다', _: '고개 숙이고 지나간다' }), effect: r => {
        if (r.rng() < 0.5) return { text: ['창이 열렸다 닫혔다. 아무도 부르지 않았다.'] };
        return { text: ['창이 열렸다. "늦었네." 그 말뿐이었다.', '그 사람도 무언가를 알고, 모르는 척했다.'], delta: { stamina: -1 } };
      } },
    ],
  },
  v_night: {
    section: 'village', art: 'village', place: '마을 · 떠나기 전 밤', title: '떠나기 전 밤', testimony: [4, 5],
    text: run => ['문은 소리 없이 열어야 한다.', by(run, {
      boy: '두고 갈 것이 없다는 게 이상하게 가볍다.',
      mother: `${run.comp}에게 신발을 두 켤레 겹쳐 신겼다.`,
      crutch: '형이 목발 끝에 헝겊을 감아 준다. 소리가 줄었다.',
      elder: '어머니가 부엌 쪽을 오래 돌아본다.',
    })],
    choices: run => [
      { label: '문틈에 편지를 둔다', sub: '누군가는 알 것이다', effect: r => { r.flags.letter = true; return { text: ['접은 종이 한 장. 이름은 쓰지 않았다.'] }; } },
      cid(run) === 'elder'
        ? { label: '어머니 약봉지를 챙긴다', sub: '체력 +1', effect: () => ({ text: ['마른 풀 냄새가 나는 봉지. 주머니가 불룩해졌다.'], delta: { stamina: +1 } }) }
        : { label: '식량을 더 챙긴다', sub: '짐이 무거워진다(무게 +1)', effect: r => { r.flags.heavy = true; return { text: ['옥수수 가루 한 자루. 어깨가 내려앉는다.'], delta: { warmth: +2 } }; } },
      { label: '그냥 나선다', effect: () => ({ text: ['뒤를 돌아보지 않았다.'], delta: { stamina: +1 } }) },
    ],
  },

  // ======================= 공통: 강 =======================
  r_bank: {
    section: 'river', art: run => by(run, { boy: 'boy_scene1', _: 'river_night' }), place: '강가', title: '강가', testimony: [2, 5, 9, 17],
    text: run => ['구름이 낮다. 내일 밤엔 비가 올지도 모른다.', by(run, {
      mother: '얼음은 아직 단단하다. 딸의 입김이 하얗게 흩어진다.',
      elder: '얼음은 단단하다. 어머니가 "오늘 가자"고 속삭인다.',
      _: '얼음은 아직 단단하다. 오늘 밤도 건널 수는 있다.',
    })],
    note: run => run.clues.rain || run.clues.light,
    choices: () => [
      { label: '비를 기다린다', sub: '하루 · 온기 −1 · 빛이 짧아진다', effect: r => { r.flags.rain = true; r.day += 1; learnKey(r, 'rain'); return { text: ['갈대 속에서 하루를 보냈다. 자정 무렵, 가는 비가 내리기 시작했다.', '빛이 빗줄기에 흩어진다.'], delta: { warmth: -1 } }; } },
      { label: '오늘 밤 건넌다', effect: r => { r.flags.rain = false; return { text: ['하늘은 맑다. 탐조등이 멀리까지 닿는다.'] }; } },
    ],
  },

  // ======================= 공통: 국경 너머 =======================
  c_door: {
    section: 'city', art: run => by(run, { boy: 'boy_scene2', _: 'stranger_door' }), place: '국경 너머 · 마을 끝', title: '불 켜진 문', testimony: [1, 3, 7],
    text: run => ['문이 열리고, 낯선 여자가 바구니를 내민다. 삶은 달걀이 열 개 남짓.', by(run, {
      mother: `${run.comp}는 달걀에서 눈을 떼지 못한다. 여자는 아이 나이를 묻는다.`,
      elder: '여자는 어머니를 보고 아랫목이 비었다고 한다.',
      crutch: '여자의 눈이 목발에 오래 머문다.',
      _: '알아들을 수 있는 말로, 들어와 몸을 녹이라고 한다.',
    })],
    clue: run => run.truth.egg === 'kind'
      ? '그녀의 손등은 트고 갈라져 있다. 안쪽에서 아이가 기침한다.'
      : '그녀는 몇 살이냐고 두 번 묻는다. 골목 끝에 시동 걸린 트럭이 서 있다.',
    note: run => run.clues.egg,
    choices: () => [
      { label: '들어가 하룻밤 묵는다', effect: r => {
        if (r.truth.egg === 'kind') return { text: [by(r, { elder: '어머니가 아랫목에서 오랜만에 코를 골았다.', mother: '딸은 달걀 두 개를 쥔 채 잠들었다.', _: '따뜻한 바닥. 오랜만에 깊이 잤다.' }), '아침에 그녀는 길을 하나 알려 주었다.'], delta: { warmth: +2, stamina: +1 } };
        learnKey(r, 'egg');
        const lost = r.flags.moneyAt === 'seam' || r.flags.moneyAt === 'crutch' ? 0 : r.flags.moneyAt === 'shoe' ? -1 : -r.res.money;
        const t = ['밤중에 문밖에서 낯선 남자의 목소리가 났다. 방문은 밖에서 잠겨 있었다.', by(r, {
          mother: `${J(r.comp, '를', '을')} 안고 뒷창으로 나왔다. 달걀 바구니는 두고 왔다.`,
          elder: '어머니를 업고 뒷창 아래로 먼저 내려 드렸다. 무릎이 꺾였다.',
          crutch: '형이 창틀을 뜯었다. 목발을 먼저 던지고 기어 나왔다.',
          _: '뒷창으로 나왔다. 달걀 바구니는 두고 왔다.' })];
        if (lost < 0) t.push(r.flags.moneyAt === 'pack' ? '짐 속의 돈은 없었다.' : '신발 한 짝을 두고 나왔다.');
        else t.push(r.flags.moneyAt === 'crutch' ? '목발 속 돈은 그대로였다.' : '솔기 속 돈은 그대로였다.');
        return { text: t, delta: { stamina: -2, money: lost } };
      } },
      { label: '달걀만 받고 떠난다', effect: r => ({ text: ['달걀은 아직 따뜻했다.', by(r, { mother: '딸이 껍질째 깨물었다. 고향에서는 하나를 셋이 나눠 먹었다.', elder: '어머니가 노른자를 아들 입에 먼저 넣어 주었다.', _: '고향에서는 하나를 셋이 나눠 먹었다.' })], delta: { warmth: +1 } }) },
      { label: '고개 숙이고 지나간다', effect: () => ({ text: ['고맙다는 말도 하지 못했다.'], delta: { warmth: -1 } }) },
    ],
  },
  c_corn: {
    section: 'city', art: run => by(run, { elder: 'elder_scene2', _: 'cornfield' }), place: '국경 너머 · 옥수수밭', title: '옥수수밭', testimony: [5],
    text: run => ['키 큰 줄기 사이는 밖에서 보이지 않는다.', by(run, { elder: '밭 끝에 문짝 떨어진 헛간. 어머니를 눕힐 자리가 있다.', _: '밭 끝에 문짝이 떨어진 창고가 있다.' })],
    choices: run => [
      { label: '창고에서 잔다', sub: '온기 −1 · 체력 +2', effect: r => ({ text: [by(r, { elder: '이불 한 채를 둘이 나눠 덮었다. 어머니의 숨이 목덜미에 닿았다.', mother: '마른 옥수수를 씹어 딸 입에 넣어 주었다.', _: '마른 옥수수를 그대로 씹었다. 지붕에 비가 샜다.' }), '아무도 오지 않았다.'], delta: { warmth: -1, stamina: +2 } }) },
      { label: '밤새 걷는다', sub: '체력 −1', effect: () => ({ text: ['멈추면 잠들 것 같았다. 새벽에 큰길이 보였다.'], delta: { stamina: -1 } }) },
    ],
  },
  c_truck: {
    section: 'city', art: 'city_edge', place: '국경 너머 · 길가', title: '트럭', testimony: [4, 7, 16],
    text: run => ['도시까지 태워 주겠다는 남자. 짐칸에 사람이 숨을 자리가 있다고 한다.', by(run, { crutch: '그는 목발을 보고 값을 한 번 더 부른다.', elder: '그는 노인은 짐칸이 춥다고 웃는다.', _: '' })].filter(Boolean),
    clue: run => run.truth.truck === 'kind'
      ? '그는 돈은 도착하면 달라고 한다. 운전석에 아이 신발이 놓여 있다.'
      : '그는 돈을 먼저 달라고 한다. 짐칸 문에 바깥 자물쇠가 달려 있다.',
    note: run => run.clues.truck,
    choices: () => [
      { label: '돈을 내고 탄다', sub: '돈 −2', req: r => r.res.money >= 2, effect: r => {
        if (r.truth.truck === 'kind') return { text: ['짐칸에서 네 시간. 아무도 문을 열지 않았다.', '내려 준 곳은 버스 정류장 앞이었다.'], delta: { money: -2, warmth: +1, stamina: +1 } };
        learnKey(r, 'truck');
        return { text: ['짐칸 문이 밖에서 잠겼다. 트럭은 도시를 지나쳐 달렸다.', by(r, { mother: `주유소에서 문이 잠깐 열린 틈에, ${r.comp}의 손을 잡고 뛰었다.`, elder: '주유소에서 문이 열린 틈에 어머니를 업고 내렸다. 아무도 쫓지 않았다. 노인은 쫓을 값이 없다는 듯이.', crutch: '형이 먼저 뛰어내려 나를 받아 냈다.', _: '주유소에서 문이 잠깐 열린 틈에 뛰었다.' })], delta: { money: -2, stamina: -2 } };
      } },
      { label: '거절하고 걷는다', sub: '온기 −1 · 체력 −1', effect: () => ({ text: ['국도 옆 배수로를 따라 걸었다. 차가 지날 때마다 엎드렸다.'], delta: { warmth: -1, stamina: -1 } }) },
    ],
  },
  c_market: {
    section: 'city', art: 'boy_scene2', place: '국경 너머 · 장터 뒤', title: '장터 뒤', testimony: [1],
    text: run => ['자루를 날라 주면 국수 한 그릇을 준다는 가게.', '주인이 말투를 듣고 어디서 왔냐고 묻는다.'],
    choices: run => [
      { label: cid(run) === 'crutch' ? '형이 자루를 지고, 나는 셈을 본다' : cid(run) === 'elder' ? '어머니를 문간에 앉혀 두고 자루를 진다' : '말없이 자루를 진다', sub: '체력 −1 · 온기 +2', effect: r => ({ text: ['대답 대신 고개만 끄덕였다. 주인은 더 묻지 않았다.', by(r, { mother: '국수 국물을 딸이 다 마셨다.', elder: '어머니가 국수를 반만 먹고 그릇을 밀어 주었다.', _: '국수는 뜨거웠다. 손이 먼저 녹았다.' })], delta: { stamina: -1, warmth: +2 } }) },
      { label: '못 알아들은 척 지나간다', effect: () => ({ text: ['등 뒤에서 주인이 혀를 찼다.'] }) },
    ],
  },
  c_well: {
    section: 'city', art: 'city_edge', place: '국경 너머 · 우물가', title: '우물가', testimony: [4, 11, 13],
    text: () => ['물 긷는 여자가 혼잣말처럼 말한다.', '"새벽 버스엔 사람이 올라탄다. 눈 뜨고 있는 사람한테 말을 건다."'],
    choices: run => [
      { label: '고개를 숙여 고맙다고 한다', effect: r => { r.flags.busTip = true; return { text: ['여자는 대답 없이 물통을 들고 갔다.', '버스에서는 눈을 감고 있기로 했다.'] }; } },
      { label: '물 한 바가지를 청한다', sub: '온기 +1', effect: () => ({ text: ['물이 이가 시리게 찼다. 그래도 삼켰다.'], delta: { warmth: +1 } }) },
    ],
  },
  c_ditch: {
    section: 'city', art: 'city_edge', place: '국경 너머 · 국도', title: '헤드라이트', testimony: [6, 13],
    text: run => ['국도 저편에서 불빛 두 개가 다가온다.', by(run, { elder: '어머니를 업은 채로는 빨리 엎드릴 수 없다.', crutch: '목발로는 배수로에 빨리 내려갈 수 없다.', mother: '딸이 불빛을 보고 멈춰 선다.', _: '길가에는 얕은 배수로뿐이다.' })],
    choices: run => [
      { label: '배수로에 엎드린다', sub: '온기 −1', effect: r => ({ text: [by(r, { mother: '딸을 몸 아래 넣고 엎드렸다. 얼음물이 배로 스몄다.', elder: '어머니를 먼저 내려놓고 그 위를 덮었다.', _: '얼음물이 배로 스몄다.' }), '불빛이 머리 위를 지나갔다.'], delta: { warmth: -1 } }) },
      { label: '길가 나무 뒤로 걷는다', effect: r => r.rng() < 0.6
        ? { text: ['불빛이 지나갔다. 차는 서지 않았다.'] }
        : { text: ['차가 속도를 줄였다. 한참 뒤에 다시 달려갔다.', '숨을 너무 오래 참았다.'], delta: { stamina: -1 } } },
    ],
  },

  // ======================= 소년 =======================
  b_station: {
    for: ['boy'], section: 'village', art: 'char_boy', place: '마을 · 역 앞', title: '역 앞 계단', testimony: [8],
    text: () => ['같이 계단에서 자던 아이 셋이 아직 자고 있다.', '주머니에 언 빵이 한 덩이.'],
    choices: () => [
      { label: '빵을 쪼개 두고 간다', sub: '체력 +1', effect: r => { r.flags.sharedBread = true; return { text: ['제일 작은 아이 손에 쥐여 주었다. 아이는 깨지 않았다.', '배는 고팠지만 발걸음이 가벼웠다.'], delta: { stamina: +1 } }; } },
      { label: '말없이 일어선다', effect: () => ({ text: ['계단 아래로 내려가며 한 번도 돌아보지 않았다.'] }) },
    ],
  },
  b_stone: {
    for: ['boy'], section: 'river', art: 'boy_scene1', place: '강가 · 둑 아래', title: '돌', testimony: [9, 3],
    text: () => ['사흘째 먹은 것이 없다.', '눈 위의 둥근 흰 돌이 자꾸 달걀로 보인다.'],
    choices: () => [
      { label: '주머니에 넣는다', effect: () => ({ text: ['돌은 주머니 속에서 오래 차가웠다.', '그래도 손을 넣으면 뭔가를 쥔 것 같았다.'], delta: { stamina: +1 } }) },
      { label: '깨물어 본다', sub: '온기 −1', effect: () => ({ text: ['이가 시렸다. 웃음이 났다.', '웃은 게 언제였는지 생각나지 않았다.'], delta: { warmth: -1, stamina: +1 } }) },
    ],
  },
  b_shoes: {
    for: ['boy'], section: 'river', art: 'river_night', place: '강 건너 · 둑', title: '신발 한 짝', testimony: [4],
    text: () => ['얼음 가장자리 진흙에 신발 한 짝이 빠졌다.', '발가락에 감각이 없다.'],
    choices: r => [
      { label: '소매를 찢어 발을 감는다', sub: '온기 −1', effect: () => ({ text: ['천이 금세 젖었다. 그래도 맨발보다 나았다.'], delta: { warmth: -1 } }) },
      { label: '진흙을 파서 꺼낸다', sub: '체력 −1', effect: rr => ({ text: ['손톱이 깨졌다. 신발 안에서 얼음이 서걱거렸다.', rr.flags.moneyAt === 'shoe' ? '밑창 속 지폐는 젖었지만 그대로였다.' : ''].filter(Boolean), delta: { stamina: -1 } }) },
    ],
  },
  b_doors: {
    for: ['boy'], section: 'city', art: 'stranger_door', place: '국경 너머 · 아무 집', title: '아무 집 문', testimony: [8, 1],
    text: () => ['길을 모른다. 아무 집 문이나 두드려 물을 수밖에 없다.', '세 번째 집에서 개가 짖는다.'],
    choices: () => [
      { label: '문을 두드린다', effect: r => r.rng() < 0.5
        ? { text: ['문이 열리자마자 빗자루가 날아왔다.', '쫓겨나며 들은 말 한마디가 길이 되었다. "큰길은 저쪽이야."'], delta: { stamina: -1, warmth: +1 } }
        : { text: ['할머니가 문틈으로 감자 두 알을 내밀고 바로 닫았다.'], delta: { warmth: +1 } } },
      { label: '해가 질 때까지 기다린다', sub: '온기 −1', effect: () => ({ text: ['어두워지자 길이 오히려 잘 보였다. 불빛이 많은 쪽이 도시다.'], delta: { warmth: -1 } }) },
    ],
  },
  b_train: {
    for: ['boy'], section: 'city', art: 'city_edge', place: '국경 너머 · 철길', title: '화물열차', testimony: [8, 9, 13],
    text: () => ['멈춰 선 화물열차. 바퀴 사이에 몸 하나 매달릴 틈이 있다.', '역무원 손전등이 칸마다 비친다.'],
    choices: () => [
      { label: '바퀴 사이에 매달린다', sub: '체력 −2 · 하루를 번다', effect: r => ({ text: ['쇠가 울리는 소리 속에서 몇 시간을 버텼다. 손가락이 쇠에 붙었다.', '열차가 멈췄을 때, 도시 냄새가 났다.'], delta: { stamina: -2, warmth: +1 } }) },
      { label: '철길을 따라 걷는다', sub: '하루 · 온기 −1', effect: r => { r.day += 1; return { text: ['침목 수를 세다가 잊어버렸다. 밤이 두 번 바뀌었다.'], delta: { warmth: -1 } }; } },
    ],
  },

  // ======================= 엄마와 딸 =======================
  m_lie: {
    for: ['mother'], section: 'village', art: 'char_mother', place: '마을 · 집', title: '딸에게 하는 말', testimony: [17, 4],
    text: run => [`${run.comp}가 묻는다. "어디 가?"`, '대답에 따라 아이는 다르게 걷는다.'],
    choices: run => [
      { label: '"할머니 집에 가."', effect: r => ({ text: ['아이는 할머니 집이 이렇게 먼 줄 몰랐다.', '그래도 묻지 않았다.'] }) },
      { label: '"숨바꼭질이야. 들키면 지는 거야."', effect: r => { r.flags.game = true; return { text: ['아이 눈이 반짝였다. 숨는 건 잘한다고 했다.', '그 말이 가슴에 걸렸다.'] }; } },
      { label: '"멀리 가. 돌아오지 않을 거야."', effect: r => ({ text: ['아이는 한참 엄마 얼굴을 보다가, 제 신발 끈을 스스로 묶었다.'], delta: { stamina: +1 } }) },
    ],
  },
  m_light: {
    for: ['mother'], section: 'river', art: 'mother_scene1', place: '강 · 지류', title: '가장 가벼운 사람', testimony: [3, 4],
    text: run => ['이 지류는 덜 얼었다. 가운데 얼음이 희게 금 가 있다.', `엄마는 무겁고, ${J(run.comp, '는', '은')} 가볍다.`],
    choices: run => [
      { label: `${J(run.comp, '를', '을')} 먼저 보낸다`, sub: '다음 강에서 손을 놓는다', effect: r => { r.flags.girlFirst = true; return { text: ['"엄마 안 보고 가. 건너편에서 기다려."', '작은 등이 얼음 위로 멀어졌다. 숨을 쉴 수 없었다.'] }; } },
      { label: '손을 놓지 않고 돌아간다', effect: () => ({ text: ['멀어도 같이 간다. 손이 저릴 때까지 쥐었다.'] }) },
    ],
  },
  m_feet: {
    for: ['mother'], section: 'river', art: 'river_night', place: '강 건너 · 둑', title: '언 발', testimony: [4, 3],
    text: run => [`${run.comp}의 발이 하얗다. 아프다고 하지 않는다. 그게 더 무섭다.`],
    choices: run => [
      { label: '품에 넣고 비벼 준다', sub: '온기 −1', effect: () => ({ text: ['발이 천천히 붉어졌다. 아이가 그제야 울었다.'], delta: { warmth: -1 } }) },
      { label: '목도리로 감싼다', sub: '목도리를 딸에게', effect: r => { r.flags.scarfGirl = true; return { text: ['주황 목도리가 작은 발을 두 번 감았다.', '목이 시렸지만, 그 색이 아이 쪽에 있는 게 좋았다.'], delta: { warmth: -1, stamina: +1 } }; } },
    ],
  },
  m_sleep: {
    for: ['mother'], section: 'city', art: 'mother_scene2', place: '국경 너머 · 빌린 방', title: '자는 척', testimony: [4, 7],
    text: run => ['밤중에 문을 두드리는 소리. 문틈으로 빛이 한 줄.', `${run.comp}가 눈을 뜬다.`],
    choices: run => [
      { label: run.flags.game ? '"숨바꼭질이야. 눈 감아."' : '아이 눈을 손으로 덮는다', effect: r => { r.flags.practiced = true; return { text: ['둘 다 숨을 고르게 쉬었다. 발소리가 문 앞에 오래 머물다 멀어졌다.', r.flags.game ? '아이가 속삭였다. "이겼어?"' : '손바닥 아래 속눈썹이 떨렸다.'] }; } },
      { label: '뒷문으로 나간다', sub: '체력 −1', effect: () => ({ text: ['신발을 손에 들고 나왔다. 골목 끝에서야 신었다.'], delta: { stamina: -1 } }) },
    ],
  },
  m_split: {
    for: ['mother'], section: 'city', art: 'stranger_door', place: '국경 너머 · 식당 뒷문', title: '아이는 나중에', testimony: [3, 7],
    text: () => ['일자리를 준다는 사람이 말한다. "아이는 여기 두고 가요. 나중에 데리러 오면 돼요."'],
    clue: () => '그 사람 뒤의 방문에는 안쪽 손잡이가 없다.',
    choices: run => [
      { label: '딸의 손을 쥐고 뒤돌아선다', effect: r => { learnKey(r, 'truck'); return { text: ['뒤에서 웃음소리가 났다. 뛰지 않았다. 뛰면 쫓아올 것 같았다.'] }; } },
      { label: '"생각해 보겠다"며 돈만 묻는다', sub: '돈 −1', effect: () => ({ text: ['그는 소개비부터 달라고 했다. 지폐 한 장을 두고 나왔다.', '그 문 쪽은 다시 보지 않았다.'], delta: { money: -1 } }) },
    ],
  },

  // ======================= 목발 청년과 형 =======================
  k_mountain: {
    for: ['crutch'], section: 'village', art: 'char_crutch', place: '마을 뒷산', title: '낮의 산', testimony: [2],
    text: run => ['낮에는 강가에 사람이 많다. 산에 숨어 밤을 기다린다.', `${J(run.comp, '가', '이')} 바위 틈에 솔가지를 깐다.`],
    choices: run => [
      { label: '형과 번갈아 잔다', sub: '온기 −1 · 체력 +1', effect: () => ({ text: ['형이 깨어 있는 동안 처음으로 깊이 잤다.'], delta: { warmth: -1, stamina: +1 } }) },
      { label: '내가 계속 망을 본다', sub: '체력 −1', effect: r => ({ text: ['형은 금방 코를 골았다. 다리가 쓸모없으면 눈이라도.'], delta: { stamina: -1 } }) },
    ],
  },
  k_water: {
    for: ['crutch'], section: 'river', art: 'crutch_scene1', place: '강가', title: '불어난 강', testimony: [2, 9],
    text: run => ['봄인데 강이 불었다. 꽂아 둔 막대가 반쯤 잠겼다.', `${J(run.comp, '가', '이')} 말한다. "며칠 기다리면 빠져." 기다리는 동안 들킬 수도 있다.`],
    choices: () => [
      { label: '물이 빠지길 기다린다', sub: '하루 · 온기 −1 · 비가 온다', effect: r => { r.flags.rain = true; r.day += 1; return { text: ['갈대 속에서 하루. 물은 덜 빠졌지만 비가 내렸다.', '빛이 빗줄기에 흩어진다.'], delta: { warmth: -1 } }; } },
      { label: '오늘 밤 건넌다', sub: '물살 · 체력 −1', effect: r => { r.flags.swollen = true; return { text: ['형이 내 허리끈을 제 손목에 묶었다.'], delta: { stamina: -1 } }; } },
    ],
  },
  k_stick: {
    for: ['crutch'], section: 'river', art: 'crutch_scene1', place: '강 · 여울', title: '장대', testimony: [9, 2],
    text: () => ['여울의 물살이 목발을 자꾸 빼앗으려 한다.', '돌 틈에 꽂을 장대가 있으면 버틸 수 있다.'],
    choices: () => [
      { label: '목발을 손목에 묶는다', effect: () => ({ text: ['끈이 살을 파고들었다. 목발은 끝까지 손에 있었다.'], delta: { stamina: +1 } }) },
      { label: '형의 허리띠를 잡는다', sub: '온기 −1', effect: () => ({ text: ['형의 등이 물살을 다 받았다. 형은 한마디도 하지 않았다.'], delta: { warmth: -1, stamina: +1 } }) },
    ],
  },
  k_pull: {
    for: ['crutch'], section: 'river', art: 'crutch_scene2', place: '강 건너', title: '형의 손', testimony: [2],
    text: run => [run.flags.swollen ? '마지막 여울에서 발이 바닥을 놓쳤다. 물이 입으로 들어왔다.' : '마지막 여울에서 목발이 미끄러졌다.', `${J(run.comp, '가', '이')} 팔을 잡아 끌어올렸다. 둑에 누워 둘이 한참 숨만 쉬었다.`],
    choices: () => [
      { label: '"고마워."', effect: () => ({ text: ['형은 대답 대신 젖은 목발을 내 손에 쥐여 주었다.'] }) },
      { label: '아무 말 하지 않는다', effect: () => ({ text: ['말하면 울 것 같았다. 형도 그랬을 것이다.'], delta: { stamina: +1 } }) },
    ],
  },
  k_first: {
    for: ['crutch'], section: 'city', art: 'char_crutch', place: '국경 너머 · 갈림길', title: '먼저 가라', testimony: [2],
    text: run => ['둘이 같이 다니면 눈에 띈다. 목발은 더 눈에 띈다.', `${J(run.comp, '는', '은')} 내 걸음에 맞추느라 하루에 반밖에 못 간다.`],
    choices: run => [
      { label: '"형 먼저 가. 버스 앞에서 만나."', effect: r => { r.flags.alone = true; return { text: ['형은 오래 내 얼굴을 보다가 돌아섰다. 두 번 뒤돌아보았다.', '혼자가 되니 길이 넓어졌다. 그리고 추워졌다.'], delta: { warmth: -1, stamina: +1 } }; } },
      { label: '같이 간다', effect: () => ({ text: ['형이 웃었다. "그럴 줄 알았다."'] }) },
    ],
  },
  k_crutch: {
    for: ['crutch'], section: 'city', art: 'city_edge', place: '국경 너머 · 비탈', title: '부러진 목발', testimony: [2],
    text: run => ['비탈에서 목발이 쩍 소리를 냈다. 금이 손바닥 길이만큼.'],
    choices: run => [
      { label: '나뭇가지로 덧댄다', sub: '체력 −1', effect: r => ({ text: ['끈으로 세 번 감았다. 걸을 때마다 삐걱거린다.', r.flags.moneyAt === 'crutch' ? '갈라진 틈으로 말아 둔 지폐가 보였다. 다시 밀어 넣었다.' : ''].filter(Boolean), delta: { stamina: -1 } }) },
      ...(run.flags.alone ? [] : [{ label: '형 어깨에 기대 걷는다', sub: '온기 −1', effect: () => ({ text: ['형의 어깨가 내 목발이 되었다. 형 걸음이 느려졌다.'], delta: { warmth: -1 } }) }]),
    ],
  },
  k_stranger: {
    for: ['crutch'], section: 'city', art: 'bus_checkpoint', place: '국경 너머 · 정류장', title: '모르는 사람', testimony: [11],
    text: run => [run.flags.alone ? '정류장 건너편에 형이 서 있다. 눈이 마주쳤다.' : '정류장에 제복이 둘. 우리를 번갈아 본다.', '아는 사이로 보이면 둘 다 묻게 된다.'],
    choices: run => [
      { label: '모르는 사람처럼 선다', effect: () => ({ text: ['형은 내 쪽을 한 번도 보지 않았다. 그게 제일 어려웠을 것이다.'] }) },
      { label: '형 옆에 선다', sub: '체력 −1', effect: () => ({ text: ['제복이 다가와 목발을 툭 쳤다. 아무 말 없이 지나갔다.', '심장이 한참 늦게 뛰었다.'], delta: { stamina: -1 } }) },
    ],
  },

  // ======================= 노모를 업은 아들 =======================
  e_quilt: {
    for: ['elder'], section: 'village', art: 'char_elder', place: '마을 · 집', title: '이불 한 채', testimony: [14],
    text: () => ['솜이 든 두꺼운 이불과, 얇은 홑이불.', '어머니를 업으면 손에 들 수 있는 건 하나다.'],
    choices: () => [
      { label: '두꺼운 이불', sub: '온기 +2 · 체력 −1', effect: () => ({ text: ['어머니를 이불로 싸서 업었다. 어깨가 내려앉았다.'], delta: { warmth: +2, stamina: -1 } }) },
      { label: '홑이불', effect: () => ({ text: ['가볍다. 어머니가 "나는 안 춥다"고 했다. 거짓말이었다.'] }) },
    ],
  },
  e_rest: {
    for: ['elder'], section: 'river', art: 'elder_scene1', place: '강가 · 자작나무 숲', title: '쉬어 가자', testimony: [14],
    text: () => ['어머니가 등을 두드린다. "내려 놔라. 좀 쉬어 가자."', '어머니 손이 얼음장이다.'],
    choices: () => [
      { label: '외투 안에 어머니 손을 넣는다', sub: '체온을 나눈다 · 온기 −1 · 체력 +1', effect: () => ({ text: ['가슴팍에 닿은 손이 천천히 녹았다.', '어머니가 처음으로 깊게 숨을 쉬었다.'], delta: { warmth: -1, stamina: +1 } }) },
      { label: '"조금만 더 가요."', sub: '체력 −1', effect: () => ({ text: ['어머니는 더 말하지 않았다. 등이 점점 무거워졌다.'], delta: { stamina: -1 } }) },
    ],
  },
  e_hum: {
    for: ['elder'], section: 'river', art: 'river_night', place: '강 건너 · 둑', title: '노래', testimony: [14],
    text: () => ['어두운 둑길에서 어머니가 옛 노래를 흥얼거린다.', '아직 강가가 멀지 않다.'],
    choices: () => [
      { label: '"어머니, 조용히."', effect: () => ({ text: ['노래가 뚝 그쳤다. 등 뒤가 오래 조용했다.'] }) },
      { label: '아무 말 하지 않는다', effect: r => r.rng() < 0.7
        ? { text: ['노래는 바람 소리에 묻혔다. 같이 따라 부를 뻔했다.'], delta: { stamina: +1 } }
        : { text: ['멀리서 개가 짖었다. 둘 다 숨을 멈췄다. 다시 조용해졌다.'], delta: { stamina: -1 } } },
    ],
  },
  e_temple: {
    for: ['elder'], section: 'city', art: 'elder_scene2', place: '국경 너머 · 여관 앞', title: '빈방이 없다', testimony: [14],
    text: () => ['여관 주인이 비에 젖은 둘을 오래 본다. 방은 없다고 한다.', '그리고 언덕 위 절을 가리킨다.'],
    choices: () => [
      { label: '절에 묵는다', sub: '온기 +2', effect: () => ({ text: ['마루 끝에 이불 한 채가 놓여 있었다. 아무도 이름을 묻지 않았다.'], delta: { warmth: +2 } }) },
      { label: '처마 밑에서 밤을 보낸다', sub: '체력 −1', effect: () => ({ text: ['낙숫물 소리를 세다가 새벽이 왔다.'], delta: { stamina: -1 } }) },
    ],
  },
  e_back: {
    for: ['elder'], section: 'city', art: 'elder_scene1', place: '국경 너머 · 둑길', title: '허리', testimony: [14, 2],
    text: () => ['허리가 칼로 베인 듯 굳었다. 어머니를 내려놓을 수도, 업을 수도 없다.'],
    choices: () => [
      { label: '하루를 쉰다', sub: '하루 · 온기 −1 · 체력 +2', effect: r => { r.day += 1; return { text: ['어머니가 아들 허리를 주물렀다. 어릴 때 배를 쓸어 주던 손이었다.'], delta: { warmth: -1, stamina: +2 } }; } },
      { label: '이를 악물고 일어선다', sub: '체력 −1', effect: () => ({ text: ['한 걸음마다 숨을 셋으로 나눠 쉬었다.'], delta: { stamina: -1 } }) },
    ],
  },
};

// 인물별 고유 사건 배치(구간 → 사건 id). city는 판마다 둘을 무작위로 고른다.
export const ARC = {
  boy: { village: 'b_station', bank: 'r_bank', riverMid: 'b_stone', riverAfter: 'b_shoes', city: ['b_doors', 'b_train'] },
  mother: { village: 'm_lie', bank: 'r_bank', riverMid: 'm_light', riverAfter: 'm_feet', city: ['m_sleep', 'm_split'] },
  crutch: { village: 'k_mountain', bank: 'k_water', riverMid: 'k_stick', riverAfter: 'k_pull', city: ['k_first', 'k_crutch', 'k_stranger'] },
  elder: { village: 'e_quilt', bank: 'r_bank', riverMid: 'e_rest', riverAfter: 'e_hum', city: ['e_temple', 'e_back'] },
};
export const COMMON_CITY = ['c_market', 'c_well', 'c_ditch'];

export function eventCount() {
  const all = Object.values(EVENTS);
  return { total: all.length, common: all.filter(e => !e.for).length, unique: all.filter(e => e.for).length };
}
export { charById };
