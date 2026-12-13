// 퍼즐 보드 데이터. 배치만으로 새 보드를 만든다.
// grid 기호: . 눈  # 바위(마을 보드는 집)  ~ 물  I 두꺼운 얼음  i 얇은 얼음  h 숨을 곳(갈대)  w 소리 나는 담
//            g 담 밑 틈(소년만)  S 출발  C 동행 출발  E 건너편  T 탐조등 탑
// 가르치는 순서: 한 판에 새 규칙 하나(rule). 앞에서 배운 규칙은 다시 섞는다.
// variants: 인물별로 바뀌는 칸(같은 규칙, 다른 정답 — 예: 엄마와 딸은 딸이 먼저 얇은 얼음).

// 순찰 경로 만들기: waypoints = [[x,y,{wait:n, face:'S'}], ...] 를 돌아 다시 처음으로
export function patrol(points, { pingpong = false } = {}) {
  const pts = pingpong ? [...points, ...points.slice(1, -1).reverse()] : points;
  const route = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, y, o = {}] = pts[i];
    const [nx, ny] = pts[(i + 1) % pts.length];
    const face0 = o.face || dirTo(x, y, nx, ny);
    for (let w = 0; w < (o.wait || 0); w++) route.push([x, y, o.face || face0]);
    let cx = x, cy = y;
    const d = dirTo(x, y, nx, ny);
    route.push([cx, cy, d]);
    while (true) {
      cx += Math.sign(nx - cx); cy += Math.sign(ny - cy);
      if (cx === nx && cy === ny) break;
      route.push([cx, cy, d]);
    }
  }
  return route;
}

function dirTo(x, y, nx, ny) {
  const dx = Math.sign(nx - x), dy = Math.sign(ny - y);
  if (dx === 0 && dy === 0) return 'S';
  return (dy < 0 ? 'N' : dy > 0 ? 'S' : '') + (dx > 0 ? 'E' : dx < 0 ? 'W' : '');
}

export const BOARDS = [
  {
    id: 'b1', name: '뒷길', section: 'village', theme: 'village', rule: 'move',
    testimony: [4, 5],
    turnLimit: 30,
    grid: [
      '#EE##',
      '#...#',
      '#.#.#',
      '#.#.#',
      '#.CS#',
    ],
    hint: ['밝게 깜박이는 점이 갈 수 있는 칸이다. 눌러서 한 칸씩 옮긴다.', '맨 위 줄(골목 끝)에 닿으면 끝난다.'],
  },
  {
    id: 'b2', name: '초소 불빛', section: 'village', theme: 'village', rule: 'fixedLight',
    testimony: [9, 15],
    turnLimit: 30,
    grid: [
      '#EE###',
      '#...##',
      '#....#',
      '#.##.T',
      '#....#',
      '#.SC.#',
    ],
    lights: [{ x: 5, y: 3, range: 5.5, seq: ['W'] }],
    hint: ['이 불빛은 움직이지 않는다. 빛 웅덩이 안 칸만 피하면 된다.', '집 뒤에는 그늘이 진다. 그늘을 따라 돌아간다.'],
  },
  {
    id: 'b3', name: '탐조등', section: 'river', theme: 'river', rule: 'rotLight',
    testimony: [4, 9],
    turnLimit: 30,
    grid: [
      'EEEEEE',
      '#.....',
      'IIIIII',
      'IIIIII',
      'IIIIII',
      '..SC..',
    ],
    lights: [{ x: 6, y: 1, range: 5, seq: ['W', 'SW', 'S', 'SW'] }],
    hint: ['빛은 매 차례 같은 순서로 돈다. 탑 아래 점이 몇 개인지 세어 봐.', '흐린 빛이 다음 차례에 빛이 닿을 칸이다. 거기를 피해 기다렸다 간다.'],
  },
  {
    id: 'b4', name: '갈대', section: 'river', theme: 'river', rule: 'hide',
    testimony: [5, 9],
    turnLimit: 30,
    grid: [
      'EEEEEE',
      '......',
      'hhIhII',
      'IhhII#',
      'IIhIII',
      '..SC..',
    ],
    lights: [{ x: 6, y: 2, range: 6.5, seq: ['W', 'NW', 'N', 'NW'] }],
    hint: ['갈대 칸 안에 있으면 빛이 닿아도 보이지 않는다.', '갈대에서 갈대로. 빛이 지나간 다음에 나온다.'],
  },
  {
    id: 'b5', name: '얇은 얼음', section: 'river', theme: 'river', rule: 'thin',
    testimony: [3, 4, 12],
    turnLimit: 36,
    grid: [
      'EEEEEEE',
      '...h...',
      'Ih~i~~~',
      'hh~i~~~',
      '~h~i~~~',
      '..h....',
      '#..SC.#',
    ],
    lights: [{ x: -1, y: 3, range: 5, seq: ['SE', 'S', 'SW', 'S'] }],
    hint: ['가운데 얼음은 얇다. 무게 1까지만 견딘다. 지금 무게는 위에 적혀 있다.', '무거우면 양쪽 끝 두꺼운 얼음으로 돌아간다.'],
  },
  {
    id: 'b6', name: '경비', section: 'river', theme: 'river', rule: 'guard',
    testimony: [9, 4],
    turnLimit: 36,
    grid: [
      'EEEEEEE',
      '.......',
      '#I#hI#I',
      '#I~IIII',
      'I#IIhII',
      '.......',
      '..SC...',
    ],
    lights: [{ x: 7, y: 3, range: 3.5, seq: ['NW', 'W', 'SW', 'W'] }],
    guards: [
      { route: patrol([[2, 1, { wait: 1, face: 'S' }], [4, 1, { wait: 3, face: 'S' }]], { pingpong: true }) },
    ],
    hint: ['경비는 정해진 길을 오간다. 앞쪽 두 칸을 본다. 끝에서 잠깐 서서 교대한다.', '발자국 화살표가 다음에 설 자리다. 등을 돌린 사이 건넌다.'],
  },
  {
    id: 'b7', name: '담', section: 'river', theme: 'river', rule: 'wall',
    testimony: [15, 11],
    turnLimit: 36,
    grid: [
      'EEEEEEE',
      '.......',
      '##II#II',
      'wgw.www',
      '.......',
      '#.....#',
      '.SC....',
    ],
    lights: [],
    guards: [
      { route: patrol([[2, 1, { wait: 1, face: 'S' }], [4, 1, { wait: 1, face: 'S' }]], { pingpong: true }) },
    ],
    hint: ['담을 넘으면 소리가 난다. 두 칸 안에 경비가 있으면 듣는다.', '담에 손을 대기 전에 경비가 얼마나 먼지 본다. 문(빈 칸)은 소리가 안 난다.'],
  },
  {
    id: 'b8', name: '돌탑', section: 'river', theme: 'river', rule: 'cairn',
    testimony: [15, 11],
    turnLimit: 40,
    grid: [
      'EEEEEEE',
      '.##...h',
      'IIIIIII',
      'IIII~hI',
      '..h.h..',
      'www.www',
      '.......',
      '..h....',
      '.SC....',
    ],
    lights: [{ x: -1, y: 2, range: 5.5, seq: ['SW', 'S', 'SE', 'S'] }],
    cairns: [{ x: 1, y: 3, dir: 'E' }],
    guards: [
      { route: patrol([[1, 6, { wait: 1, face: 'S' }], [4, 6, { wait: 3, face: 'S' }]], { pingpong: true }) },
    ],
    // 업은 사람은 담을 못 넘는다 → 문이 하나 더(넓은 문)
    variants: { elder: { grid: ['EEEEEEE', '.##...h', 'IIIIIII', 'IIII~hI', '..h.h..', 'ww..www', '.......', '..h....', '.SC....'] } },
    hint: ['서 있는 것이 다 사람은 아니다. 숨을 쉬는지, 입김이 나는지 본다.', '가까이 가서 눌러 살피면 정체가 드러난다(한 차례).'],
  },
];

// 규칙 카드: 처음 등장할 때 한 번 보여 주는 한 줄 설명
export const RULES = {
  move: { icon: 'move', title: '한 칸씩', text: '깜박이는 점을 눌러 한 칸씩 옮긴다. 맨 위 줄에 닿으면 건넌 것이다.' },
  fixedLight: { icon: 'light', title: '불빛', text: '빛 웅덩이 안에 서 있으면 들킨다. 집과 바위 뒤에는 그늘이 진다.' },
  rotLight: { icon: 'sweep', title: '도는 빛', text: '빛은 매 차례 한 칸씩 같은 순서로 돈다. 다음 빛은 흐린 빛으로, 도는 길은 바닥의 호와 화살표로 보인다.' },
  hide: { icon: 'reed', title: '갈대', text: '갈대 칸 안에서는 빛이 닿아도 보이지 않는다.' },
  thin: { icon: 'ice', title: '얇은 얼음', text: '희게 금 간 얼음은 무게 1까지만 견딘다. 무거우면 빠진다.' },
  guard: { icon: 'guard', title: '경비', text: '경비는 정해진 길을 오가며 앞 두 칸을 본다. 발자국 화살표가 다음 자리다.' },
  wall: { icon: 'wall', title: '소리 나는 담', text: '담을 넘으면 소리가 난다. 두 칸 안의 경비가 듣는다.' },
  cairn: { icon: 'cairn', title: '돌탑', text: '사람처럼 보이는 돌탑이 있다. 세 칸 안에서 눌러 살피면 정체가 드러난다.' },
  rain: { icon: 'rain', title: '비', text: '비 오는 밤에는 빛이 한 칸 짧고, 경비는 한 칸만 본다.' },
  squeeze: { icon: 'gap', title: '담 밑 틈', text: '몸이 작아 담 밑 틈(g)으로 빠져나갈 수 있다.' },
  hand: { icon: 'hand', title: '손', text: '손을 잡으면 딸이 한 칸 뒤에서 따라온다. 손을 놓고 [바꾸기]로 따로 움직일 수 있다.' },
  slow: { icon: 'crutch', title: '목발', text: '한 칸 옮기는 동안 세상은 두 번 움직인다. 기다리기는 한 번.' },
  carried: { icon: 'carry', title: '업은 사람', text: '어머니를 업고 있어 담을 넘지 못하고, 얇은 얼음도 건너지 못한다.' },
};
