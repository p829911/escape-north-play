// 강 퍼즐 보드 데이터. 배치만으로 새 보드를 만든다.
// grid 기호: . 눈  # 바위  ~ 물  I 두꺼운 얼음  i 얇은 얼음  h 숨을 곳  w 소리 나는 담
//            S 출발  C 동행 출발  E 건너편  T 탐조등 탑

// 순찰 경로 만들기: waypoints = [[x,y,{wait:n, face:'S'}], ...] 를 돌아 다시 처음으로
export function patrol(points, { pingpong = false } = {}) {
  const pts = pingpong ? [...points, ...points.slice(1, -1).reverse()] : points;
  const route = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, y, o = {}] = pts[i];
    const [nx, ny] = pts[(i + 1) % pts.length];
    const face0 = o.face || dirTo(x, y, nx, ny);
    for (let w = 0; w < (o.wait || 0); w++) route.push([x, y, o.face || face0]);
    // 다음 웨이포인트까지 한 칸씩 (직선만)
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
    id: 'r1',
    name: '탐조등',
    intro: '빛은 같은 순서로 돈다. 빛이 등을 돌리는 사이를 끊어 간다.',
    testimony: [4, 9],
    turnLimit: 32,
    grid: [
      'EEEEEEE',
      '#.....#',
      'IIIIIII',
      'IIIIIhI',
      '~IIIhII',
      'III#II~',
      '.....h.',
      '.h#h..T',
      '.CS....',
    ],
    lights: [{ x: 6, y: 7, range: 6.5, seq: ['NW',  'NW',  'W',  'W',  'NW',  'N'], pool: ['N',  'NW',  'W'] }],
    guards: [
      // 건너편 둑의 경비: 왼쪽 끝에서 교대(세 턴 서 있음) 후 오른쪽으로
      { route: patrol([[1, 1, { wait: 3, face: 'S' }], [5, 1, { wait: 1, face: 'S' }]], { pingpong: true }) },
    ],
  },
  {
    id: 'r2',
    name: '얇은 얼음',
    intro: '가운데 얼음은 얇다. 가벼운 사람만 건널 수 있다.',
    testimony: [3, 4, 12],
    turnLimit: 36,
    grid: [
      'EEEEEEE',
      'h.....T',
      'I~~i~#I',
      'I~~i~~I',
      'II~i~II',
      '~I~i~I~',
      '~Ih.hI~',
      '.....h.',
      '#.CS..#',
    ],
    lights: [{ x: 6, y: 1, range: 6.7, seq: ['SW',  'S',  'SW',  'W',  'S',  'W'], pool: ['S',  'SW',  'W'] }],
    guards: [],
  },
  {
    id: 'r3',
    name: '돌탑',
    intro: '담은 넘을 때 소리가 난다. 서 있는 것이 다 사람은 아니다.',
    testimony: [15, 11],
    turnLimit: 36,
    grid: [
      'EEEEEEE',
      '.h...h.',
      'IIIIIII',
      'I~III~I',
      '......h',
      'www.www',
      '.......',
      '..h..h.',
      '.S.....',
    ],
    lights: [{ x: 6, y: 1, range: 5.5, seq: ['SW',  'W',  'SW',  'S'], pool: ['SW',  'W',  'S'] }],
    cairns: [{ x: 1, y: 4, dir: 'S' }],
    guards: [
      { route: patrol([[3, 4, { wait: 3, face: 'S' }], [6, 4, { wait: 1, face: 'W' }]], { pingpong: true }) },
    ],
  },
];

// 프로토 tile T(탑)는 rock처럼 이동 불가, 시야 차단
