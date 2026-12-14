// UI: 화면 그리기와 입력. 규칙·수치는 core/*에 있다.
import { PRESETS, REGIONS, POSTS, FEATURES, MONTHS, STATS, TRAITS, ITEMS, PEOPLE, HAZARD, ICE_WORD, LAST_TURN, RIVER_GUIDE, DEADLINE, monthsLeft, SNOW_GROUND, ageOf } from './core/data.js';
import { endStateLine, isBigLine, reportOrder, foodForecast, farMoney, contactAsks, ASK_NAME, patrolClaims, serializeRun, deserializeRun, watchForecast, WATCH_RULE, preMonthEvent, newRun, endMonth, closeMonth, rollEvent, applyEventChoice, nextMonth, alive, at, memberById, month, monthName, commandsFor, setCommand, serviceAvail, prepCost, hypMarks, checkEnd, J, talkative, setLodging, farNote, choiceOk } from './core/game.js';
import { knowers, lodgingAvail, LODGING, hostOf } from './core/knowledge.js';
import { GIFTS, giftReady } from './core/people.js';
import { nightLabel, STATE_WORD, recordFits, postsVisible } from './core/rules.js';
import { EVENTS, evArt, patrolCands } from './core/events.js';
import { startCrossing, stepCrossing, methodAvail, canCross, reveal, METHODS, planRisk, journeyMissed, journeyAvoided, partialReveal, hazWord, hazardAt, journeyHiddenLeaks } from './core/crossing.js';
import { seasonArt, mapArt, riverKind, endArt } from './core/art.js';
import { sizeTail, patrolOptions, patrolPick, clearedByLog, SIGN_BASIS } from './core/risk.js';
import { cardLines, LEAK_RULE } from './core/ledger.js';
import { afterStart, hideOptions, chooseHide, trapOptions, chooseTrap, prepState, prepCostOf, busRisk, choosePrep, busOptions, chooseBus, griefOptions, chooseGrief, kidOptions, chooseKid } from './core/after.js';
import { cbList } from './core/callbacks.js';
import { endLine, finalizeCallbacks } from './core/ending.js';
import { loadMemory, saveMemory } from './core/memory.js';
import { initAudio, setMuted, isMuted, setScene, setRain, sfx } from './ui/audio.js';

const app = document.getElementById('app');
const fade = document.getElementById('fade');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const img = a => `assets/${a}.jpg`;
// 엔딩 그림: 무리마다 따로(모두 닿았으면 그 무리 그림, 한 사람만 닿았으면 혼자 선 그림)
// 무리 그림(아이·노인이 그려져 있다)은 잃은 사람 없이 모두 닿았을 때만 — 아이를 잃은 판에 아이 그림이 나오던 문제
// (art.js endArt — 그림 속 사람 수 = 닿은 사람 수, 아니면 사람 없는 그림)
const G = { run: null, screen: 'title', modal: null, over: null, sel: null, step: null, cs: null, page: 0, tab: 'records', planDraft: null, toast: null, presetSel: 0 };
window.__g = { G, newRun, alive, endMonth };

const CMD_NAME = { signal: '둑에서 신호', hush: '입막음', scatter: '흩어짐', observe: '강가 관찰', rumor: '소문 듣기', work: '일', smuggle: '밀수 짐', prepare: '준비', contact: '접촉', rest: '숨기·쉬기', move: '이동', cross: '건너기' };

function go(fn, scene) {
  fade.classList.add('on');
  setTimeout(() => { fn(); render(); if (scene) setScene(scene); fade.classList.remove('on'); }, 380);
}

// ---------------- 공용 조각 ----------------
const pips = (n, max = 5, cls = '') => `<span class="pips ${cls}" aria-label="${n}/${max}">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
const watchBar = (v) => `<span class="watch ${v >= 8 ? 'hot' : v >= 5 ? 'warm' : ''}" aria-label="감시 ${v}/10">${Array.from({ length: 10 }, (_, i) => `<i class="${i < v ? 'on' : ''}"></i>`).join('')}</span>`;
const featChips = n => n.f.map(f => `<span class="chip f-${f}">${FEATURES[f].short}</span>`).join('') + (n.moon ? '<span class="chip moon" title="보름 — 규칙 조건이 아니다(밝아서 더 잘 보인다)">보름·밝음</span>' : '') + (!n.f.length && !n.moon ? '<span class="chip plain">평범</span>' : '');
const deltaChips = d => d.map(x => `<span class="dc ${(x.amt > 0) !== /감시/.test(x.label) ? 'up' : 'down'}">${esc(x.label)} ${x.amt > 0 ? '+' : '−'}${Math.abs(x.amt)}</span>`).join('');
const lvCls = l => ({ '낮음': 'lo', '보통': 'mid', '위험': 'hi', '매우 위험': 'xhi', '절망적': 'xxhi' }[l]);

const evTitle = (ev, run) => typeof ev.title === 'function' ? ev.title(run) : ev.title;
const evPlace = (ev, run) => typeof ev.place === 'function' ? ev.place(run) : ev.place || '';
// 계절 띠: 10월~6월 강 상태, 이번 달 강조
function seasonStrip(run) {
  const W = { cold: '찬물', slush: '살얼음', thick: '단단', soft: '약해짐', floe: '해빙', flood: '불어남', wade: '여울' };
  return `<ol class="season-strip" aria-label="달마다 강 상태">${MONTHS.map((mm, i) => `<li class="${i === run.turn ? 'now' : i < run.turn ? 'past' : ''} ice-${mm.ice}"><b>${mm.num}월</b><span>${W[mm.ice]}</span></li>`).join('')}</ol>`;
}
function deadlineHtml(run) {
  const left = monthsLeft(run.turn);
  return `<span class="deadline ${left <= 1 ? 'last' : left <= 2 ? 'near' : ''}">${MONTHS[LAST_TURN].num}월까지 · 남은 달 ${left}${left <= 1 ? ' — 마지막 달' : ''}</span>`;
}

// ---------------- 화면: 타이틀·무리 고르기 ----------------
function titleScreen() {
  const mem = loadMemory();
  return `<section class="screen title">
    <div class="art" style="background-image:url(${img('map_region')})"></div><div class="grain"></div>
    <div class="title-wrap">
      <h1 class="serif">경계</h1>
      <p class="lead serif">한 무리를 이끌고 강을 건넌다.<br>한 달에 한 번 명령하고, 관찰을 모아 규칙과 사람을 읽는다.</p>
      <p class="deadline-note">10월에 떠난다 · ${DEADLINE}(9달). ${RIVER_GUIDE}.</p>
      <div class="title-actions">
        ${hasSave() ? `<button class="btn" data-act="resume">이어하기 <small>${esc(saveLabel())}</small></button>` : ''}
        <button class="btn" data-act="choose">${hasSave() ? '새로 시작 — 무리를 고른다' : '무리를 고른다'}</button>
        ${mem.length ? `<button class="btn quiet" data-act="wall">기억 벽 (${mem.length})</button>` : ''}
      </div>
      <p class="fine">가상의 나라와 합성 인물. 여러 탈출 증언의 반복되는 구조만 빌렸다.</p>
    </div>
  </section>`;
}
function chooseScreen() {
  return `<section class="screen choose">
    <div class="art dim" style="background-image:url(${img('village')})"></div><div class="grain"></div>
    <header class="choose-head"><h2 class="serif">누구와 떠나는가</h2><p>무리마다 사람과 능력이 다르다. 능력치는 1~5, 높을수록 좋다.</p><p class="deadline-note">기한: 10월 → 6월 말(9달)<span class="desk-only">. ${RIVER_GUIDE}</span>.</p>
      <details class="legend-fold"><summary>능력치가 뜻하는 것 ?</summary><dl class="stat-legend">${STATS.map(s => `<div><dt>${s.name}</dt><dd>${s.hint}</dd></div>`).join('')}</dl></details></header>
    <div class="presets">
      ${PRESETS.map((p, i) => `<button class="preset ${G.presetSel === i ? 'sel' : ''}" data-act="preset" data-i="${i}">
        <div class="faces">${p.members.map(m => `<img src="${img(m.art)}" alt="" width="64" height="64">`).join('')}</div>
        <h3 class="serif">${p.name}</h3><p class="pline">${p.line}</p><p class="why serif">${p.why}</p>
        <table class="mini-stats"><thead><tr><th></th>${STATS.map(s => `<th title="${s.name}: ${s.hint}">${s.name}</th>`).join('')}</tr></thead>
        <tbody>${p.members.map(m => `<tr><td>${m.name}</td>${STATS.map(s => `<td>${m.stats[s.id]}</td>`).join('')}</tr>`).join('')}</tbody></table>
        <p class="traits">${[...new Set(p.members.flatMap(m => m.traits))].map(t => `<span class="chip">${TRAITS[t].name}</span>`).join('')}</p>
        <p class="pres">돈 ${p.money} · 식량 ${p.food}</p><p class="diff d-${p.diff === '어려움' ? 'hard' : 'mid'}">난이도: <b>${p.diff}</b> <small>${p.diffWhy}</small></p>
      </button>`).join('')}
    </div>
    <div class="choose-foot"><button class="btn" data-act="start">${J(PRESETS[G.presetSel].name, '와', '과')} 떠난다</button><button class="btn quiet" data-act="title">돌아가기</button></div>
  </section>`;
}

// ---------------- 화면: 본 화면(지도·구성원·명령) ----------------
function mainScreen() {
  const run = G.run;
  const m0 = month(run);
  const nights = run.nights[Math.min(run.turn, LAST_TURN)];
  const riverMs = at(run, 'river');
  const unassigned = alive(run).filter(m => !m.cmd && m.loc !== 'far').length;
  const plan = run.plan;
  if (!G.modal && deadLast(run)) G.modal = 'deadlast';
  return `<section class="screen main">
    <header class="topbar">
      <div class="month"><span class="mnum serif">${m0.num}월${G.modal === 'report' ? (G.preFlow ? ' 초' : ' 말') : ''}</span><span class="season">${G.modal === 'report' && !G.preFlow ? `월말 보고·사건 — ${run.turn >= LAST_TURN ? '끝나면 여정이 끝난다' : `끝나면 ${MONTHS[Math.min(run.turn + 1, LAST_TURN)].num}월`}` : m0.season}</span>${deadlineHtml(run)}</div>
      ${G.notice && !WIDE() ? `<div class="tnotice" role="status">${esc(G.notice)}</div>` : ''}
      <div class="res">
        <span title="돈">돈 <b>${run.money}</b></span><span title="식량 — 매달 인원÷2">식량 <b>${run.food}</b></span>
        <span title="솜옷">솜옷 <b>${run.items.coat}</b></span>${run.items.cloth ? `<span>흰 천 <b>${run.items.cloth}</b></span>` : ''}${run.items.pole ? `<span>장대 <b>${run.items.pole}</b></span>` : ''}${run.items.rope ? `<span>밧줄 <b>${run.items.rope}</b></span>` : ''}
        <span title="무리의 신뢰">신뢰 ${pips(run.trust)}</span>
      </div>
      <div class="watchchip">${['home', 'river'].filter(r => at(run, r).length).map(r => `<span class="${run.watch[r] >= 8 ? 'hot' : run.watch[r] >= 5 ? 'warm' : ''}">감시 ${REGIONS[r].name} <b>${run.watch[r]}</b>/10</span>`).join('')}</div>
      <div class="tools"><button class="tbtn mutebtn ${isMuted() ? 'off' : ''}" data-act="mute" aria-label="${isMuted() ? '소리 켜기' : '소리 끄기'}">${isMuted() ? '소리 꺼짐' : '소리'}</button><button class="tbtn" data-act="notebook">수첩 <span class="badge">${run.records.length + run.rumors.length + Object.values(run.people).reduce((s, p) => s + p.clues.length, 0)}</span></button></div>
    </header>
    <div class="body" ${G.modal || G.over ? 'inert' : ''}>
      <div class="mapcol">
        <div class="map" role="img" aria-label="지역 지도">
          <div class="map-img" style="background-image:url(${img(mapArt(run.turn))})"></div>
          ${Object.values(REGIONS).map(r => {
            const here = alive(run).filter(m => m.loc === r.id);
            return `<div class="region ${here.length ? 'has' : ''}" style="left:${r.pos[0]}%;top:${r.pos[1]}%">
              <div class="rlabel"><b class="serif">${r.name}</b><span>${r.sub}</span>${r.id !== 'far' || here.length ? `<span class="wl">감시의 눈 ${watchBar(run.watch[r.id])}</span>` : ''}</div>
              <div class="tokens">${here.map(m => `<img src="${img(m.art)}" alt="${m.name}" title="${m.name}" width="30" height="30">`).join('')}</div>
            </div>`;
          }).join('')}
          ${POSTS.map(p => `<div class="post" style="left:${p.pos[0]}%;top:${p.pos[1]}%"><span>${p.name}</span></div>`).join('')}
        </div>
        <div class="brief">
          <div class="brief-head"><b class="serif">${m0.num}월 — 이달의 밤</b><span>강: ${m0.river}</span><span class="note">${m0.note}</span></div>
          ${monthsLeft(run.turn) <= 1 ? `<p class="lastwarn">마지막 달이다. 이달이 끝나면 여정이 끝난다 — 강을 건너지 못한 사람은 남는다.</p>` : monthsLeft(run.turn) === 2 ? `<p class="lastwarn soft">남은 달 둘. 다음 달이 마지막이다 — 이달 건너다 물러서거나 물에 빠져 기력이 0이 되면, 마지막 달엔 일어나지 못해 건널 수 없다.</p>` : ''}
          <div class="nights">${nights.map((n, i) => `<div class="night"><span class="day">${n.day}일</span>${featChips(n)}</div>`).join('')}</div>
          <details class="mfold" ${WIDE() ? 'open' : ''}><summary>이달의 밤·강·물안 규칙 설명</summary><p class="hint">${riverMs.length ? '날짜 칸은 이달에 고를 수 있는 밤 넷과 그 밤의 조건(눈·비, 그믐, 장날 뒤, 혹한, 종 두 번)이다. 경비 규칙은 이 다섯 조건에 걸린다. 보름은 규칙 조건이 아니다 — 달이 밝아 늘 조금 더 위험하다. 강가에서 그중 하나를 지켜보고, 건너는 날도 이 중에서 고른다.' : !alive(run).length ? '남은 사람이 없다.' : alive(run).every(m => m.loc === 'far') ? endStateLine(run) : '날짜 칸은 이달의 밤 넷과 그 밤의 조건이다. 물안(강가 마을)에 가야 그 밤 초소를 지켜볼 수 있다.'}</p>
          ${seasonStrip(run)}
          <p class="hint river-guide desk-only">${RIVER_GUIDE}. ${DEADLINE}.</p>
          ${riverMs.length ? '<p class="hint">물안 규칙: 낯선 얼굴(13살 이상)이 셋 이상 머물며 그달 두 사람 이상이 장터에 나가면(일·접촉·소문) 감시 +1 · 관찰은 네 번마다 감시 +1 · 숨기·헛간으로 내려가는 감시는 한 달에 −1까지 </p><p class="hint">' + esc(WATCH_RULE) + '</p>' : ''}</details>
        </div>
        ${riverMs.length ? fold(`물안 숙소: ${LODGING[run.flags.lodging || 'reed'].name}${run.turn - (run.flags.lodgingTurn ?? run.turn) >= 2 ? ` — ${monthCountW(run.turn - (run.flags.lodgingTurn ?? run.turn) + 1)}째 · 바꾸기 ›` : ' · 바꾸기 ›'}`, lodgingHtml(run), run.turn - (run.flags.lodgingTurn ?? run.turn) >= 2 ? 'warnfold' : '') + fold(`계획을 아는 사람: 거처 ${knowers(run).here.length}명 · 날 ${knowers(run).date.length}명`, knowHtml(run)) : ''}
        ${fold(run.reports.length ? `지난달 — ${MONTHS[Math.min(run.reports[run.reports.length - 1].turn, LAST_TURN)].num}월에 바뀐 것` : '이렇게 한다', recapHtml(run))}
      </div>
      <div class="side">
        <div class="roster">${alive(run).map(m => memberCard(m)).join('')}
          ${run.members.filter(m => m.status !== 'ok').map(m => `<div class="member gone ${m.status}"><img src="${img(m.art)}" alt="" width="44" height="44"><div><b>${m.name}</b><span>${m.status === 'stayed' ? '남음 — ' : ''}${esc(m.lostWhy || '')}</span></div></div>`).join('')}
          <details class="legend-fold side-fold"><summary>능력치·기력·사기 ?</summary><dl class="stat-legend side-legend">${STATS.map(s => `<div><dt>${s.name}</dt><dd>${s.hint}</dd></div>`).join('')}<div><dt>기력</dt><dd>지금 몸 상태. 0이 되면 일어나지 못하고 다음 달엔 쉬어야 한다</dd></div><div><dt>사기</dt><dd>버틸 마음. 1 이하면 일해도 덜 번다</dd></div></dl></details>
        </div>
        <div class="actions">
          ${plan ? `<div class="planline">건너기 계획: ${nightLabel(run.turn, nights[plan.night])} · ${plan.method === 'broker' ? '브로커가 정한 곳' : POSTS[plan.post].place} · ${METHODS[plan.method].name} · ${plan.who.map(id => memberById(run, id).name).join(', ')} <button class="link" data-act="plan">고치기</button></div>` : ''}
          ${riverMs.length ? (run.flags.noCrossTurn === run.turn ? `<span class="muted">이달은 건너지 않고 기다리기로 했다</span>` : `<button class="btn ghost" data-act="plan">${plan ? '건너기 계획 고치기' : '건너기 계획'}</button>`) : ''}
          ${forecastHtml(run)}
          <span class="restnote">${unassigned ? `명령 없는 ${unassigned}명은 쉰다` : '모두 명령을 받았다'}</span>
          <button class="btn primary endturn" data-act="endturn">달을 넘긴다</button>
        </div>
      </div>
    </div>
    ${G.modal ? modalHtml() : ''}
    ${G.over ? overHtml() : ''}
  </section>`;
}

// 이달 명령으로 예상되는 감시 변화와 '이대로면 이달 말' — drift와 같은 규칙(game.js watchForecast·watchFate)
function forecastHtml(run) {
  const F = watchForecast(run);
  const rows = Object.entries(F).map(([r, f]) => `<p class="fc fc-${f.fate.lv}"><b>이달 예상 감시(${REGIONS[r].name})</b> ${f.v0} → <b>${f.v1}</b> <small>(${f.parts.length ? f.parts.map(x => `${x.d > 0 ? '+' : '−'}${Math.abs(x.d)} ${esc(x.t)}`).join(' · ') : '변화 없음'}${f.maybe ? ` · ${esc(f.maybe)}` : ''})</small><br><span>이대로면 이달 말: ${esc(f.fate.text)}${f.fateIfLeak && f.fateIfLeak.lv !== f.fate.lv ? ` — 누설까지 겹치면: ${esc(f.fateIfLeak.text)}` : ''}</span></p>`).join('');
  const worst = Object.entries(F).sort((a, b) => ['ok', 'search', 'warn', 'risk', 'end'].indexOf(b[1].fate.lv) - ['ok', 'search', 'warn', 'risk', 'end'].indexOf(a[1].fate.lv))[0];
  const FF = foodForecast(run);
  const food = FF ? `<p class="fc ${FF.short ? 'fc-warn' : ''}"><b>이달 예상 식량</b> ${esc(FF.text)}</p>` : '';
  return rows ? `<details class="forecast fc-${worst[1].fate.lv}" ${WIDE() ? 'open' : ''}><summary>이달 예상 감시 ${Object.entries(F).map(([r, f]) => `${REGIONS[r].name} ${f.v0}→${f.v1}`).join(' · ')} — 이대로면: ${esc(worst[1].fate.text)}${FF?.short ? ' · 식량이 모자란다' : ''}</summary>${rows}${food}</details>` : food;
}
// 모바일에서는 본 화면 카드 아래 패널을 접어 둔다(데스크톱은 펼침)
const WIDE = () => window.innerWidth > 760;
const fold = (title, html, cls = '') => `<details class="mfold panel ${cls}" ${WIDE() ? 'open' : ''}><summary>${esc(title)}</summary>${html}</details>`;
const monthCountW = n => `${['', '한', '두', '석', '넉', '다섯', '여섯', '일곱', '여덟', '아홉'][n] || n} 달`;
// 숙소(달마다 바꿀 수 있다)와 '계획을 아는 사람'
function lodgingHtml(run) {
  const cur = run.flags.lodging || 'reed';
  return `<div class="lodging"><b class="serif">물안 숙소</b> <span class="muted small">달마다 바꿀 수 있다 · 이달 말 정산</span><div class="lodge-opts">${lodgingAvail(run).map(L => `<button class="lg ${cur === L.id ? 'on' : ''}" data-act="lodge" data-v="${L.id}" ${L.ok || cur === L.id ? '' : 'disabled'} aria-pressed="${cur === L.id}"><b>${cur === L.id ? '✓ ' : ''}${L.name}</b><span>${esc(L.ok ? L.sub : L.why)}</span></button>`).join('')}</div></div>`;
}
function knowHtml(run, plan = null) {
  const K = knowers(run, plan);
  const host = hostOf(run);
  return `<div class="knowbox"><b class="serif">계획을 아는 사람</b>
    <p><span class="kk">우리가 물안에 있는 걸 아는 사람</span> ${K.here.length ? K.here.map(k => `<em class="kn ${run.people[k.pid].mark}">${esc(k.name)}</em> <small>(${esc(k.why)})</small>`).join(' · ') : '<span class="muted">없음</span>'}</p>
    <p><span class="kk">건널 날을 아는 사람</span> ${K.date.length ? K.date.map(k => `<em class="kn warnk ${run.people[k.pid].mark}">${esc(k.name)}</em> <small>(${esc(k.why)})</small>`).join(' · ') : '<span class="muted">없음</span>'}</p>
    ${run.keyPath && run.flags.firstArriveTurn != null ? `<p><span class="kk">숨은 길</span> ${run.flags.pathFrom ? `${esc(PEOPLE[run.flags.pathFrom].name)}에게 들었다 — ${POSTS[run.flags.pathPost].name} 둑 아래 갈대 수로 · 건너편 둘째 정류장(그 사람은 우리가 그 길로 갈 걸 안다)` : `아는 사람은 ${esc(PEOPLE[run.keyPath.holders[0]].name)} 아니면 ${esc(PEOPLE[run.keyPath.holders[1]].name)}(소문) — ${(() => { const H = run.keyPath.holders, ok = H.filter(p => clearedByLog(run, p).length || run.people[p].mark === 'trust'); return ok.length === 2 ? '둘 다 밀고자가 아니다(누설 기록·내 표시)' : ok.length === 1 ? `${esc(J(PEOPLE[ok[0]].name, '는', '은'))} 밀고자가 아니다(누설 기록·내 표시) — ${esc(J(PEOPLE[H.find(p => p !== ok[0])].name, '는', '은'))} 아직 모른다` : '둘 중 밀고자가 있을 수 있다'; })()}. 접촉 › 숨은 길을 묻는다`}</p>` : ''}
    ${run.patrol && run.turn >= run.patrol.turn - 1 ? `<p><span class="kk">새 교대 순찰 시간</span> ${run.patrolTold ? `${esc(PEOPLE[run.patrolTold.pid].name)}에게 들었다(${MONTHS[run.patrolTold.turn].num}월): "${esc(run.patrolTold.said)}"${patrolClaims(run).some(a => a.said !== run.patrolTold.said) ? ` — 다르게 말한 사람: ${esc([...new Set(patrolClaims(run).filter(a => a.said !== run.patrolTold.said).map(a => PEOPLE[a.pid].name))].join(', '))}(계획 화면에서 어느 말을 믿을지 고른다)` : ''}` : `<span class="muted">아직 모른다 — ${MONTHS[run.patrol.turn].num}월부터 모르면 강둑 ▲▲ · 접촉 › 순찰 시간을 묻는다</span>`}</p>` : ''}
    ${Object.keys(run.people).filter(pid => run.people[pid].decoy != null && run.turn - run.people[pid].decoy <= 1).map(pid => `<p><span class="kk">역이용</span> ${esc(PEOPLE[pid].name)}에게 "${POSTS[run.people[pid].decoyPost ?? 0].name}로 간다"고 흘렸다(${MONTHS[run.people[pid].decoy].num}월) — 밀고자라면 매복이 ${POSTS[run.people[pid].decoyPost ?? 0].name}로 간다: 다른 초소로 건너면 경비가 준다 · ${POSTS[run.people[pid].decoyPost ?? 0].name}로 가면 매복</p>`).join('')}
    ${host ? `<p class="fine warn">${esc(J(PEOPLE[host].name, '는', '은'))} 숙소 주인이라 우리 준비를 볼 수 있다 → 건너는 달에 여기 묵으면 날을 알 수 있다. 막으려면 건너는 달에 숙소를 옮긴다(거짓 날짜는 주인에게는 안 먹힌다).</p>` : ''}
    <p class="fine">누설 규칙: 밀고자는 거처를 아는 달엔 반드시 흘린다(감시 +1, 수색대가 물자를 가져갈 수 있다). 장터에 나간 달(일·접촉·소문·밀수)이나 여관에 묵은 달엔 이름 모를 '장터 눈'도 가끔 흘린다 — 아무도 장터에 안 나간 달에 흘렸다면 목록 안의 누군가다. 날까지 알면 반드시 매복이다 — 그 사람의 길로 건너거나, 그 사람 집에서 준비할 때.</p></div>`;
}
function recapHtml(run) {
  const last = run.reports[run.reports.length - 1];
  if (!last) return `<div class="recap"><b class="serif">이렇게 한다</b><ol><li>구성원 카드를 눌러 이번 달 명령을 하나씩 준다.</li><li>[달을 넘긴다] — 월말 보고에 무엇이 왜 바뀌었는지 적힌다.</li><li>물안에서 초소를 지켜보고, 수첩에서 규칙과 사람을 추리해, 건널 날과 곳을 정한다.</li></ol></div>`;
  const ls = last.lines.filter(l => l.d.length || l.tag);
  return `<div class="recap"><b class="serif">지난달 — ${MONTHS[Math.min(last.turn, LAST_TURN)].num}월에 바뀐 것</b><ul>${ls.slice(0, 7).map(l => `<li>${esc(l.text)} ${deltaChips(l.d)}</li>`).join('')}</ul></div>`;
}
function memberCard(m) {
  const run = G.run;
  if (m.loc === 'far' && commandsFor(run, m).length) { const first = alive(run).find(x => x.loc === 'far') === m; const cmdF = m.cmd ? CMD_NAME[m.cmd] : '명령 없음 — 숨어 지낸다'; return `<button class="member farwait ${G.sel === m.id ? 'sel' : ''} ${m.cmd ? 'set' : ''}" data-act="member" data-id="${m.id}"><img src="${img(m.art)}" alt="" width="64" height="64"><div class="mbody"><div class="mtop"><b class="serif">${m.name}</b><span class="role">${m.role}</span><span class="loc">${REGIONS.far.name}</span></div><div class="state"><span>기력 ${pips(m.hp, 5, m.hp <= 1 ? 'low' : '')}</span><span>사기 ${pips(m.mor)}</span></div>${first ? `<p class="farnote">${esc(farNote(run))}</p>` : ''}</div><div class="cmd ${m.cmd ? '' : 'none'}">${esc(cmdF)}</div></button>`; }
  if (m.loc === 'far') { const first = alive(run).find(x => x.loc === 'far') === m; return `<div class="member farwait"><img src="${img(m.art)}" alt="" width="64" height="64"><div class="mbody"><div class="mtop"><b class="serif">${m.name}</b><span class="role">${m.role}</span><span class="loc">${REGIONS.far.name}</span></div><p class="farnote">${first ? esc(farNote(run)) : '건너편에서 숨어 지낸다 — 명령 없음(위 카드 참고)'}</p></div></div>`; }
  const cmd = m.cmd ? CMD_NAME[m.cmd] + argLabel(m) : '명령 없음';
  return `<button class="member ${G.sel === m.id ? 'sel' : ''} ${m.cmd ? 'set' : ''}" data-act="member" data-id="${m.id}">
    <img src="${img(m.art)}" alt="" width="64" height="64">
    <div class="mbody">
      <div class="mtop"><b class="serif">${m.name}</b><span class="role">${m.role}</span><span class="loc">${REGIONS[m.loc].name}</span></div>
      <div class="stats">${STATS.map(s => `<span title="${s.name}: ${s.hint}"><em>${s.name}</em>${m.stats[s.id]}</span>`).join('')}</div>
      <div class="state"><span>기력 ${pips(m.hp, 5, m.hp <= 1 ? 'low' : '')}</span><span>사기 ${pips(m.mor)}</span>${m.traits.map(t => `<span class="chip" title="${TRAITS[t].desc}">${TRAITS[t].name}</span>`).join('')}</div>
    </div>
    <div class="cmd ${m.cmd ? '' : 'none'}">${esc(cmd)}</div>
  </button>`;
}
function argLabel(m) {
  const run = G.run;
  if (m.cmd === 'observe') { const ni = m.arg && typeof m.arg === 'object' ? m.arg.night : m.arg; const ps = m.arg && typeof m.arg === 'object' && m.arg.posts ? ` · ${m.arg.posts.map(p => POSTS[p].name).join('·')}` : ''; return ni != null ? ` · ${run.nights[run.turn][ni].day}일 밤${ps}` : ' · 맡긴다'; }
  if (m.cmd === 'contact') { const A = contactAsks(m.arg); return A.length ? ' · ' + A.map(a => `${PEOPLE[a.pid].name}${a.ask === 'decoy' ? `(거짓 날짜: ${POSTS[m.arg.dpost ?? 0].name})` : a.ask ? `(${ASK_NAME[a.ask]})` : A.length > 1 ? '(단서)' : ''}`).join(' · ') : ''; }
  if (m.cmd === 'prepare') return m.arg ? ` · ${ITEMS[m.arg].name}` : '';
  if (m.cmd === 'move') return ' · 물안';
  return '';
}

// ---------------- 모달 ----------------
// 모달 스택: 아래 모달(G.modal — 보고·사건·계획·명령)은 그대로 두고, 수첩은 위에 겹쳐 뜬다(G.over). 닫으면 아래로 돌아간다(사건 창이 사라지던 소프트락).
function modalHtml() {
  const k = G.modal;
  const body = k === 'cmd' ? cmdModal() : k === 'notebook' ? notebookModal() : k === 'plan' ? planModal() : k === 'report' ? reportModal() : k === 'deadlast' ? deadLastModal() : '';
  return `<div class="scrim" data-act="${k === 'report' || k === 'deadlast' ? '' : 'close'}"></div><div class="modal m-${k}" role="dialog" aria-modal="${G.over ? 'false' : 'true'}" ${G.over ? 'inert' : ''}>${body}</div>`;
}
function overHtml() {
  const k = G.over;
  const body = k === 'notebook' ? notebookModal() : '';
  return `<div class="scrim over" data-act="close"></div><div class="modal over m-${k}" role="dialog" aria-modal="true">${body}</div>`;
}

// 마지막 달인데 남은 사람 모두 일어나지 못하면: 명령 대신 한 장면으로 그 달을 압축하고 끝으로 간다
const deadLast = run => run.turn === LAST_TURN && !run.end && run.endedTurn !== run.turn && alive(run).some(m => m.loc !== 'far') && alive(run).filter(m => m.loc !== 'far').every(m => (run.monthStart?.hp?.[m.id] ?? m.hp) <= 0);
function deadLastModal() {
  const run = G.run; const ms = alive(run).filter(m => m.loc !== 'far'); const nm = ms.map(m => m.name).join(', ');
  const far = alive(run).filter(m => m.loc === 'far');
  return `<div class="paper event"><div class="evart" style="background-image:url(${img(seasonArt('cx_empty_place', run.turn))})"></div><header class="ph"><span class="serif">마지막 달</span><small>물안 · ${esc(LODGING[run.flags.lodging || 'reed'].name)}</small></header>
    <div class="evtext serif"><p>${esc(J(nm, '는', '은'))} 일어나지 못했다. 강은 창 너머 그 자리에 있었다.</p><p>${far.length ? `건너편 어딘가에서 ${esc(far.map(m => m.name).join(', '))}${esc(J(far[far.length - 1].name, '가', '이').slice(-1))} 기다리고 있을 것이다. ` : ''}이달엔 아무도 강가로 나서지 못한다 — 명령도, 건너기도 없다.</p></div>
    <footer><button class="btn" data-act="deadok">끝을 받아들인다</button></footer></div>`;
}
function cmdModal() {
  const run = G.run;
  const m = memberById(run, G.sel);
  const cmds = commandsFor(run, m);
  if (G.step === 'night') {
    const nights = run.nights[run.turn];
    return `<header class="mh"><img src="${img(m.art)}" alt="" width="48" height="48"><div><b class="serif">${m.name} — 강가 관찰</b><span>어느 밤을 지켜볼까. 눈썰미 ${m.stats.eye}${m.traits.includes('bright') ? ' · 눈이 밝다' : ''} → 초소 ${m.stats.eye + (m.traits.includes('bright') ? 1 : 0) >= 3 ? '셋을 다' : '둘을'} 본다.</span></div><button class="x" data-act="close" aria-label="닫기">×</button></header>
      <div class="opts">${nights.map((n, i) => { const taken = alive(run).filter(x => x !== m && x.cmd === 'observe' && (x.arg && typeof x.arg === 'object' ? x.arg.night : x.arg) === i).length; const fresh = n.f.filter(f => !run.records.some(r => r.f.includes(f))); return `<button class="opt" data-act="pickarg" data-v="${i}"><b>${n.day}일 밤</b><span class="chips">${featChips(n)}</span><span class="fresh">${n.f.length ? `걸리는 조건 ${n.f.length}개${fresh.length ? ` · 처음 보는 조건: ${fresh.map(f => FEATURES[f].short).join(', ')}` : ' · 모두 본 적 있음'}` : (n.moon ? '규칙 조건 없음(보름은 규칙 조건이 아니다 — 밝아서 강둑에서 더 잘 보일 뿐) — 평소 경비를 본다' : '규칙 조건 없는 밤 — 평소 경비를 본다')}</span>${taken ? '<small>다른 사람도 이 밤을 본다</small>' : ''}</button>`; }).join('')}
      <button class="opt quiet" data-act="pickarg" data-v="auto"><b>맡긴다</b><span>${J(m.name, '가', '이')} 정보가 많은 밤을 고른다</span></button></div>`;
  }
  if (G.step === 'decoyday') {
    const ns = run.nights[run.turn + 1] || [], P = PEOPLE[G.decoyFor.pid], dp = POSTS[+G.decoyFor.opt.slice(5)];
    return `<header class="mh"><img src="${img(m.art)}" alt="" width="48" height="48"><div><b class="serif">${m.name} — 거짓 날짜: 언제라고 할까</b><span>${esc(P.name)}에게 "${dp.name}(${dp.place})로 간다"고 흘린다. 다음 달 날짜 칸에서 그날을 고른다 — 그가 밀고자라면 이달·다음 달 매복은 ${dp.name}로 가고, 다음 달이 지나면 헛걸음이 드러난다.</span></div><button class="x" data-act="close" aria-label="닫기">×</button></header>
      <div class="opts">${ns.map((n, i) => `<button class="opt" data-act="pickarg" data-v="${i}"><b>${MONTHS[Math.min(run.turn + 1, LAST_TURN)].num}월 ${n.day}일 밤</b><span>${esc(nightLabel(run.turn + 1, n))}</span></button>`).join('')}</div>`;
  }
  if (G.step === 'obsposts') {
    const n = run.nights[run.turn][G.obsNight];
    return `<header class="mh"><img src="${img(m.art)}" alt="" width="48" height="48"><div><b class="serif">${m.name} — 볼 초소 둘</b><span>눈썰미가 낮아 한 밤에 초소 둘만 지켜본다(${n.day}일 밤). 어느 둘을 볼까.</span></div><button class="x" data-act="close" aria-label="닫기">×</button></header>
      <div class="opts">${[[0, 1], [0, 2], [1, 2]].map(ps => `<button class="opt" data-act="pickarg" data-v="${ps.join(',')}"><b>${ps.map(p => POSTS[p].name).join(' · ')}</b><span>${ps.map(p => POSTS[p].place).join(' · ')} — ${POSTS[[0, 1, 2].find(x => !ps.includes(x))].name}는 못 본다</span></button>`).join('')}<button class="opt quiet" data-act="pickarg" data-v="auto"><b>맡긴다</b><span>아무 둘이나 본다</span></button></div>`;
  }
  if (G.step === 'person2') {
    const ids = REGIONS[m.loc].contacts.filter(x => x !== G.contactFirst);
    return `<header class="mh"><img src="${img(m.art)}" alt="" width="48" height="48"><div><b class="serif">${m.name} — 한 사람 더</b><span>말주변이 좋아 이달에 한 사람을 더 만날 수 있다(두 사람이면 한 사람에 단서 하나씩 · 부탁·순찰 시간·숨은 길·거짓 날짜는 첫 사람에게만 — 둘째 사람에게서는 단서 하나). 먼저 만날 사람: ${PEOPLE[G.contactFirst].name}${G.contactOpt ? ` — ${({ req: '부탁', patrol: '순찰 시간을 묻는다', path: '숨은 길을 묻는다' })[G.contactOpt] || '거짓 날짜'}` : ''}.</span></div><button class="x" data-act="close" aria-label="닫기">×</button></header>
      <div class="opts">${ids.map(pid => `<button class="opt" data-act="pickarg" data-v="two:${pid}"><b>${PEOPLE[pid].name}</b><span>${PEOPLE[pid].role} · 만남 ${run.people[pid].met}</span></button>`).join('')}<button class="opt quiet" data-act="pickarg" data-v="only"><b>${PEOPLE[G.contactFirst].name}만 만난다</b><span>한 사람에게서 단서 둘</span></button></div>`;
  }
  if (G.step === 'person') {
    const ids = REGIONS[m.loc].contacts;
    return `<header class="mh"><img src="${img(m.art)}" alt="" width="48" height="48"><div><b class="serif">${m.name} — 접촉</b><span>말주변 ${m.stats.talk}${m.traits.includes('accent') ? ' · 방언이 안 나온다' : ''} → 단서 ${m.stats.talk >= 4 || m.traits.includes('accent') ? '둘' : '하나'}. 만나면 그 사람이 우리 거처를 안다(두 달). 날은 모른다 — 그 사람 길로 건너거나 그 집에 묵어 준비를 보일 때만 안다.</span></div><button class="x" data-act="close" aria-label="닫기">×</button></header>
      <div class="people-opts">${ids.map(pid => { const P = PEOPLE[pid], p = run.people[pid]; const av = serviceAvail(run, pid); return `<div class="popt">
        <img src="${img(P.art)}" alt="" width="72" height="72"><div><b class="serif">${P.name}</b><span class="role">${P.role} · 만남 ${p.met}${p.mark !== 'unknown' ? ` · ${p.mark === 'trust' ? '믿음' : '의심'}` : ''}</span><p>${P.profile}</p>${pid === 'ferry' ? '<p class="giftline">만나면 다음 달·그다음 달 얼음·물 상태를 말해 준다</p>' : ''}${run.keyPath && run.flags.firstArriveTurn != null && run.keyPath.holders.includes(pid) ? `<p class="giftline">소문: 숨은 길을 아는 두 사람 중 하나${run.flags.pathFrom === pid ? ' — 이 사람에게 들었다' : ''}</p>` : ''}
        ${p.gift != null ? `<p class="giftline">받은 도움: ${esc(GIFTS[pid]?.name || '')}</p>` : giftReady(run, pid) ? `<p class="giftline">다시 만나면 무언가 내줄 것 같다 — 도움을 준다고 밀고자가 아닌 건 아니다</p>` : ''}
        <div class="pbtns"><button class="btn small" data-act="pickarg" data-v="${pid}">만난다</button>${moreWrap(`${PEOPLE[pid].region === 'river' && (p.met || p.mark === 'doubt') ? (p.offended != null ? `<span class="muted small">거짓말을 눈치채고 마음을 닫았다 — 도움·정보를 주지 않는다</span>` : p.discredited != null ? `<span class="muted small">헛걸음으로 신용을 잃었다 — 흘려도 아무도 오지 않는다</span>` : p.mark === 'doubt' ? `<div class="decoyrow"><b>역이용 — 거짓 날짜를 흘린다:</b> ${POSTS.map(pp => `<button class="btn small" data-act="pickarg" data-v="${pid}|decoy${pp.id}">"${pp.name}로 간다"</button>`).join('')}<small>${hostOf(run) === pid ? '숙소 주인이라 준비를 본다 — 숙소를 옮겨야 먹힌다. ' : ''}밀고자라면 이달·다음 달 매복이 그 초소로 간다 → 다른 초소로 건너면 그 밤 경비가 준다(▼▼), 거짓 밤이 지나면 그는 신용을 잃는다(감시 −3 · 남은 달 둑 경비 느슨 · 버스 검문 명단에서 우리가 빠짐). 밀고자가 아니면 거짓말을 눈치채고 마음을 닫는다(신뢰 −1, 도움·정보를 잃는다).</small></div>` : `<span class="muted small">역이용(거짓 날짜): 수첩에서 '의심'으로 표시하면 흘릴 수 있다</span>`) : ''}${av.ok ? `<button class="btn small warm" data-act="pickarg" data-v="${pid}|req">만나서 부탁: ${P.serviceName}${av.price ? ` (${av.payNow ? '지금' : '건너는 달에'} 돈 ${av.price})` : ''}${av.cond ? `<small>${esc(av.cond)}</small>` : ''}</button>` : `<span class="muted">${esc(av.why || (p.used ? '부탁함' : ''))}</span>`}${run.patrol && run.turn >= run.patrol.turn - 1 ? `<button class="btn small warm" data-act="pickarg" data-v="${pid}|patrol">만나서 새 순찰 시간을 묻는다<small>${run.patrolTold?.pid === pid ? '이미 물었다 — 다시 물어도 같은 답' : `${patrolCands(run).includes(pid) ? '' : '교대 소문의 후보가 아니다 — 아마 모른다 · '}밀고자가 아니면 참 시간, 밀고자면 거짓 시간 · 대가: 이 사람은 물은 이달부터 다음 달까지 날을 안다(모른다고 답해도) — 밀고자라면 그동안 건너는 밤 매복(계획 화면 '날을 아는 사람' ▲▲ 크게 키움) · 믿음 표시·누설 기록으로 풀리면 사라진다`}</small></button>` : ''}${run.keyPath && run.flags.firstArriveTurn != null && run.keyPath.holders.includes(pid) && !run.flags.pathFrom ? `<button class="btn small warm" data-act="pickarg" data-v="${pid}|path">만나서 숨은 길을 묻는다<small>아는 사람이면 알려 준다 — 그 사람은 우리가 그 길로 갈 걸 안다(밀고자라면 그 길에 경비를 세운다)</small></button>` : ''}`)}</div></div></div>`; }).join('')}</div>`;
  }
  if (G.step === 'item') {
    return `<header class="mh"><img src="${img(m.art)}" alt="" width="48" height="48"><div><b class="serif">${m.name} — 준비</b><span>손재주 ${m.stats.hand}${m.stats.hand >= 4 ? ' → 값 −1' : ''}. 지금 돈 ${run.money}.</span></div><button class="x" data-act="close" aria-label="닫기">×</button></header>
      <div class="opts">${Object.values(ITEMS).map(I => { const c = prepCost(m, I.id, run); return `<button class="opt" data-act="pickarg" data-v="${I.id}" ${run.money < c ? 'disabled' : ''}><b>${I.name}</b><span>${I.desc}</span><small>값 ${c}${c === 0 ? ' (손재주)' : ''} · 가진 것 ${I.id === 'food' ? run.food : run.items[I.id] || 0}</small></button>`; }).join('')}</div>`;
  }
  return `<header class="mh"><img src="${img(m.art)}" alt="" width="48" height="48"><div><b class="serif">${m.name}</b><span>${m.role} · ${REGIONS[m.loc].name} · 기력 ${m.hp} · 사기 ${m.mor}</span></div><button class="x" data-act="close" aria-label="닫기">×</button></header>
    <div class="opts cmds">${cmds.map(c => `<button class="opt ${m.cmd === c.id ? 'cur' : ''}" data-act="pickcmd" data-v="${c.id}" ${c.disabled ? 'disabled' : ''}><b>${c.label}</b><span>${esc(c.sub || '')}</span></button>`).join('')}
    ${m.loc === 'river' ? ((run.monthStart?.hp?.[m.id] ?? m.hp) <= 0 ? `<button class="opt" disabled><b>건너기</b><span>기력 0 — 이달은 건널 수 없다(이달 초 기력 · 쉬어야 한다)</span></button>` : run.flags.noCrossTurn === run.turn ? `<button class="opt" disabled><b>건너기</b><span>이달은 건너지 않고 기다리기로 했다</span></button>` : `<button class="opt" data-act="plan"><b>건너기</b><span>건너기 계획에서 날·곳·방법을 정한다</span></button>`) : ''}</div>`;
}

// ---------- 수첩 ----------
function notebookModal() {
  const run = G.run;
  const tabs = [['records', `관찰 기록 ${run.records.length}`], ['people', '사람'], ['hyp', '가설'], ['rumors', `소문 ${run.rumors.length}`]];
  let body = '';
  if (G.tab === 'records') {
    body = run.records.length ? `<table class="rec"><thead><tr><th>#</th><th>밤</th><th>특징</th>${POSTS.map(p => `<th>${p.name}<small>${p.short}</small></th>`).join('')}<th>관찰자</th></tr></thead><tbody>
      ${run.records.map(r => `<tr><td>${r.id}</td><td>${MONTHS[r.turn].num}월 ${r.day}일</td><td class="chips">${featChips(r)}</td>${POSTS.map(p => { const s = r.posts[p.id]; return `<td class="st st-${s || 'na'}">${s ? stateShort(s) : '<span class="muted">못 봄</span>'}${r.ambush === p.id ? '<small class="amb">매복 밤 — 근거에서 뺌</small>' : ''}</td>`; }).join('')}<td>${r.confirmed ? `<b class="conf">확인됨</b> 건넌 ${esc(r.byName)}` : `${r.byName} <span class="rel" title="신뢰도">${'●'.repeat(r.rel)}${'○'.repeat(3 - r.rel)}</span>`}</td></tr>`).join('')}
    </tbody></table>
    <div class="rec-cards">${run.records.map(r => `<div class="rcard"><div class="rch"><b>#${r.id} · ${MONTHS[r.turn].num}월 ${r.day}일</b><span class="chips">${featChips(r)}</span></div><ul>${POSTS.map(p => { const s = r.posts[p.id]; return `<li><span>${p.name} <small>${p.short}</small></span><b class="st st-${s || 'na'}">${s ? stateShort(s) : '못 봄'}${r.ambush === p.id ? ' <small class="amb">매복 밤 — 근거에서 뺌</small>' : ''}</b></li>`; }).join('')}</ul><p class="rcf">${r.confirmed ? `<b class="conf">확인됨</b> — 건넌 ${esc(r.byName)}가 가까이서 본 것` : `${r.byName} · 신뢰도 <span class="rel">${'●'.repeat(r.rel)}${'○'.repeat(3 - r.rel)}</span> ${REL_WORD[r.rel]}`}</p></div>`).join('')}</div>
    <p class="fine">신뢰도(관찰자의 눈썰미): ●●● 틀리지 않는다 · ●●○ 가끔(8번에 1번쯤) 틀린다 · ●○○ 자주(4번에 1번쯤) 틀린다. "밤새 움직이지 않음"은 눈썰미가 좋을수록 잘 알아본다.</p>
    ${unseenHtml(run)}`
      : `<p class="empty serif">아직 관찰 기록이 없다. 물안에서 [강가 관찰]을 명령하면 밤 하나의 초소 상태가 여기 쌓인다.</p>${unseenHtml(run)}`;
  } else if (G.tab === 'people') {
    const ids = Object.keys(PEOPLE).filter(pid => run.people[pid].met || run.people[pid].clues.length || REGIONS[PEOPLE[pid].region] && alive(run).some(m => m.loc === PEOPLE[pid].region));
    body = `<div class="pcards">${Object.keys(PEOPLE).map(pid => { const P = PEOPLE[pid], p = run.people[pid]; const known = ids.includes(pid); return `<div class="pcard ${p.mark}">
      <img src="${img(P.art)}" alt="" width="80" height="80"><div class="pc"><b class="serif">${P.name}</b><span class="role">${P.role} · ${REGIONS[P.region].name} · 만남 ${p.met}${p.told ? ' · <em class="told">우리 사정을 안다</em>' : ''}</span>
      ${run.revealedAll ? `<p class="truth ${p.informant ? 'inf' : 'ok'}"><b>정답: ${p.informant ? '밀고자였다' : '밀고자가 아니었다'}</b></p>` : clearedByLog(run, pid).length ? `<p class="truth ok"><b>누설 기록으로 밀고자가 아니다</b> <small>(계획은 이미 이렇게 셈한다)</small></p>` : ''}
      ${cardLines(run, pid).length ? `<ul class="leakrec">${cardLines(run, pid).map(x => `<li class="${x.ok ? 'ok' : 'bad'}"><span class="src">누설 기록</span>${esc(x.text)}</li>`).join('')}</ul>` : ''}
      ${known ? `<p class="prof">${P.profile}</p><ul>${p.clues.map(c => `<li><span class="src">${MONTHS[Math.min(c.turn, LAST_TURN)].num}월 · ${esc(c.by)}</span>${esc(c.text)}</li>`).join('') || '<li class="muted">단서 없음</li>'}</ul>` : '<p class="muted">아직 모른다</p>'}
      ${pid !== 'chief' || p.met ? `<div class="marks">${[['trust', '믿음'], ['unknown', '모름'], ['doubt', '의심']].map(([k, l]) => `<button class="mk ${p.mark === k ? 'on' : ''}" data-act="mark" data-pid="${pid}" data-v="${k}">${l}</button>`).join('')}</div>` : ''}</div></div>`; }).join('')}</div>
      <p class="fine">말이 안 맞는 단서가 둘 이상 풀리지 않으면 의심할 만하다. 의심스러운 일도 다시 만나면 풀리는 경우가 있다. 밀고자는 한 명일 수도, 둘일 수도 있다. 도움(감자·옷·주소)을 준다고 밀고자가 아닌 건 아니다.</p>
      <details class="rulefold"><summary><b>누설 규칙 ›</b> 밀고자는 거처·날을 아는 달엔 반드시 흘린다 — 조용한 달에 알던 사람은 밀고자가 아니다</summary><p class="fine rule">${esc(LEAK_RULE)} · 거처는 만난 뒤 두 달, 숙소를 옮기면 전 주인은 옮긴 그 달만, 지금 숙소 주인·부탁한 사람은 계속 안다 · 떠나던 밤 닭을 맡긴 이웃은 우리가 떠난 걸 안다(그달 솔골 소식이 단서) · 날까지 아는 밀고자는 반드시 매복을 부른다 — 날을 알았는데 둑이 조용했다면 그 사람은 밀고자가 아니다(순찰 시간을 물은 사람은 <b>물은 그 달부터</b> 다음 달까지 날을 안다) · 사람 카드의 '누설 기록'이 이 규칙대로 자동으로 쌓인다.</p></details>
      <p class="fine rule"><b>역이용</b> · '의심'으로 표시한 사람에게 [접촉 → 거짓 날짜]로 "N초소로 간다"고 흘린다. 그가 밀고자이고 우리 진짜 날을 모르면: 이달·다음 달 매복은 N초소로 간다(다른 초소로 건너면 그 밤 경비 ▼▼, N초소로 가면 매복) · 거짓 밤이 지나면 그는 신용을 잃는다 — 감시 −3, 그 뒤로 흘려도 감시·매복 없음, 남은 달 둑 경비가 느슨(▼), 버스 검문 명단에서 우리 인상착의가 빠진다. 틀렸다면(무고한 사람) 거짓말을 눈치채고 마음을 닫는다 — 신뢰 −1, 도움·순찰 시간·숨은 길을 더는 주지 않는다.</p>`;
  } else if (G.tab === 'hyp') {
    const h = run.hyp;
    const fSel = (k, v) => `<select data-act="hyp" data-k="${k}" data-f="f" aria-label="조건"><option value="">[조건]</option>${Object.values(FEATURES).map(f => `<option value="${f.id}" ${v === f.id ? 'selected' : ''}>${f.name}</option>`).join('')}</select>`;
    const pSel = (k, v) => `<select data-act="hyp" data-k="${k}" data-f="p" aria-label="초소"><option value="">[초소]</option>${POSTS.map(p => `<option value="${p.id}" ${v === p.id ? 'selected' : ''}>${p.name} · ${p.place}</option>`).join('')}</select>`;
    const ev = (k) => {
      const hh = h[k];
      if (hh.p == null || (k !== 'cairn' && hh.f == null)) return '';
      const pins = run.records.filter(r => hh.pins.includes(r.id));
      return `<div class="pins">근거로 꽂은 기록: ${run.records.map(r => `<button class="pin ${hh.pins.includes(r.id) ? 'on' : ''}" data-act="pin" data-k="${k}" data-id="${r.id}">#${r.id}</button>`).join('') || '<span class="muted">기록 없음</span>'}</div>`;
    };
    const K = run.rules.kinds;
    const rows = {
      gap: `<div class="hyp"><span class="hk">빈틈</span><p class="serif">${fSel('gap', h.gap.f)} 에는 ${pSel('gap', h.gap.p)} 가 빈다.</p>${ev('gap')}</div>`,
      cairn: `<div class="hyp"><span class="hk">돌탑</span><p class="serif">${pSel('cairn', h.cairn.p)} 의 경비는 사람이 아니다. 단 ${fSel('cairn', h.cairn.f)} 에는 진짜 순찰이 지나간다.</p>${ev('cairn')}</div>`,
      surge: `<div class="hyp"><span class="hk">증원</span><p class="serif">${fSel('surge', h.surge.f)} 에는 ${pSel('surge', h.surge.p)} 경비가 둘로 는다.</p>${ev('surge')}</div>`,
      dog: `<div class="hyp"><span class="hk">개</span><p class="serif">${pSel('dog', h.dog.p)} 엔 개가 있다. 단 ${fSel('dog', h.dog.f)} 에는 개를 들여놓는다.</p>${ev('dog')}</div>`,
    };
    body = `<p class="fine lead">이 강의 경비 규칙은 셋이다: ${K.map(k => ({ gap: '빈틈', cairn: '돌탑', surge: '증원', dog: '개' }[k])).join(' · ')} (판마다 네 가지 중 셋, 초소와 조건도 판마다 다르다). <b>규칙끼리 조건은 겹치지 않는다</b> — 한 조건은 많아야 한 규칙에만 걸린다(소거로 좁혀도 된다). ${K.includes('cairn') ? `<b>돌탑을 세우는 자리는 사람이 잘 안 건너는 험한 데다</b> — 얼음은 고르지 않고 물살은 세다(계획 화면이 셈에 넣는다). 돌탑은 '움직이지 않음' 한 건으로는 의심까지, 서로 다른 조건의 밤 둘에서 봐야 확인이다. ` : ''}<b>조건이 여럿 겹친 밤 한 건</b>으로는 어느 조건 때문인지 모른다 — '후보 조건 중 하나'다. 다른 조건만 있는 밤에 그 초소가 평소대로였으면 그 조건을 지운다(교차 확인). 기록을 비교해 빈칸을 채운다. 맞는지는 강을 건넌 뒤에야 안다. 건너기 계획에서 가설과 맞는 밤·곳에 표식이 붙는다.</p>
      <div class="hyps">${K.map(k => rows[k]).join('')}</div>`;
  } else {
    body = run.rumors.length ? `<ul class="rumors">${run.rumors.map(r => `<li><span class="src">${MONTHS[Math.min(r.turn, LAST_TURN)].num}월</span>${esc(r.text)}</li>`).join('')}</ul><p class="fine">소문은 반쯤만 맞거나 틀릴 수 있다. 누가 한 말인지 보라.</p>` : '<p class="empty serif">들은 소문이 없다.</p>';
  }
  return `<header class="mh nb"><b class="serif">수첩</b><nav class="tabs">${tabs.map(([k, l]) => `<button class="tab ${G.tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${l}</button>`).join('')}</nav><button class="x" data-act="close" aria-label="닫기">×</button></header><div class="nb-body">${body}</div>`;
}
const REL_WORD = { 3: '틀리지 않는다', 2: '가끔 틀린다', 1: '자주 틀린다' };
// 아직 못 본 조건: 조건마다 관찰 기록이 몇 건인지
function unseenHtml(run) {
  const cnt = f => run.records.filter(r => r.f.includes(f)).length;
  return `<div class="unseen"><b>조건별 관찰</b> ${Object.values(FEATURES).map(f => `<span class="chip f-${f.id} ${cnt(f.id) ? '' : 'off'}">${f.short} ${cnt(f.id) ? cnt(f.id) + '건' : '아직 못 봄'}</span>`).join('')}<span class="chip ${run.records.some(r => !r.f.length) ? '' : 'off'}">조건 없는 밤 ${run.records.filter(r => !r.f.length).length}건</span><p class="fine">규칙은 조건 하나에 걸린다. 못 본 조건이 있는 밤을 지켜보면 새로 알게 될 가능성이 크다.</p></div>`;
}
const stateShort = s => ({ empty: '빔', one: '하나', two: '둘', still: '하나 · 움직이지 않음', patrol: '순찰 하나 · 걸어 지나감', dog: '하나 + 개' }[s]);

// ---------- 건너기 계획 ----------
function planModal() {
  const run = G.run;
  const d = G.planDraft;
  const nights = run.nights[run.turn];
  const m0 = month(run);
  const meths = methodAvail(run);
  const riverMs = at(run, 'river');
  const check = canCross(run, d.who, d.method);
  const broker = d.method === 'broker';
  const left = monthsLeft(run.turn);
  return `<header class="mh"><div><b class="serif">건너기 계획 — ${m0.num}월</b><span>강: ${m0.river}. 날·곳·방법·사람을 고른다. 결과는 이달 말에. <em class="${left <= 1 ? 'warnx' : ''}">${left <= 1 ? '마지막 기회다 — 이달이 지나면 여정이 끝난다.' : left === 2 ? '남은 달 2 — 다음 달이 마지막이다. 이달 실패해 기력이 0이 되면 마지막 달엔 건널 수 없다.' : `남은 달 ${left}(이달 포함).`}</em></span></div><button class="x" data-act="close" aria-label="닫기">×</button></header>
  <div class="plan">
    <div class="prow"><h4>방법</h4><div class="seg">${meths.map(mm => `<button class="sg ${d.method === mm.id ? 'on' : ''}" data-act="pm" data-v="${mm.id}" ${mm.ok ? '' : 'disabled'}><b>${mm.name}</b><span>${mm.sub}${mm.why ? ' · ' + mm.why : ''}</span></button>`).join('')}</div>
      ${run.flags.broker || run.flags.guide || run.flags.bribed ? '<p class="fine">부탁한 사람의 길로 건너면 그 사람이 날과 곳을 안다.</p>' : '<p class="fine">브로커·어부·경비병에게 [접촉 → 부탁]하면 방법이 늘어난다. 그 길로 건너면 그 사람이 날과 곳을 안다.</p>'}</div>
    ${patrolRowHtml(run, d)}
    ${(() => { const h = run.hyp; const any = Object.values(h).some(x => x.p != null || x.f != null); return any ? '' : '<p class="onboard">아직 가설이 없다 — 그래서 모든 초소를 "경비 하나"로 보고 12칸이 거의 다 \'매우 위험\'으로 나온다(정상이다). 관찰 2~3건 뒤 가설을 세우면 칸마다 달라진다. <button class="link" data-act="hyptab">수첩 › 가설</button>에 빈칸을 채우면 여기 예상이 바로 바뀐다.</p>'; })()}
    ${broker ? `<p class="fine warn">브로커 길은 날과 곳을 브로커가 정한다. 그가 믿을 만한지는 수첩을 보라.</p>` : `
    <div class="prow"><h4>날</h4><div class="seg">${nights.map((n, i) => `<button class="sg ${d.night === i ? 'on' : ''}" data-act="pn" data-v="${i}"><b>${n.day}일</b><span class="chips">${featChips(n)}</span></button>`).join('')}</div></div>
    <div class="prow"><h4>곳</h4><div class="seg posts">${POSTS.map(p => { const marks = d.night != null ? hypMarks(run, nights[d.night], p.id) : []; const hz = hazardAt(run, p.id); const pr = d.night != null ? planRiskM(run, { ...d, post: p.id }) : null; return `<button class="sg ${d.post === p.id ? 'on' : ''}" data-act="pp" data-v="${p.id}"><b>${p.name} · ${p.place}</b><span>${ICE_WORD[m0.ice]}: ${run.iceInfo[run.turn] || d.method === 'guide' ? hazWord(hz) + (d.method === 'guide' ? ' — 어부가 짚는다' : run.iceTold?.[run.turn] ? (run.iceTold[run.turn].src === 'lodging' ? ' — 그물 창고에서 들음' : ' — 어부가 말함') : '') : '? 모른다'}${d.method === 'bribe' && p.id === run.rules.guardPost ? ' · 매수한 경비병의 초소' : ''}</span>${marks.map(x => `<em class="hm hm-${x.kind}">${x.text}</em>`).join('')}${Object.keys(run.people).filter(pid => run.people[pid].decoy != null && run.turn - run.people[pid].decoy <= 1 && run.people[pid].decoyPost === p.id).map(pid => `<em class="hm hm-surge">거짓 날짜로 흘린 곳 — ${esc(PEOPLE[pid].name)}${run.people[pid].mark === 'doubt' ? '(의심)' : ''}가 밀고자면 매복</em>`).join('')}${run.flags.pathFrom && run.flags.pathPost === p.id && d.method !== 'broker' ? `<em class="hm hm-gap">숨은 길(${esc(PEOPLE[run.flags.pathFrom].name)}에게 들음)</em>` : ''}${pr ? `<em class="lv lv-${lvCls(pr.level)}">예상 ${pr.level}</em>` : ''}</button>`; }).join('')}</div></div>`}
    ${(() => { const pr = broker ? null : planRiskM(run, d); if (!pr) return `<p class="fine">날과 곳을 고르면 예상 위험(낮음·보통·위험·매우 위험)과 그 이유가 보인다.</p>`;
      const mark = f => f.dir ? (f.dir > 0 ? (f.size === '크게' ? '▲▲ ' : '▲ ') : (f.size === '크게' ? '▼▼ ' : '▼ ')) : '· ';
      const li = f => `<li class="${f.dir > 0 ? 'up' : f.dir < 0 ? 'down' : ''} ${f.leak ? 'leak' : ''} ${f.fact ? 'fact' : ''}">${mark(f)}${f.fact ? '<b class="conf">확인됨</b> ' : f.hyp ? '<b class="hypb">내 가설</b> ' : f.trust ? '<b class="hypb">내 판단</b> ' : ''}${esc(f.hyp ? f.t.replace('강둑 기본: 내 가설: ', '강둑 기본: ') : f.t)}${f.dir ? ` <small>${esc(sizeTail(f))}</small>` : f.small ? ' <small>(영향 작음)</small>' : ''}</li>`;
      const top = [...pr.factors].filter(f => f.dir).sort((a, b) => Math.abs(b.delta || 0) - Math.abs(a.delta || 0)).slice(0, 3);
      return `<div class="riskbox lv-${lvCls(pr.level)}"><h4>예상: 한 사람당 <b>${pr.level}</b> <small>(이런 밤 ${pr.freq})</small>${pr.ifWrong ? ` <small>(${pr.ifRight ? `가설이 맞다면 ${pr.ifRight} · ` : ''}가설이 틀리면 ${pr.ifWrong})</small>` : ''}${pr.ifTrustWrong ? ` <small>(믿음이 틀리면 ${pr.ifTrustWrong})</small>` : ''}</h4>
        ${pr.n > 1 ? `<p class="who-risk">${['', '', '둘', '셋', '넷', '다섯'][pr.n] || pr.n + '명'} 중 누구라도 못 건널 가능성: <em class="lv lv-${lvCls(pr.anyLevel)}">${pr.anyLevel}</em> <small>(이런 밤 ${pr.anyFreq})${pr.any - pr.total < 0.06 ? ' — 출발·강둑에서 걸리면 무리가 함께 걸리는 몫이 커서, 사람 수만큼 늘지는 않는다' : ''}</small></p>` : ''}
        ${pr.ev ? `<p class="who-risk">경비 가설 ${esc(pr.ev.text)}${pr.ev.confirmed ? (pr.factors.some(f => f.key === 'bank.confirm') ? ' — 확인됨, 그리고 이 밤과 조건이 똑같은 밤을 본 적 있다(강둑 ▼)' : ' — 확인됨 · 다만 이 밤과 조건이 똑같은 밤은 본 적 없다(▼ 없음)') : ` — <b>아직 확인 안 됨</b>: ${esc(pr.ev.need || '●●● 관찰 또는 2건이면 확인')}`}</p>` : ''}
        <p class="who-risk">단계마다 쌓인다: ${pr.stages.map(x => `${x.name} <em class="lv lv-${lvCls(x.word)}">${x.word}</em>`).join(' · ')}${pr.stages.every(x => x.word === '낮음') && pr.level !== '낮음' ? ` <small>— 한 사람이 세 단계를 모두 넘어야 하므로 단계마다 낮아도 합치면 ${pr.level}${pr.n > 1 ? `, 여럿이면 '누구라도'는 더 크다` : ''}</small>` : ''}</p>
        <p class="who-risk">사람마다: ${pr.people.map(x => `<em class="lv lv-${lvCls(x.level)}">${esc(x.name)} ${x.level}</em>${x.why.length ? `<small>(${esc(x.why.join('·'))})</small>` : ''}`).join(' ')}</p>
        <ul class="top3">${top.map(li).join('')}</ul>
        <details class="why-fold" ${window.innerWidth > 760 ? 'open' : ''}><summary>근거 전부 (${pr.factors.length}줄)</summary><p class="fine">${esc(SIGN_BASIS)}</p><ul>${pr.factors.map(li).join('')}</ul></details>
        ${pr.iceKnown ? '' : '<p class="fine warn">이달 얼음·물 상태는 계절로 짐작했다. 늙은 어부를 만나거나 어부의 그물 창고에 묵으면 곳마다 정확히 안다.</p>'}<details class="why-fold"><summary>등급 읽는 법</summary><p class="fine">'한 사람당'은 한 사람이 이 밤 건너지 못할 가능성, '누구라도'는 무리 중 한 명이라도 빠질 가능성이다. 등급: 낮음 = 스무 번에 한 번 미만 · 보통 = 스무~여덟 번에 한 번 · 위험 = 여덟~세 번에 한 번 · 매우 위험 = 세~두 번에 한 번 · 절망적 = 두 번에 한 번 이상. 아직 확인 안 된 가설은 틀릴 몫(여덟 번에 한 번꼴)까지 셈에 넣는다 — 그래서 '가설이 맞다면'이 따로 나온다. 이 예상과 실제 판정은 <b>같은 셈·같은 입력(이달 초 상태)</b>이다 — 판정은 여기에 '계획 때 모르던 것'(실제 경비·물살·누가 알렸나)과 '건너며 고른 것'만 더한다. ▲▲/▲는 그 줄 하나가 한 사람이 못 건널 가능성을 바꾸는 크기다 — ▲▲는 스무 번에 한 번꼴 이상, ▲는 그보다 작게(절대 기준). 같은 줄이라도 그달 강 상태·다른 줄과 겹쳐 크기가 달라질 수 있다. 경비는 <b>확인됨</b>(건넌 사람이 본 것) &gt; <b>내 가설</b> 순으로 본다. '믿음' 표시는 내 판단이라 틀렸을 수 있다. 이달 명령으로 바뀌는 감시·물자·기력은 다음 달 건너기부터 셈한다.</p></details></div>`; })()}
    <div class="prow"><h4>누가 <small class="who-sum">건널 사람 ${d.who.length}명${d.who.length ? ': ' + d.who.map(id => memberById(run, id).name).join(', ') : ''}${riverMs.filter(m => !d.who.includes(m.id)).length ? ` · 물안에 남는 사람: ${riverMs.filter(m => !d.who.includes(m.id)).map(m => m.name).join(', ')}` : ''}</small></h4><div class="seg who">${riverMs.map(m => { const on = d.who.includes(m.id); return `<button class="sg ${on ? 'on' : 'off'}" data-act="pw" data-v="${m.id}" ${(run.monthStart?.hp?.[m.id] ?? m.hp) <= 0 ? 'disabled' : ''} aria-pressed="${on}"><i class="check" aria-hidden="true">${on ? '✓' : ''}</i><img src="${img(m.art)}" alt="" width="40" height="40"><b>${m.name} <em class="wtag">${(run.monthStart?.hp?.[m.id] ?? m.hp) <= 0 ? '못 일어남 — 건널 수 없다' : on ? '건넌다' : '남는다'}</em></b><span>체력 ${m.stats.str} · 침착 ${m.stats.calm} · 기력 ${m.hp}${m.traits.length ? ' · ' + m.traits.map(t => TRAITS[t].name).join('·') : ''}</span></button>`; }).join('')}</div>
      <p class="fine">카드를 눌러 넣고 뺀다(✓ = 건넌다). 건너는 사람은 이달 다른 명령을 하지 않는다. ${left <= 1 ? '이달이 마지막이다 — 남는 사람은 이번 여정에서 강을 건너지 못한다.' : '남은 사람은 물안에 남아 다음 달 다시 계획할 수 있다.'}</p></div>
    ${knowHtml(run, d)}
    ${(() => { const lt = d.who.map(id => memberById(run, id)).find(m => m && m.traits.includes('light')); return lt && d.who.length > 1 && riverKind(run.turn) === 'ice' ? `<p class="fine warn">얼음에서 "가장 가벼운 ${J(lt.name, '가', '이')} 앞에서 짚는다"를 고르면 나머지는 덜 위험하지만, ${lt.name}의 위험 ▲▲(13살 미만이면 어른이 뒤에서 허리끈을 잡는다) — 무사해도 마음에 남는다. 물(여울·불어난 물)에서는 아이를 업는다.</p>` : ''; })()}
    <div class="prow gear"><h4>물자</h4><p>${['coat', 'cloth', 'pole', 'rope'].map(k => `<span class="chip ${run.items[k] ? 'on' : 'off'}">${ITEMS[k].name} ${run.items[k] || 0}</span>`).join('')}</p><p class="fine ${farMoney(run).short ? 'warn' : ''}">${esc(farMoney(run).text)}</p></div>
  </div>
  <footer class="mf">${check.ok && (broker || (d.night != null && d.post != null)) ? (() => { const pr = broker ? null : planRiskM(run, d); return pr ? `<span class="mf-risk">${pr.n > 1 ? `${['', '', '둘', '셋', '넷', '다섯'][pr.n] || pr.n + '명'} 중 누구라도` : '이 계획'}: <em class="lv lv-${lvCls(pr.n > 1 ? pr.anyLevel : pr.level)}">${pr.n > 1 ? pr.anyLevel : pr.level}</em></span>` : ''; })() : `<span class="muted">${!check.ok ? esc(check.why) : '날과 곳을 고르라'}</span>`}
    ${run.plan ? '<button class="btn quiet" data-act="plancancel">계획 취소</button>' : ''}
    <button class="btn primary" data-act="planok" ${check.ok && (broker || (d.night != null && d.post != null)) ? '' : 'disabled'}>이 계획으로</button></footer>`;
}

// 순찰 시간 — 어느 말을 믿을까(출처별). 기본값은 수첩의 믿음/의심 표시, 거짓으로 드러난 시간은 고르지 못한다.
function patrolRowHtml(run, d) {
  if (!run.patrol || run.turn < run.patrol.turn || ['guide', 'broker'].includes(d.method)) return '';
  const opts = patrolOptions(run); if (!opts.length) return '';
  const pick = patrolPick(run, d);
  const tag = o => o.isFalse ? '거짓으로 드러났다' : o.isTrue ? '지난번에 맞았다' : o.mark === 'trust' ? '내 표시: 믿음' : o.mark === 'doubt' ? '내 표시: 의심' : o.cleared ? '누설 기록으로 밀고자 아님' : '믿을 만한지 모름';
  return `<div class="prow"><h4>순찰 시간 — 어느 말을 믿을까</h4><div class="seg">${opts.map(o => `<button class="sg ${pick && pick.pid === o.pid ? 'on' : ''}" data-act="ppt" data-v="${o.pid}" ${o.isFalse ? 'disabled' : ''}><b>${esc(PEOPLE[o.pid].name)} <small>(${MONTHS[Math.min(o.turn, LAST_TURN)].num}월)</small></b><span>"${esc(o.said)}" · ${tag(o)}</span></button>`).join('')}<button class="sg ${!pick ? 'on' : ''}" data-act="ppt" data-v="none"><b>아무 말도 믿지 않는다</b><span>모를 때처럼 셈한다(강둑 ▲▲)</span></button></div><p class="fine">기본값은 수첩 표시(믿음·누설 기록으로 확정 → 모름 → 의심, 같으면 최근에 들은 것). 거짓으로 드러난 시간은 고를 수 없다. 고른 시간이 틀렸다면 판정에 '계획 때 모르던 것'으로 나온다.</p></div>`;
}
// ---------- 월말 보고 ----------
function reportModal() {
  const run = G.run;
  const rep = run.cur;
  const t = rep.turn;
  if (G.page === 0) {
    return `<div class="paper"><header class="ph"><span class="serif">${MONTHS[Math.min(t, LAST_TURN)].num}월 말 보고</span><small>${run.group}</small></header>
      <section><h4>이달의 결과 <small>큰 일 먼저</small></h4>${(() => { const W = WIDE(), L = reportOrder(rep.lines); const key = L.filter(isBigLine); if (W || L.length <= 6) return `<ul class="lines">${L.map(l => lineHtml(l)).join('')}</ul>`; const rest = L.filter(l => !key.includes(l)); const head = [...key, ...rest.slice(0, Math.max(0, 5 - key.length))]; const tail = L.filter(l => !head.includes(l)); return `<ul class="lines">${head.map(l => lineHtml(l)).join('')}</ul>${tail.length ? `<details class="rp-fold"><summary>나머지 ${tail.length}줄</summary><ul class="lines">${tail.map(l => lineHtml(l)).join('')}</ul></details>` : ''}`; })()}</section>
      ${rep.news.length ? `<section>${WIDE() ? `<h4>새로 알게 된 것 <small>수첩에 적었다</small></h4>` : `<details class="rp-fold"><summary>새로 알게 된 것 ${rep.news.length}줄 — 수첩에 적었다</summary>`}<ul class="news">${rep.news.map(n => `<li class="n-${n.kind}">${n.kind === 'record' ? '<b>관찰</b>' : n.kind === 'clue' ? '<b>사람</b>' : '<b>소문</b>'}${esc(n.text)}${n.rel ? ` <span class="rel">${'●'.repeat(n.rel)}${'○'.repeat(3 - n.rel)}</span>` : ''}</li>`).join('')}</ul>${WIDE() ? '' : '</details>'}</section>` : ''}
      ${alive(run).some(m => m.loc !== 'far') ? `<p class="fine farmoney ${farMoney(run).short ? 'warn' : ''}">${esc(farMoney(run).text)}</p>` : ''}
      <section class="regions"><h4>감시의 눈</h4>${['home', 'river'].map(r => `<span>${REGIONS[r].name} ${watchBar(run.watch[r])} <b>${run.watch[r]}</b></span>`).join('')}${WIDE() ? `<p class="fine">${esc(WATCH_RULE)}</p>` : `<details class="rp-fold"><summary>감시 규칙</summary><p class="fine">${esc(WATCH_RULE)}</p></details>`}</section>
      <footer><button class="btn" data-act="rpnext">${run.pendingEvent ? '이달의 일' : '다음 달로'}</button></footer>${run.pendingEvent && EVENTS[run.pendingEvent] ? `<img src="${img(seasonArt(evArt(EVENTS[run.pendingEvent], run), run.turn))}" alt="" width="1" height="1" style="position:absolute;opacity:0;pointer-events:none">` : ''}</div>`;
  }
  const ev = EVENTS[G.eventResult ? G.lastEvent : run.pendingEvent];
  if (!ev) return '';
  const res = G.eventResult;
  return `<div class="paper event"><div class="evart" style="background-image:url(${img(seasonArt(evArt(ev, run), run.turn))})"></div>
    <header class="ph"><span class="serif">${esc(evTitle(ev, run))}</span><small>${esc(evPlace(ev, run))}</small></header>
    <div class="evtext serif">${ev.text(run).map(s => `<p>${esc(s)}</p>`).join('')}</div>
    ${res ? `${G.lastChoice ? `<p class="chosen">✓ 고른 것: ${esc(G.lastChoice)}</p>` : ''}<ul class="lines">${res.map(l => lineHtml(l)).join('')}</ul><footer><button class="btn" data-act="rpdone">${run.pendingEvent ? '이어서 — ' + esc(evTitle(EVENTS[run.pendingEvent], run)) : G.preFlow ? `그리고 ${MONTHS[Math.min(run.turn, LAST_TURN)].num}월 한 달 — 월말 보고로` : '다음 달로'}</button></footer>`
      : `<div class="evch">${ev.choices(run).map((c, i) => { const okc = choiceOk(run, c); return `<button class="btn" data-act="evch" data-i="${i}" ${okc ? '' : 'disabled'}>${esc(c.label)}${c.sub ? `<small>${esc(c.sub)}${okc ? fullNote(run, i, c) : ''}${okc ? '' : ` — ${c.need?.money != null && run.money < c.need.money ? `돈이 모자란다(가진 돈 ${run.money})` : '식량이 모자란다'}`}</small>` : ''}</button>`; }).join('')}</div>`}
  </div>`;
}
// 미리보기 = 결과와 같은 함수: 선택지에 '사기 +'가 적혀 있으면 사본 판에서 그 선택을 실제로 돌려 보고, 오르지 않으면 '이미 가득'이라고 적는다
const fullCache = new Map();
function fullNote(run, i, c) {
  if (!/사기 \+/.test(c.sub || '')) return '';
  const key = `${run.seed}|${run.turn}|${run.pendingEvent}|${i}|${run.members.map(m => m.mor).join('')}`;
  if (fullCache.has(key)) return fullCache.get(key);
  let note = '';
  try { const R = deserializeRun(serializeRun(run)); R.pendingEvent = run.pendingEvent; R.eventQueue = []; const L = applyEventChoice(R, i); if (!L.some(l => l.d.some(d => /사기/.test(d.label || '') && d.amt > 0))) note = ' — 사기는 이미 가득(5)이라 오르지 않는다'; } catch (e) { note = ''; }
  fullCache.set(key, note); return note;
}
// 접촉 시트(모바일): 사람마다 '만난다'만 펼쳐 두고 나머지 묻기는 접는다 — 다섯 사람 × 버튼 넷이 화면 넷을 차지하던 문제
const moreWrap = html => !String(html).replace(/<[^>]+>|\s/g, '').length ? html : WIDE() ? html : `<details class="pmore"><summary>부탁·순찰 시간·숨은 길·역이용 ›</summary>${html}</details>`;
// 계획 화면은 클릭마다 다시 그린다 — 같은 상태·같은 계획이면 계산을 다시 하지 않는다(날×곳 버튼 예상)
const prMemo = new Map();
function planRiskM(run, d) {
  const key = [run.seed, run.turn, run.records.length, run.leakLog?.length || 0, run.flags.lodging, JSON.stringify(run.hyp), Object.values(run.people).map(p => p.mark + (p.decoy ?? '') + (p.met || 0)).join(','), run.members.map(x => `${x.id}${x.cmd || ''}${x.arg ? JSON.stringify(x.arg) : ''}${x.hp}${x.loc}`).join('|'), JSON.stringify(run.items), JSON.stringify(d)].join('#');
  if (prMemo.has(key)) return prMemo.get(key);
  const r = planRisk(run, d); if (prMemo.size > 300) prMemo.clear(); prMemo.set(key, r); return r;
}
function lineHtml(l) {
  return `<li class="${l.tag ? 't-' + l.tag : ''}">${l.art ? `<img src="${img(l.art)}" alt="" width="28" height="28">` : '<span class="dot"></span>'}<div><p>${esc(l.text)} ${deltaChips(l.d)}</p>${l.why ? `<p class="why">${esc(l.why)}</p>` : ''}${l.rule ? `<details class="rulefold"><summary>규칙 ›</summary><p class="why">${esc(l.rule)}</p></details>` : ''}</div></li>`;
}

// 판정 근거: 요약(종합 + 가장 큰 요인 둘) + '근거 전부' 접기 — 폰에서 10줄 넘게 펼쳐지던 문단
function basisHtml(basis) {
  if (!basis) return '';
  const i = basis.lastIndexOf(' → ');
  if (i < 0) return `<p class="basis"><b>판정 근거</b> ${esc(basis)}</p>`;
  const head = basis.slice(0, i), tail = basis.slice(i + 3);
  const items = head.split(head.includes(' ¦ ') ? ' ¦ ' : ' · ').filter(Boolean);
  // 방금 고른 것(내 선택)은 크기와 상관없이 맨 위 — '그래도 간다'의 몫이 접힌 목록 안에 숨지 않게
  const rank = t => /^[▲▼]+ 내 선택:/.test(t) ? -1 : /^▲▲|^▼▼/.test(t) ? 0 : /▲▲|▼▼/.test(t) ? 1 : /^▲|^▼/.test(t) ? 2 : 3;
  const top = [...items].map((t, k) => ({ t, k })).sort((a, b) => rank(a.t) - rank(b.t) || a.k - b.k).slice(0, items.some(t => rank(t) < 0) ? 3 : 2).filter(x => rank(x.t) < 3);
  return `<div class="basis"><p><b>판정 근거</b> ${esc(tail)}</p>${top.length ? `<p class="basis-top">${top.map(x => esc(x.t)).join('<br>')}</p>` : ''}<details class="why-fold"><summary>근거 전부 (${items.length}줄)</summary><ul>${items.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details></div>`;
}
// ---------------- 건너기 연출 ----------------
function crossScreen() {
  const run = G.run, cs = G.cs;
  if (!cs) return '<section class="screen cross"></section>';
  // 한 번에 여러 장면이 생기면(강둑에서 들킴 → 놓친 손) 하나씩 넘겨 본다
  const shown = Math.min(G.csShown || cs.beats.length, cs.beats.length);
  const atLast = shown >= cs.beats.length;
  const b = cs.beats[shown - 1];
  const art = b?.art || 'beat_bank';
  return `<section class="screen cross ${b?.id === 'caught' ? 'caught' : ''}">
    <div class="art beat" style="background-image:url(${img(art)})"></div><div class="grain"></div>
    <div class="beats-rail">${(() => { const cur = b ? { depart: 0, bank: 1, caught: 1, ice: 2, ice2: 2, far: 3, back: cs.beats.length > 2 ? 2 : 1 }[b.id] : 0; return ['출발', '강둑', '얼음·물', '건너편'].map((n, i) => `<span class="${i <= cur ? 'done' : ''} ${i === cur ? 'now' : ''}">${n}</span>`).join(''); })()}</div>
    <div class="beat-card">
      <h3 class="serif">${b ? b.title : ''}</h3>
      ${b ? b.text.map(s => `<p class="serif">${esc(s)}</p>`).join('') : ''}
      ${basisHtml(b?.basis)}
      <div class="beat-actions">${!atLast ? '<button class="btn" data-act="csnext">계속</button>' : cs.pending ? cs.pending.options.map(o => `<button class="btn" data-act="cschoice" data-v="${o.id}">${esc(o.label)}<small>${esc(o.sub || '')}</small></button>`).join('') : `<button class="btn" data-act="${cs.done ? 'csdone' : 'csnext'}">${cs.done ? (cs.crossed.length ? '건넌 뒤' : '돌아간다') : '계속'}</button>`}</div>
    </div>
  </section>`;
}

// ---------------- 부분 공개: 일부만 건넌 달 ----------------
function partialScreen() {
  const run = G.run, P = G.partial;
  const remain = alive(run).filter(m => m.loc !== 'far');
  return `<section class="screen reveal scroll">
    <div class="art dim" style="background-image:url(${img(SNOW_GROUND(run.turn) ? 'beat_far' : 'cx_far_spring')})"></div><div class="grain"></div>
    <div class="wrap">
      <h2 class="serif">건넌 사람이 본 것</h2>
      <p class="lead">${esc(P.who.join(', '))}${josaW(P.who[P.who.length - 1])} 강을 건넜다. ${['river', 'home'].map(l => { const r = remain.filter(m => m.loc === l); return r.length ? `${esc(r.map(m => m.name).join(', '))}${josaW2(r[r.length - 1].name)} 아직 ${l === 'river' ? '물안' : '솔골'}에 있다.` : ''; }).join(' ')}${run.members.filter(m => m.status === 'stayed').map(m => ` ${esc(J(m.name, '는', '은'))} ${esc(m.lostWhy?.split(' — ')[0] || '물안에 남았다')}.`).join('')}</p>
      <div class="rv-rules"><div class="rv right"><span class="hk">확인됨</span><p class="serif truth">${esc(P.fact)}</p><p class="mine">수첩 › 관찰 기록에 <b>확인됨</b>으로 적었다. 건너기 계획은 이 초소를 가설 대신 이 사실로 셈한다.</p></div></div>
      <p class="fine">나머지 규칙과 누가 밀고자였는지는 마지막 사람까지 결말이 난 뒤에 공개된다 — 남은 사람의 추리는 계속된다.</p>
      <div class="foot"><button class="btn" data-act="afterpartial">물안의 달로 돌아간다</button></div>
    </div></section>`;
}
const josaW = w => (w ? J(w, '가', '이').slice(w.length) : '');
const josaW2 = w => (w ? J(w, '는', '은').slice(w.length) : '');
// ---------------- 정답 공개 ----------------
function revealScreen() {
  const run = G.run;
  run.revealedAll = true;
  const R = reveal(run);
  const last = run.crossings[run.crossings.length - 1];
  return `<section class="screen reveal scroll">
    <div class="art dim" style="background-image:url(${img((() => { const c = run.crossings.filter(x => x.crossed.length).pop() || run.crossings[run.crossings.length - 1]; return c && !SNOW_GROUND(c.turn) ? 'cx_far_spring' : 'beat_far'; })())})"></div><div class="grain"></div>
    <div class="wrap">
      <h2 class="serif">그 강의 규칙</h2>
      <p class="lead">${(() => { const cs = run.crossings.filter(x => x.crossed.length); return cs.length ? `${cs.map(c => `${nightLabel(c.turn, c.night)} · ${c.plan.method === 'broker' ? '브로커 길' : POSTS[c.plan.post].place}`).join(' / ')}. 건너고 나서야 알게 된 것들.` : '아무도 강을 건너지 못했다. 끝나고 나서야 알게 된 것들.'; })()}</p>
      <div class="rv-rules">${R.rules.map(r => `<div class="rv ${r.mine ? (r.right ? 'right' : 'wrong') : 'none'}"><span class="hk">${{ gap: '빈틈', cairn: '돌탑', surge: '증원', dog: '개' }[r.kind]}</span><p class="serif truth">${esc(r.truth)}</p><p class="mine">${r.mine ? `내 가설: ${esc(r.mine)} — <b>${r.right ? '맞았다' : r.half ? (r.blankF ? '초소는 맞았다(조건은 비워 둠)' : '초소는 맞았다(조건은 틀림)') : '틀렸다'}</b>` : '가설을 세우지 않았다'}</p></div>`).join('')}</div>
      ${R.leaks.length ? `<h3 class="serif">새어 나간 날짜</h3><ul class="plain">${R.leaks.map(l => `<li>${esc(l.text)}</li>`).join('')}</ul>` : ''}
      <h3 class="serif">사람들</h3>
      <div class="rv-people">${R.people.map(p => `<div class="rvp ${p.informant ? 'inf' : ''}"><img src="${img(PEOPLE[p.id].art)}" alt="" width="64" height="64"><div><b class="serif">${p.name}${p.informant ? ' — 밀고자였다' : ''}</b>
        <p>${p.id === 'chief' ? '반장은 밀고하지 않았다. ' + esc(p.key || '') : p.informant ? esc(p.key) : p.key ? '의심은 풀렸다: ' + esc(p.key) : '밀고자가 아니었다.'}</p>${p.plight ? `<p class="plight serif">${esc(p.plight)}</p>` : ''}
        <p class="mine">내 표시: ${{ trust: '믿음', doubt: '의심', unknown: '모름' }[p.mark]}${p.right === true ? ' — 맞았다' : p.right === false ? ' — 틀렸다' : ''} · 만남 ${p.met}${p.told ? ' · 우리 사정을 알았다' : ''}</p></div></div>`).join('')}</div>
      ${R.wrongRecs.length || R.falseRumors.length ? `<h3 class="serif">틀린 기록·헛소문</h3><ul class="plain">${R.wrongRecs.map(w => `<li>관찰 #${w.id}(${w.by})의 ${w.post} 기록은 틀렸다.</li>`).join('')}${R.falseRumors.map(f => `<li>헛소문: ${esc(f.text)}${f.from ? ' — 밀고자가 퍼뜨렸다' : ''}</li>`).join('')}</ul>` : ''}
      <div class="foot"><button class="btn" data-act="afterreveal">${run.end?.kind === 'after' ? '건너편에서' : run.end ? '여정 돌아보기' : alive(run).every(m => m.loc === 'far') ? '이달 보고 — 그리고 건너편에서' : '물안의 달로 돌아간다'}</button></div>
    </div>
  </section>`;
}

// ---------------- 돌아보기 ----------------
function reviewScreen() {
  const run = G.run;
  finalizeCallbacks(run);
  const avoided = journeyAvoided(run).map(x => x.text);
  const end = run.end?.kind;
  const arrived = run.members.filter(m => m.status === 'ok' && m.loc === 'far');
  const behind = run.members.filter(m => (m.status === 'ok' && m.loc !== 'far') || m.status === 'stayed');
  const lost = run.members.filter(m => m.status === 'lost');
  const cbs = cbList(run);
  const mem = loadMemory().filter(e => e.seed !== run.seed);
  const missed = journeyMissed(run).map(x => x.text);
  const cross = run.crossings.find(c => c.crossed.length) || run.crossings[0];
  return `<section class="screen review scroll">
    <div class="art dim" style="background-image:url(${img(end === 'arrived' ? endArt(run, arrived) : 'memorial')})"></div><div class="grain"></div>
    <div class="wrap">
      <h2 class="serif">${run.group}의 여정</h2>
      <p class="lead serif">${endLine(run)}</p>
      <div class="fates">${arrived.map(m => fate(m, '건넜다')).join('')}${behind.map(m => fate(m, m.status === 'stayed' ? '남았다' : '건너지 못하고 남았다')).join('')}${lost.map(m => fate(m, `돌아오지 않았다 — ${m.lostWhy || ''}`)).join('')}</div>
      ${run.flags.stayed ? `<div class="losses stayed"><p class="serif">${MONTHS[Math.min(run.flags.stayed.turn, LAST_TURN)].num}월, ${esc(J(run.flags.stayed.name, '는', '은'))} ${esc(run.flags.stayed.where)}에 남았다. "꼭 데리러 와라." — 그 약속은 아직 지키지 못했다.</p></div>` : ''}
      ${(run.losses || []).length ? `<div class="losses">${[...run.losses.map((l, k) => ({ turn: l.turn, o: 0, k, h: `<p class="serif">${MONTHS[Math.min(l.turn, LAST_TURN)].num}월, ${esc(l.names.join(', '))}${J(l.names[l.names.length - 1], '는', '은').slice(-1)} 돌아오지 않았다. ${esc(l.where)}.</p>` })), ...(run.griefChoices || []).map((g, k) => ({ turn: g.turn, o: 1, k, h: `<p class="serif">${MONTHS[Math.min(g.turn, LAST_TURN)].num}월, ${esc(g.text.replace(/\.$/, ''))}.</p>` }))].sort((a, b) => a.turn - b.turn || a.o - b.o || a.k - b.k).map(x => x.h).join('')}${run.afterGrief && !(run.griefChoices || []).some(g => g.far) ? `<p class="serif">건너편에서: ${esc(run.afterGrief.text)}</p>` : ''}<p class="fine">그 뒤의 일은 이 게임에서 그리지 않는다.${run.members.some(m => m.status === 'lost' && ageOf(m) < 18 && !/버스/.test(m.lostWhy || '')) ? ' 어린 사람은 풀려나기도 했다 — 그 소식이 닿았는지도 이 게임은 그리지 않는다.' : ''} 남은 사람들은 그 밤을 셈하지 않고는 다음 달을 시작할 수 없었다.</p></div>` : ''}
      ${(run.crossMarks || []).length || run.flags.lightFirst ? `<div class="losses marks">${(run.crossMarks || []).map(x => `<p class="serif">${MONTHS[Math.min(x.turn, LAST_TURN)].num}월 ${x.where || '강에서'}: ${esc(x.text)}</p>`).join('')}${run.flags.lightFirst ? `<p class="serif">${MONTHS[run.flags.lightFirst.turn].num}월, ${esc(J(run.flags.lightFirst.name, '를', '을'))} 먼저 ${SNOW_GROUND(run.flags.lightFirst.turn) && run.flags.lightFirst.turn <= 4 && run.flags.lightFirst.turn >= 1 ? '얼음' : '물'} 위로 보냈다. 무사했지만, 그 뒷모습은 남았다.</p>` : ''}</div>` : ''}
      <h3 class="serif">달마다</h3>
      <div class="timeline">${run.timeline.map(tl => `<div class="tm"><b class="serif">${MONTHS[Math.min(tl.turn, LAST_TURN)].num}월</b>
        <ul>${tl.cmds.map(c => `<li><span>${c.who}</span> ${CMD_NAME[c.cmd]}</li>`).join('')}</ul>
        ${tl.events.map(e => `<p class="tev">사건 · ${e.title}: ${esc(e.choice)}</p>`).join('')}
        ${run.crossings.filter(c => c.turn === tl.turn).map(c => `<p class="tcross">건너기 → ${c.crossed.length ? c.crossed.map(id => memberById(run, id).name).join(', ') + ' 건넘' : '못 건넘'}${c.lost.length ? ` · ${c.lost.map(id => memberById(run, id).name).join(', ')} 붙잡힘` : ''}${c.ambush ? ' (경비가 기다림)' : ''}</p>`).join('')}
        ${cbs.filter(c => c.setupTurn === tl.turn || (c.payTurn === tl.turn && !c.payAfter)).map(c => `<p class="tcb ${c.payTurn === tl.turn ? 'pay' : 'set'}">${c.setupTurn === tl.turn && c.payTurn === tl.turn ? '◇→◆' : c.payTurn === tl.turn ? '◆' : '◇'} ${esc(c.name)}</p>`).join('')}
      </div>`).join('')}${(run.after?.beats || []).length ? `<div class="tm after-far"><b class="serif">건넌 뒤</b>${run.after.beats.map(b => `<p class="tev">${esc(b.title)}${b.ok === false ? ' — 잃었다' : ''}</p>`).join('')}</div>` : ''}</div>
      <h3 class="serif">돌아온 선택 <small>심은 선택 ${cbs.length} · 돌아온 것 ${cbs.filter(c => c.payText).length}</small></h3>
      <ul class="cbs">${cbs.map(c => `<li class="${c.payText ? 'paid' : ''}"><span class="cbm">${MONTHS[Math.min(c.setupTurn, LAST_TURN)].num}월</span>${esc(c.setupText)}<span class="arrow">${c.payText ? '→' : '…'}</span>${c.payText ? `<span class="cbm">${c.payAfter ? '건넌 뒤' : MONTHS[Math.min(c.payTurn, LAST_TURN)].num + '월'}</span>${esc(c.payText)}` : '<span class="muted">아직 돌아오지 않았다</span>'}</li>`).join('') || '<li class="muted">심어 둔 선택이 없다.</li>'}</ul>
      ${missed.length ? `<h3 class="serif">놓친 것</h3><ul class="plain">${missed.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      ${avoided.length ? `<h3 class="serif">피한 것</h3><ul class="plain">${avoided.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      ${journeyHiddenLeaks(run).length ? `<h3 class="serif">피하지 못한 것</h3><ul class="plain">${journeyHiddenLeaks(run).map(x => `<li>${esc(x.text)}</li>`).join('')}</ul>` : ''}
      <h3 class="serif">같은 갈림길의 다른 무리</h3><p class="muted small">지난 판들의 무리다(처음 몇 줄은 기억 벽 예시). 판마다 규칙도, 밀고자도 달랐다.</p>
      <ul class="others">${mem.slice(-6).reverse().map(e => `<li><b>${esc(e.group)}</b>${e.seed < 0 ? ' <small class="muted">(기억 벽 예시로 지어낸 무리 — 고를 수 없다)</small>' : ''} · ${esc(e.cross || '건너지 못했다')} · '믿음' 표시: ${esc(e.trusted || '없음')} · <span class="muted">${esc(e.line)}</span></li>`).join('')}
      ${mem.length ? '' : '<li class="muted">아직 기억 벽에 다른 무리가 없다.</li>'}</ul>
      <div class="foot"><button class="btn" data-act="towall">기억 벽에 남기고 다른 무리로</button></div>
    </div>
  </section>`;
}
function fate(m, w) { return `<div class="fate"><img src="${img(m.art)}" alt="" width="56" height="56"><b>${m.name}</b><span>${w}</span></div>`; }
function wallScreen() {
  const mem = loadMemory();
  return `<section class="screen wall scroll">
    <div class="art dim" style="background-image:url(${img('memorial')})"></div><div class="grain"></div>
    <div class="wrap"><h2 class="serif">기억 벽</h2><p class="lead">앞서 간 무리들이 남긴 말.</p>
      <ul class="wall-list">${mem.slice().reverse().map(e => `<li><b class="serif">${esc(e.group)}${e.seed < 0 ? ' <small>(예시)</small>' : ''}</b><span>${esc(e.line)}</span>${e.note ? `<em>“${esc(e.note.replace(/^["“]+|["”]+$/g, ''))}”</em>` : ''}</li>`).join('')}</ul>
      <div class="foot"><button class="btn" data-act="choose">무리를 고른다</button><button class="btn quiet" data-act="title">처음으로</button></div></div>
  </section>`;
}

// 짝(업어 줄 사람·손잡을 어른)의 이동을 바꿔 함께 지운 이동이 있으면 알린다
function escortToast(run) { const n = run.flags.escortCancel; if (n && n.length) { G.toast = `${n.join(', ')}의 이동도 지웠다 — 업어 줄 사람·손잡을 어른이 같은 달에 가야 한다`; run.flags.escortCancel = null; } }
// ---------------- 그리기 ----------------
// ---------------- 건넌 뒤: 숨을 곳 → 버스 준비 → 버스 검문 ----------------
function afterScreen() {
  const run = G.run, A = run.after;
  const b = A.beats[A.beats.length - 1];
  const far = alive(run).filter(m => m.loc === 'far');
  let act = '';
  if (A.step === 'arrive') act = `<h4 class="ask serif">어디에 숨을까</h4>${hideOptions(run).map(o => `<button class="btn" data-act="afhide" data-v="${o.id}">${esc(o.label)}<small>${esc(o.sub)}</small></button>`).join('')}`;
  else if (A.step === 'trap') act = trapOptions(run).map(o => `<button class="btn" data-act="aftrap" data-v="${o.id}">${esc(o.label)}<small>${esc(o.sub)}</small></button>`).join('');
  else if (A.step === 'kid') act = `<h4 class="ask serif">버스가 아직 서 있다</h4>${kidOptions(run).map(o => `<button class="btn" data-act="afkid" data-v="${o.id}">${esc(o.label)}<small>${esc(o.sub)}</small></button>`).join('')}`;
  else if (A.step === 'grief') act = `<h4 class="ask serif">다음 준비 전에</h4>${griefOptions(run).map(o => `<button class="btn" data-act="afgrief" data-v="${o.id}">${esc(o.label)}<small>${esc(o.sub)}</small></button>`).join('')}`;
  else if (A.step === 'prep') act = prepHtml(run);
  else if (A.step === 'bus') act = `<h4 class="ask serif">${run.flags.pathFrom && !run.people[run.flags.pathFrom].informant ? (A.ticket ? '둘째 정류장에서 내려 둑길로 검문소를 돌았다. 그 너머에서 탄 다음 버스 — 그 버스에도 제복이 올라탄다. 다만 짧게 훑고 지나가는 검문이다.' : '표 없이 걸어서, 검문소는 둑길로 돌았다. 그 너머 정류장에서 버스에 올랐다 — 그 버스에도 제복이 올라탄다. 다만 짧게 훑고 지나가는 검문이다.') : '제복이 버스에 올라탄다. 손전등이 좌석을 하나씩 훑는다.'}</h4><details class="why-fold"><summary>검문 예상(가만히 앉아 있을 때): <b>${busRisk(run, A).level}</b> — 준비 표 다시 보기</summary>${busPreviewHtml(run, A)}</details>${busOptions(run).map(o => `<button class="btn" data-act="afbus" data-v="${o.id}">${esc(o.label)}<small>${esc(o.sub)} · <b>${esc(o.rel || '')}</b></small></button>`).join('')}`;
  else act = `<button class="btn" data-act="afdone">여정 돌아보기</button>`;
  const rail = ['건너편', '숨을 곳', '정류장', '버스 검문'];
  const cur = { arrive: 0, hide: 1, trap: 1, prep: 2, bus: 3, kid: 3, grief: A.step === 'prep' ? 1 : A.step === 'arrive' ? 0 : 3 }[b.id] ?? 0;
  return `<section class="screen cross after ${b.ok === false ? 'caught' : ''}">
    <div class="art beat" style="background-image:url(${img(b.art)})"></div><div class="grain"></div>
    <div class="beats-rail">${rail.map((n, i) => `<span class="${i <= cur ? 'done' : ''} ${i === cur ? 'now' : ''}">${n}</span>`).join('')}</div>
    <div class="beat-card">
      <h3 class="serif">${b.title}</h3>
      ${b.text.map(s => `<p class="serif">${esc(s)}</p>`).join('')}
      ${basisHtml(b.basis)}
      <p class="party">${far.map(m => `<img src="${img(m.art)}" alt="${m.name}" title="${m.name}" width="32" height="32">`).join('')}<span>${far.map(m => m.name).join(', ')} · 돈 ${run.money}</span></p>
      <div class="beat-actions">${act}</div>
    </div>
  </section>`;
}


// ---------- 버스 준비: 무엇이 무엇을 막는지 보이게 ----------
const COVER = { ok: '✓', part: '△', bad: '✗' };
const COVER_W = { ok: '막음', part: '반쯤', bad: '드러남' };
function busPreviewHtml(run, prep, choice = null) {
  const R = busRisk(run, prep, choice);
  return `<div class="riskbox bus-risk lv-${lvCls(R.level)}"><h4>검문 예상 위험: <b>${R.level}</b> <small>${choice ? '' : '(가만히 앉아 있을 때)'}</small></h4>
    <table class="cover"><thead><tr><th></th><th>표·신분</th><th>옷</th><th>말투</th><th>예상</th></tr></thead><tbody>${R.people.map(x => `<tr><td>${esc(x.m.name)}</td>${['papers', 'look', 'speech'].map(k => `<td class="cv cv-${x.cover[k]}" title="${COVER_W[x.cover[k]]}">${COVER[x.cover[k]]} <small>${COVER_W[x.cover[k]]}${x.cover[k] !== 'ok' && x.why?.[k] ? ` — ${esc(x.why[k])}` : ''}</small></td>`).join('')}<td><em class="lv lv-${lvCls(x.level)}">${x.level}</em></td></tr>`).join('')}</tbody></table>
    ${(() => { const li = f => `<li class="${f.dir > 0 ? 'up' : f.dir < 0 ? 'down' : ''}">${f.dir ? (f.dir > 0 ? '▲ ' : '▼ ') : '· '}${esc(f.t)}${f.dir ? ` <small>(위험을 ${f.size} ${f.dir > 0 ? '키움' : '줄임'})</small>` : ''}</li>`; const top = R.factors.filter(f => f.dir > 0).slice(0, 2).concat(R.factors.filter(f => f.dir < 0).slice(0, 1)); return `<ul class="top3">${top.map(li).join('')}</ul><details class="why-fold" ${WIDE() ? 'open' : ''}><summary>근거 전부 (${R.factors.length}줄)</summary><ul>${R.factors.map(li).join('')}</ul></details>`; })()}
    <p class="fine">검문은 표·신분, 옷, 말투를 본다. ✓ 막음 · △ 반쯤 · ✗ 드러남. 전체 예상은 '누구 하나라도 내려질' 가능성이다 — 사람마다 낮아도 여럿이면 쌓인다.</p></div>`;
}
function prepHtml(run) {
  const P = prepState(run);
  const d = G.prep || (G.prep = { wear: [], practice: false, seat: false, pass: false, bribe: false, work: false, mend: false });
  const c = prepCostOf(run, d);
  const prev = { ticket: c.ticket, pass: c.pass, wear: [...P.giftWear, ...c.wear], bribe: c.bribe, practice: d.practice, seat: d.seat && !!P.seatPair, work: d.work && P.earn > 0, mend: d.mend && !!P.tailor };
  const tg = (k, on, label, sub, blocks, dis = false) => `<button class="sg tgl ${on ? 'on' : ''}" data-act="aftg" data-v="${k}" ${dis ? 'disabled' : ''} aria-pressed="${on}"><b><i class="box">${on ? '✓' : ''}</i>${esc(label)}</b><span>${esc(sub)}</span><em class="blocks">막는 것: ${esc(blocks)}</em></button>`;
  const adults = P.people.filter(m => ageOf(m) > 10);
  return `<h4 class="ask serif">버스를 준비한다 — 가진 돈 ${run.money}${prev.work ? ` (+일당 ${P.earn})` : ''} · 남는 돈 ${c.left}</h4>
    <div class="prep-grid">
      <div class="sg tgl fixed ${c.ticket ? 'on' : 'short'}"><b><i class="box">${c.ticket ? '✓' : ''}</i>버스표 ${P.ticket}장${P.n > P.ticket ? ' · 아이는 무릎에' : ''}</b><span>${c.ticket ? '11살 이상 한 사람에 1장 · 10살 이하는 무릎에' : `돈이 모자란다(표 ${P.ticket}장에 돈 ${run.money}${prev.work ? `+일당 ${P.earn}` : ''}) — 걸어서 다음 정류장까지${!prev.work && P.earn ? (run.money + P.earn >= P.ticket ? ' · 하루 일하면 살 수 있다' : ` · 하루 일해도(+${P.earn}) ${P.ticket - run.money - P.earn}장이 모자란다 — 일당은 검문 때 쥐여 줄 지폐로 쓸 수 있다`) : ''}`}</span><em class="blocks">막는 것: 표 검사</em></div>
      ${P.earn ? tg('work', d.work, `하루 일하고 간다 (+${P.earn}장)`, `${P.workers.map(m => m.name).join(', ')} 기력 −1 · 마을 사람들이 얼굴을 본다(위험 약간 ▲)`, '표·옷 살 돈') : ''}
      ${P.passHave ? `<div class="sg tgl on fixed"><b><i class="box">✓</i>정 반장의 통행증</b><span>고향에서 받아 둔 통행증</span><em class="blocks">막는 것: 표·신분 검사</em></div>` : P.passBuy ? tg('pass', d.pass, `도시 통행증 사본 (${P.passBuy}장)`, '한 사장 쪽지 집주인이 판다', '표·신분 검사') : ''}
      ${P.tailor ? tg('mend', d.mend, '가진 옷을 이쪽 식으로 고쳐 입는다', `${P.tailor.name}(손재주 ${P.tailor.stats.hand}) 기력 −1 · 공짜`, '옷(반쯤)') : ''}
      ${tg('practice', d.practice, '밤새 이쪽 말투를 연습한다', `"네", "친척 집에 가요"만 · ${P.people.some(m => ageOf(m) <= 10) ? '무릎에 앉는 아이 말고 모두' : '모두'} 기력 −1${run.after.busTip ? ' · 대신 첫차를 놓친다(한낮 버스 — 검문이 길다)' : ''}`, '말투(반쯤)')}
      ${P.seatPair ? tg('seat', d.seat, `${J(P.seatPair.shaky.name, '를', '을')} ${P.seatPair.calm.name} 옆에 앉힌다`, `침착 ${P.seatPair.calm.stats.calm}인 ${J(P.seatPair.calm.name, '가', '이')} 대신 대답한다 · 공짜`, `${P.seatPair.shaky.name}의 말투`) : ''}
      ${tg('bribe', d.bribe, '검문 때 쥐여 줄 지폐 2장', d.bribe && !c.bribe ? `돈이 모자라 빠진다 — 표·통행증·옷을 먼저 산다(남는 돈 ${c.left})` : '버스에서 "지폐를 끼워 내민다"를 고를 수 있다', '표·옷(검문 때)')}
    </div>
    <p class="wear-row"><b>현지 옷 (한 벌 1장)</b> ${adults.map(m => P.giftWear.includes(m.id) ? `<span class="chip on">${esc(m.name)} — 순덕 아주머니 옷</span>` : `<button class="chip tg ${d.wear.includes(m.id) ? 'on' : ''}" data-act="afwear" data-v="${m.id}" aria-pressed="${d.wear.includes(m.id)}">${d.wear.includes(m.id) ? '✓ ' : ''}${esc(m.name)} · 침착 ${m.stats.calm}${d.wear.includes(m.id) && !c.wear.includes(m.id) ? ' — 돈이 모자라 빠진다' : ''}</button>`).join('')} <small class="muted">막는 것: 그 사람의 옷</small></p>
    ${busPreviewHtml(run, prev)}
    <button class="btn primary" data-act="afprep">정류장으로 간다</button>`;
}

// 성능 측정(?perf=1): 렌더마다 로직·DOM 시간과 50ms 넘는 긴 태스크를 window.__perf · __longtasks에 남긴다
const PERF = /[?&]perf=1/.test(location.search);
if (PERF && 'PerformanceObserver' in window) { window.__longtasks = []; try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__longtasks.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); } catch (e) { /* 지원 안 함 */ } }
// 다음에 뜰 사건 그림을 미리 받아 디코딩해 둔다(사건 창이 뜰 때 멈춤 방지)
const preloaded = new Set();
function preloadNext() {
  const run = G.run; if (!run) return;
  const ids = [run.pendingEvent, ...(run.eventQueue || [])].filter(Boolean);
  for (const id of ids) { const ev = EVENTS[id]; if (!ev) continue; let a = null; try { a = evArt(ev, run); } catch (e) { a = null; } if (!a || preloaded.has(a)) continue; preloaded.add(a); const im = new Image(); im.decoding = 'async'; im.src = img(a); if (im.decode) im.decode().catch(() => {}); }
}
function render() {
  const s = G.screen;
  autoSave();
  document.body.dataset.screen = s;
  // 화면이 바뀌면 남아 있던 스크롤을 지운다(겹친 .grain이 #app을 1.5배로 늘려 건너기 연출이 위로 밀리고 아래 40%가 비던 원인)
  if (G.lastScreen !== s) { app.scrollTop = 0; document.scrollingElement && (document.scrollingElement.scrollTop = 0); G.lastScreen = s; }
  // 모바일: 알림 토스트를 띄우지 않고 상단 고정 바 안의 한 줄로(카드를 가리던 문제 — 4라운드째)
  if (G.toast && !WIDE()) { G.notice = G.toast; G.toast = null; }
  const t0 = performance.now();
  const html = (s === 'title' ? titleScreen() : s === 'choose' ? chooseScreen() : s === 'main' ? mainScreen() : s === 'cross' ? crossScreen() : s === 'after' ? afterScreen() : s === 'reveal' ? revealScreen() : s === 'partial' ? partialScreen() : s === 'review' ? reviewScreen() : s === 'wall' ? wallScreen() : '');
  const t1 = performance.now();
  // 그림은 비동기로 디코딩(메인 스레드를 막지 않게) — 같은 그림은 브라우저 캐시에서 다시 쓴다
  app.innerHTML = html.replace(/<img (?![^>]*decoding=)/g, '<img decoding="async" ');
  preloadNext();
  if (PERF) { const t2 = performance.now(); (window.__perf = window.__perf || []).push({ screen: s, modal: G.modal || '', logic: Math.round(t1 - t0), dom: Math.round(t2 - t1) }); }
  if (G.toast) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = G.toast; app.appendChild(t); G.toast = null; setTimeout(() => t.classList.add('out'), 2600); }
}

// ---------------- 입력 ----------------
app.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled || el.tagName === 'SELECT' || el.tagName === 'OPTION') return;
  initAudio();
  const act = el.dataset.act;
  const run = G.run;
  if (!act) return;
  sfx.ui();
  switch (act) {
    case 'choose': go(() => { G.screen = 'choose'; }, 'title'); break;
    case 'resume': { const r = loadSave(); if (!r) { clearSave(); render(); break; } go(() => { G.run = r.run; G.screen = 'main'; G.modal = r.modal; G.over = null; G.page = 0; G.eventResult = null; G.lastEvent = null; G.preFlow = false; G.cs = null; G.prep = null; G.planDraft = null; G.toast = `${month(G.run).num}월 — 이어서 한다`; }, 'map'); break; }
    case 'title': go(() => { G.screen = 'title'; }, 'title'); break;
    case 'wall': go(() => { G.screen = 'wall'; }, 'wall'); break;
    case 'preset': G.presetSel = +el.dataset.i; render(); break;
    case 'start': go(() => { G.prep = null; G.planDraft = null; G.run = newRun(PRESETS[G.presetSel].id, seedFromUrl(), { recent: loadRecent() }); saveRecent(G.run); G.screen = 'main'; G.modal = null; G.toast = `${month(G.run).num}월. ${G.run.group} — 구성원을 눌러 명령을 내린다.`; }, 'map'); break;
    case 'member': if (G.modal === 'report' || G.modal === 'deadlast' || G.preFlow || G.run.endedTurn === G.run.turn) break; G.sel = el.dataset.id; G.step = null; G.modal = 'cmd'; render(); break;
    case 'close': if (G.over) { G.over = null; render(); break; } if (G.modal === 'report' || G.modal === 'deadlast') break; G.modal = null; G.step = null; render(); break;
    case 'pickcmd': {
      const v = el.dataset.v;
      if (v === 'observe') { G.step = 'night'; render(); break; }
      if (v === 'contact') { G.step = 'person'; render(); break; }
      if (v === 'prepare') { G.step = 'item'; render(); break; }
      setCommand(run, G.sel, v); G.modal = null; escortToast(run); render(); break;
    }
    case 'pickarg': {
      let v = el.dataset.v; const m = memberById(run, G.sel);
      if (G.step === 'decoyday') { G.decoyPick = +v; v = `${G.decoyFor.pid}|${G.decoyFor.opt}`; G.step = 'person'; }
      else if (G.step === 'person') G.decoyPick = null;
      if (G.step === 'night') { if (v !== 'auto' && postsVisible(m) < 3) { G.obsNight = +v; G.step = 'obsposts'; render(); break; } setCommand(run, m.id, 'observe', v === 'auto' ? null : +v); }
      else if (G.step === 'obsposts') setCommand(run, m.id, 'observe', v === 'auto' ? G.obsNight : { night: G.obsNight, posts: v.split(',').map(Number) });
      else if (G.step === 'person') {
        const [pid, opt] = v.split('|');
        // 거짓 날짜: 초소를 고른 뒤 다음 달 날짜 칸에서 날을 고른다(그믐 자동 지정 대신)
        if (/^decoy\d/.test(opt || '') && G.decoyPick == null && run.nights[run.turn + 1]) { G.decoyFor = { pid, opt }; G.step = 'decoyday'; render(); break; }
        const optArg = o => ({ req: o === 'req', decoy: /^decoy/.test(o || ''), dpost: /^decoy\d/.test(o || '') ? +o.slice(5) : null, dday: /^decoy/.test(o || '') ? G.decoyPick : null, path: o === 'path', patrol: o === 'patrol' });
        // 말주변 4 이상: 무엇을 고르든(부탁·순찰 시간·숨은 길·거짓 날짜 포함) 한 사람을 더 만날지 묻는다
        if (talkative(m)) { G.contactFirst = pid; G.contactOpt = opt || null; G.step = 'person2'; render(); break; }
        setCommand(run, m.id, 'contact', { pid, ...optArg(opt) });
      } else if (G.step === 'person2') {
        const o = G.contactOpt; const optArg = { req: o === 'req', decoy: /^decoy/.test(o || ''), dpost: /^decoy\d/.test(o || '') ? +o.slice(5) : null, dday: /^decoy/.test(o || '') ? G.decoyPick : null, path: o === 'path', patrol: o === 'patrol' };
        setCommand(run, m.id, 'contact', { pid: G.contactFirst, pid2: v.startsWith('two:') ? v.slice(4) : null, ...optArg });
      }
      else if (G.step === 'item') setCommand(run, m.id, 'prepare', v);
      G.modal = null; G.step = null; sfx.paper(); render(); break;
    }
    case 'notebook': G.over = 'notebook'; sfx.paper(); render(); break;
    case 'mute': setMuted(!isMuted()); document.getElementById('mute').classList.toggle('off', isMuted()); render(); break;
    case 'tab': G.tab = el.dataset.v; render(); break;
    case 'mark': run.people[el.dataset.pid].mark = el.dataset.v; render(); break;
    case 'pin': { const h = run.hyp[el.dataset.k]; const id = +el.dataset.id; h.pins = h.pins.includes(id) ? h.pins.filter(x => x !== id) : [...h.pins, id]; render(); break; }
    case 'plan': {
      const riverMs = at(run, 'river').filter(m => (run.monthStart?.hp?.[m.id] ?? m.hp) > 0);
      // 계획 창을 닫았다 열어도 이달 고르던 것은 남는다
      G.planDraft = run.plan ? { ...run.plan, who: [...run.plan.who] } : (G.planDraft && G.planDraft.turn === run.turn ? { ...G.planDraft, who: G.planDraft.who.filter(id => riverMs.some(m => m.id === id)) } : { night: null, post: null, method: 'walk', who: riverMs.map(m => m.id).filter(id => !(id === 'ms' && run.flags.gcFirst === 'split' && riverMs.some(x => x.id === 'gc'))), turn: run.turn });
      G.modal = 'plan'; render(); break;
    }
    case 'pm': G.planDraft.method = el.dataset.v; render(); break;
    case 'pn': G.planDraft.night = +el.dataset.v; render(); break;
    case 'ppt': G.planDraft.patrolFrom = el.dataset.v; render(); break;
    case 'pp': G.planDraft.post = +el.dataset.v; render(); break;
    case 'pw': { const d = G.planDraft; const id = el.dataset.v; d.who = d.who.includes(id) ? d.who.filter(x => x !== id) : [...d.who, id]; render(); break; }
    case 'planok': {
      const d = G.planDraft;
      if (d.method === 'broker') { d.night = d.night ?? 0; d.post = d.post ?? 0; }
      for (const m of alive(run)) if (m.cmd === 'cross') setCommand(run, m.id, null);
      run.plan = { ...d };
      for (const id of d.who) setCommand(run, id, 'cross');
      run.plan = { ...d };
      G.modal = null; sfx.paper(); render(); break;
    }
    case 'plancancel': for (const m of alive(run)) if (m.cmd === 'cross') setCommand(run, m.id, null); run.plan = null; G.modal = null; render(); break;
    case 'endturn': endTurn(); break;
    case 'deadok': if (G.modal !== 'deadlast') break; G.modal = null; for (const m of alive(run)) if (m.loc !== 'far') setCommand(run, m.id, 'rest'); endTurn(); break;
    case 'rpnext': {
      if (run.pendingEvent) { G.page = 1; G.eventResult = null; sfx.paper(); render(); }
      else finishMonth();
      break;
    }
    case 'evch': { G.lastEvent = run.pendingEvent; try { G.lastChoice = EVENTS[run.pendingEvent].choices(run)[+el.dataset.i]?.label || null; } catch { G.lastChoice = null; } const before = run.cur.lines.length; applyEventChoice(run, +el.dataset.i); G.eventResult = run.cur.lines.slice(before); sfx.paper(); render(); break; }
    case 'rpdone': if (run.pendingEvent) { G.eventResult = null; G.lastEvent = null; sfx.paper(); render(); } else if (G.preFlow) { G.preFlow = false; G.modal = null; G.eventResult = null; G.lastEvent = null; endTurnCore(); } else finishMonth(); break;
    case 'lodge': setLodging(run, el.dataset.v); G.toast = `숙소: ${LODGING[el.dataset.v].name} — 이달 말부터`; render(); break;
    case 'hyptab': G.over = 'notebook'; G.tab = 'hyp'; render(); break;
    case 'afgrief': if (!run.after?.grief) break; chooseGrief(run, el.dataset.v); sfx.paper(); go(() => {}, null); break;
    case 'csnext': { if (!G.cs) break; const n0 = G.cs.beats.length; if ((G.csShown || n0) < n0) { G.csShown = (G.csShown || n0) + 1; crossSound(G.csShown); render(); break; } if (G.cs.done) break; stepCrossing(run, G.cs); G.csShown = n0 + 1; crossSound(G.csShown); render(); break; }
    case 'cschoice': { if (!G.cs || !G.cs.pending) break; const n0 = G.cs.beats.length; stepCrossing(run, G.cs, el.dataset.v); G.csShown = n0 + 1; crossSound(G.csShown); render(); break; }
    case 'csdone': {
      const cs = G.cs;
      if (!cs) break;
      G.csShown = null;
      G.cs = null;
      closeMonth(run);
      rollEvent(run);
      // 일부만 건넜으면 건넌 사람이 본 것만(부분 공개). 규칙·밀고자 전체 공개는 마지막 사람까지 결말이 난 뒤.
      const rec = run.crossings[run.crossings.length - 1];
      const remain = alive(run).some(m => m.loc !== 'far');
      if (cs.crossed.length && !remain && !run.revealed) { run.revealed = true; go(() => { G.screen = 'reveal'; }, 'final'); }
      else if (cs.crossed.length && remain) { G.partial = partialReveal(run, rec); go(() => { G.screen = G.partial ? 'partial' : 'main'; if (!G.partial) { G.modal = 'report'; G.page = 0; } }, 'final'); }
      else go(() => { G.screen = 'main'; G.modal = 'report'; G.page = 0; }, 'map');
      break;
    }
    case 'afterpartial': go(() => { G.partial = null; G.screen = 'main'; G.modal = 'report'; G.page = 0; }, 'map'); break;
    case 'afkid': if (run.after?.step !== 'kid') break; chooseKid(run, el.dataset.v); sfx.paper(); go(() => {}, null); break;
    case 'afterreveal': go(() => { if (run.end) toEnd(); else { G.screen = 'main'; G.modal = 'report'; G.page = 0; } }, run.end ? 'final' : 'map'); break;
    case 'towall': saveRun(); go(() => { G.screen = 'wall'; }, 'wall'); break;
    case 'afhide': if (run.after?.step !== 'arrive') break; chooseHide(run, el.dataset.v); sfx.paper(); go(() => {}, null); break;
    case 'aftrap': if (run.after?.step !== 'trap') break; chooseTrap(run, el.dataset.v); sfx.footsteps(3, 0.5); go(() => {}, null); break;
    case 'aftg': { const k = el.dataset.v; G.prep[k] = !G.prep[k]; render(); break; }
    case 'afwear': { const id = el.dataset.v; const w = G.prep.wear; G.prep.wear = w.includes(id) ? w.filter(x => x !== id) : [...w, id]; render(); break; }
    case 'afprep': if (run.after?.step !== 'prep') break; choosePrep(run, G.prep || {}); G.prep = null; sfx.paper(); go(() => {}, null); break;
    case 'afbus': { if (run.after?.step !== 'bus') break; const bb = chooseBus(run, el.dataset.v); bb.ok ? sfx.win() : sfx.caught(); go(() => {}, null); break; }
    case 'afdone': go(() => { G.screen = 'review'; }, 'wall'); break;
  }
});
app.addEventListener('change', e => {
  const el = e.target.closest('[data-act="hyp"]');
  if (!el) return;
  // 이 칸만 바꾼다(다른 칸은 상태에서 그대로 다시 그린다). 다시 그린 뒤 같은 칸에 초점을 돌려준다.
  const k = el.dataset.k, f = el.dataset.f;
  const h = G.run.hyp[k];
  const v = el.value;
  h[f] = v === '' ? null : f === 'p' ? +v : v;
  const scroll = document.querySelector('.modal')?.scrollTop || 0;
  render();
  const m = document.querySelector('.modal'); if (m) m.scrollTop = scroll;
  document.querySelector(`select[data-k="${k}"][data-f="${f}"]`)?.focus();
});

function endTurn() {
  const run = G.run;
  // 두 번 누름 방지: 한 달은 한 번만 넘긴다(페이드 중 다시 눌러 달을 건너뛰던 문제)
  if (run.endedTurn === run.turn || G.modal === 'report' || G.modal === 'deadlast' || G.preFlow) return;
  // 이달 초 사건(떠나던 밤)은 보고 전에
  if (preMonthEvent(run)) { G.preFlow = true; G.modal = 'report'; G.page = 1; G.eventResult = null; sfx.paper(); render(); return; }
  endTurnCore();
}
function endTurnCore() {
  const run = G.run;
  if (run.endedTurn === run.turn) return;
  run.endedTurn = run.turn;
  sfx.paper();
  const plan = run.plan;
  endMonth(run);
  if (plan && plan.who.length) {
    G.cs = startCrossing(run, plan);
    stepCrossing(run, G.cs);
    G.csShown = 1;
    go(() => { G.screen = 'cross'; G.modal = null; }, 'final');
    return;
  }
  closeMonth(run);
  rollEvent(run);
  G.modal = 'report'; G.page = 0; G.eventResult = null;
  render();
}
function finishMonth() {
  const run = G.run;
  // 두 번 누름 방지: 이 달 보고를 이미 넘겼으면(페이드 중 재클릭) 아무것도 하지 않는다
  if (run.reports[run.reports.length - 1] === run.cur) return;
  run.reports.push(run.cur);
  nextMonth(run);
  G.modal = null; G.page = 0; G.eventResult = null;
  if (run.end) {
    if (!run.revealed && run.crossings.length) { run.revealed = true; go(() => { G.screen = 'reveal'; }, 'final'); }
    else go(() => toEnd(), 'final');
    return;
  }
  const m0 = month(run);
  const left = monthsLeft(run.turn);
  G.toast = `${m0.num}월 · ${m0.season} — 강: ${m0.river}${left <= 1 ? ' · 마지막 달' : ` · 남은 달 ${left}`}`;
  go(() => {}, 'map');
}
// 여정 끝으로: 건넌 사람이 있으면 먼저 버스 검문 장면
function toEnd() {
  const run = G.run;
  if (run.end?.kind === 'after' && !run.after) { afterStart(run); G.screen = 'after'; }
  else if (run.end?.kind === 'after' && run.after && !run.after.done) G.screen = 'after';
  else G.screen = 'review';
}
function crossSound(i) {
  const cs = G.cs; const b = cs.beats[(i || cs.beats.length) - 1];
  if (!b) return;
  if (b.id === 'ice') { b.ok ? sfx.creak() : sfx.crack(); }
  else if (b.id === 'bank' && !b.ok) sfx.caught();
  else if (b.id === 'far' && b.ok) sfx.win();
  else sfx.footsteps(3, 0.5);
}
function saveRun() {
  const run = G.run;
  const mem = loadMemory();
  const c = run.crossings.find(x => x.crossed.length);
  const trusted = Object.values(run.people).filter(p => p.mark === 'trust').map(p => PEOPLE[p.id].name).join(', '); // 실제로 '믿음' 표시한 사람만
  const R = reveal(run);
  const learned = R.rules.find(r => r.right) || R.rules[1];
  mem.push({ seed: run.seed, group: run.group, line: endLine(run), cross: c ? `${MONTHS[c.turn].num}월 ${c.night.day}일 · ${c.plan.method === 'broker' ? '브로커 길' : POSTS[c.plan.post].place}` : null, trusted, note: wallLesson(run) });
  saveMemory(mem);
}
// 기억 벽에 남기는 말: 이번 판의 정답이 아니라 다음 판에도 통하는 일반 교훈(규칙·밀고자는 판마다 다르다)
// 이 판에 실제로 일어난 일(로그)에서 가장 앞선 교훈 하나 — 그 판과 상관없는 말을 남기지 않는다
function wallLesson(run) {
  const c = run.crossings;
  const R = reveal(run);
  const bankLost = c.find(x => x.lost.length);
  const wrongUsed = R.wrongRecs.length && R.rules.some(r => r.mine && !r.right);
  const starved = run.members.some(m => (m.hp0max || 0) >= 2);
  const busLost = run.members.some(m => /버스/.test(m.lostWhy || ''));
  const leaked = (run.leakLog || []).some(x => x.leak);
  const cands = [
    c.some(x => x.ambush) ? '건너는 달엔 믿지 못할 집주인 집에서 나와라. 집주인은 우리 준비를 본다.' : null,
    run.flags.stayed ? '두고 온 사람의 몫은 끝까지 셈한다. "꼭 데리러 오겠다"는 말은 가볍지 않다.' : null,
    bankLost && ['위험', '매우 위험', '절망적'].includes(bankLost.pred?.level) ? `'${bankLost.pred.level}'이라던 밤에 사람을 잃었다. 그런 밤엔 한 달 더 기다리는 게 나을 때가 있다.` : null,
    bankLost ? '낮은 위험이어도 사람을 잃을 수 있다. 한 번 들킨 강가는 한동안 경계가 세다.' : null,
    wrongUsed ? '누가 본 기록인지 적어 둬라. 눈이 나쁜 사람의 기록은 자주 틀린다.' : null,
    starved ? '겨울엔 강보다 추위와 배고픔이 먼저 사람을 꺾는다. 따뜻한 잠자리와 식량부터.' : null,
    busLost ? '강을 건넌 뒤가 끝이 아니다. 버스표·옷·말투는 강가에서부터 준비해라.' : null,
    leaked ? '흘린 달마다 그 달 우리 거처를 누가 알았는지 적어라. 겹치는 이름이 있다.' : null,
    run.end?.kind === 'arrived' ? '규칙은 강마다 다르다. 남의 말보다 내 기록을 믿어라.' : '관찰 한두 번으로 규칙을 믿지 마라. 강마다, 해마다 규칙이 다르다.',
  ].filter(Boolean);
  return cands[0];
}
// 직전 판의 밀고자·규칙 배치(다음 판 가중치를 낮춘다 — 같은 사람이 연달아 밀고자로 나오는 일이 드물게)
const RECENT_KEY = 'gyeonggye.recent.v1';
function loadRecent() { if (/[?&]seed=/.test(location.search)) return null; try { return JSON.parse(localStorage.getItem(RECENT_KEY) || 'null'); } catch { return null; } }
function saveRecent(run) { try { const R = run.rules; localStorage.setItem(RECENT_KEY, JSON.stringify({ informants: run.informants, kinds: R.kinds, posts: Object.fromEntries(R.kinds.map(k => [k, R[k].p])) })); } catch { /* 저장 불가 */ } }
function seedFromUrl() { const m = /[?&]seed=(\d+)/.exec(location.search); return m ? +m[1] : (Math.random() * 1e9) | 0; }

// ---------- 이어하기(자동 저장): 달 시작(본 화면)과 월말 보고·사건 전에 저장한다 ----------
const SAVE_KEY = 'gyeonggye.save.v1';
function autoSave() {
  const run = G.run;
  try {
    if (!run) return;
    if (run.end || G.screen === 'review' || G.screen === 'wall') { if (G.screen === 'review' || G.screen === 'wall' || run.end?.kind === 'lost') clearSave(); return; }
    if (G.screen !== 'main' || G.preFlow) return;
    // 보고 창(사건 전·사건 사이)이거나 모달 없는 본 화면일 때만(건너기·명령 고르는 중간은 저장하지 않는다)
    const atReport = G.modal === 'report' && run.endedTurn === run.turn;
    const atStart = !G.modal && run.endedTurn !== run.turn;
    if (!atReport && !atStart && !(G.modal && G.modal !== 'report' && run.endedTurn !== run.turn)) return;
    localStorage.setItem(SAVE_KEY, JSON.stringify({ at: Date.now(), modal: atReport ? 'report' : null, group: run.group, turn: run.turn, data: serializeRun(run) }));
  } catch { /* 저장 불가 */ }
}
function loadSave() { try { const o = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (!o) return null; const run = deserializeRun(o.data); return run ? { run, modal: o.modal } : null; } catch { return null; } }
function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; } }
function saveLabel() { try { const o = JSON.parse(localStorage.getItem(SAVE_KEY)); return `${o.group} · ${MONTHS[Math.min(o.turn, LAST_TURN)].num}월${o.modal === 'report' ? ' 말' : ''}`; } catch { return ''; } }
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch { /* */ } }
window.__g.save = { load: loadSave, has: hasSave, clear: clearSave };

// 처음 기억 벽이 비지 않게 앞서 간 무리 셋
(function seedWall() {
  if (loadMemory().length) return;
  saveMemory([
    { seed: -1, group: '순옥네', line: '강은 생각보다 짧았다.', cross: '1월 9일 · 넓은 강폭', trusted: '늙은 어부', note: '경비 규칙은 강마다, 해마다 다르다. 남의 말보다 내 기록을 믿어라.' },
    { seed: -2, group: '광철 부자', line: '그들의 이야기는 여기서 끊긴다.', cross: null, trusted: '한 사장', note: '값이 너무 싼 길은 의심해라.' },
    { seed: -3, group: '복순과 아이들', line: '강은 생각보다 짧았다. 다음 고비는 버스 검문이다.', cross: '12월 21일 · 버드나무 여울', trusted: '옥이', note: '누가 본 기록인지 적어 둬라. 눈이 나쁜 사람의 기록은 자주 틀린다.' },
  ]);
})();

document.getElementById('mute').addEventListener('click', () => { initAudio(); setMuted(!isMuted()); document.getElementById('mute').classList.toggle('off', isMuted()); });
if (isMuted()) document.getElementById('mute').classList.add('off');
window.__g.render = render;
window.__g.go = (screen) => { G.screen = screen; render(); };
render();
