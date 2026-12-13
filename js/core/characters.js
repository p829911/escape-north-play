// 판마다 바뀌는 합성 가상 인물. 실존 증언자 이름은 쓰지 않는다.
export const CHARACTERS = [
  {
    id: 'boy',
    kind: '소년',
    names: ['명수', '기철', '용남', '광수'],
    age: 15,
    weights: [1, null],
    start: { money: 2, warmth: 5, stamina: 4 },
    intro: [
      '열다섯. 집에는 아무도 기다리지 않는다.',
      '강 건너 불빛을 몇 해 동안 보았다.',
    ],
    sub: '혼자 · 가볍다 · 돈이 적다',
    testimony: [5, 8, 17],
  },
  {
    id: 'mother',
    kind: '엄마와 딸',
    names: ['정순', '금옥', '영애', '춘자'],
    compNames: ['봄이', '설이', '옥이'],
    age: 34,
    compAge: 7,
    weights: [2, 1],
    start: { money: 4, warmth: 5, stamina: 3 },
    intro: [
      '서른넷. 일곱 살 딸의 손이 차갑다.',
      '둘이 가면 두 배로 느리다. 혼자는 가지 않는다.',
    ],
    sub: '둘 · 손을 잡는다 · 딸이 더 가볍다',
    testimony: [3, 17],
  },
];
