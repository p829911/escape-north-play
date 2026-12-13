// UI: 화면 그리기와 입력. 규칙·수치는 core/*에 있다.
import { PRESETS, REGIONS, POSTS, FEATURES, MONTHS, STATS, TRAITS, ITEMS, PEOPLE, HAZARD, ICE_WORD, LAST_TURN } from './core/data.js';
import { newRun, endMonth, closeMonth, rollEvent, applyEventChoice, nextMonth, alive, at, memberById, month, monthName, commandsFor, setCommand, serviceAvail, prepCost, hypMarks, checkEnd, J } from './core/game.js';
import { nightLabel, STATE_WORD, recordFits } from './core/rules.js';
import { EVENTS } from './core/events.js';
import { startCrossing, stepCrossing, methodAvail, canCross, reveal, METHODS } from './core/crossing.js';
import { cbList } from './core/callbacks.js';
import { loadMemory, saveMemory } from './core/memory.js';
import { initAudio, setMuted, isMuted, setScene, setRain, sfx } from './ui/audio.js';

const app = document.getElementById('app');
const fade = document.getElementById('fade');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const img = a => `assets/${a}.jpg`;
const G = { run: null, screen: 'title', modal: null, sel: null, step: null, cs: null, page: 0, tab: 'records', planDraft: null, toast: null, presetSel: 0 };
window.__g = { G, newRun, alive, endMonth };

const CMD_NAME = { observe: '강가 관찰', rumor: '소문 듣기', work: '일', smuggle: '밀수 짐', prepare: '준비', contact: '접촉', rest: '숨기·쉬기', move: '이동', cross: '건너기' };

function go(fn, scene) {
  fade.classList.add('on');
  setTimeout(() => { fn(); render(); if (scene) setScene(scene); fade.classList.remove('on'); }, 380);
}

// ---------------- 공용 조각 ----------------
const pips = (n, max = 5, cls = '') => `<span class="pips ${cls}" aria-label="${n}/${max}">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
const watchBar = (v) => `<span class="watch ${v >= 8 ? 'hot' : v >= 5 ? 'warm' : ''}" aria-label="감시 ${v}/10">${Array.from({ length: 10 }, (_, i) => `<i class="${i < v ? 'on' : ''}"></i>`).join('')}</span>`;
const featChips = n => n.f.map(f => `<span class="chip f-${f}">${FEATURES[f].short}</span>`).join('') + (n.moon ? '<span class="chip moon">보름</span>' : '') + (!n.f.length && !n.moon ? '<span class="chip plain">평범</span>' : '');
const deltaChips = d => d.map(x => `<span class="dc ${x.amt > 0 ? 'up' : 'down'}">${esc(x.label)} ${x.amt > 0 ? '+' : '−'}${Math.abs(x.amt)}</span>`).join('');
function hazWord(h) { return h <= 0.1 ? '좋음' : h <= 0.2 ? '보통' : h <= 0.35 ? '나쁨' : '아주 나쁨'; }

// ---------------- 화면: 타이틀·무리 고르기 ----------------
function titleScreen() {
  const mem = loadMemory();
  return `<section class="screen title">
    <div class="art" style="background-image:url(${img('map_region')})"></div><div class="grain"></div>
    <div class="title-wrap">
      <h1 class="serif">경계</h1>
      <p class="lead serif">한 무리를 이끌고 강을 건넌다.<br>한 달에 한 번 명령하고, 관찰을 모아 규칙과 사람을 읽는다.</p>
      <div class="title-actions">
        <button class="btn" data-act="choose">무리를 고른다</button>
        ${mem.length ? `<button class="btn quiet" data-act="wall">기억 벽 (${mem.length})</button>` : ''}
      </div>
      <p class="fine">가상의 나라와 합성 인물. 여러 탈출 증언의 반복되는 구조만 빌렸다.</p>
    </div>
  </section>`;
}
function chooseScreen() {
  return `<section class="screen choose">
    <div class="art dim" style="background-image:url(${img('village')})"></div><div class="grain"></div>
    <header class="choose-head"><h2 class="serif">누구와 떠나는가</h2><p>무리마다 사람과 능력이 다르다. 리더는 명령만 내린다. 능력치는 1~5, 높을수록 좋다.</p>
      <dl class="stat-legend">${STATS.map(s => `<div><dt>${s.name}</dt><dd>${s.hint}</dd></div>`).join('')}</dl></header>
    <div class="presets">
      ${PRESETS.map((p, i) => `<button class="preset ${G.presetSel === i ? 'sel' : ''}" data-act="preset" data-i="${i}">
        <div class="faces">${p.members.map(m => `<img src="${img(m.art)}" alt="" width="64" height="64">`).join('')}</div>
        <h3 class="serif">${p.name}</h3><p class="pline">${p.line}</p><p class="why serif">${p.why}</p>
        <table class="mini-stats"><thead><tr><th></th>${STATS.map(s => `<th title="${s.name}: ${s.hint}">${s.name}</th>`).join('')}</tr></thead>
        <tbody>${p.members.map(m => `<tr><td>${m.name}</td>${STATS.map(s => `<td>${m.stats[s.id]}</td>`).join('')}</tr>`).join('')}</tbody></table>
        <p class="traits">${[...new Set(p.members.flatMap(m => m.traits))].map(t => `<span class="chip">${TRAITS[t].name}</span>`).join('')}</p>
        <p class="pres">돈 ${p.money} · 식량 ${p.food}</p>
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
  const unassigned = alive(run).filter(m => !m.cmd).length;
  const plan = run.plan;
  return `<section class="screen main">
    <header class="topbar">
      <div class="month"><span class="mnum serif">${m0.num}월</span><span class="season">${m0.season}</span></div>
      <div class="res">
        <span title="돈">돈 <b>${run.money}</b></span><span title="식량 — 매달 인원÷2">식량 <b>${run.food}</b></span>
        <span title="솜옷">솜옷 <b>${run.items.coat}</b></span>${run.items.cloth ? `<span>흰 천 <b>${run.items.cloth}</b></span>` : ''}${run.items.pole ? `<span>장대 <b>${run.items.pole}</b></span>` : ''}${run.items.rope ? `<span>밧줄 <b>${run.items.rope}</b></span>` : ''}
        <span title="무리의 신뢰">신뢰 ${pips(run.trust)}</span>
      </div>
      <div class="tools"><button class="tbtn" data-act="notebook">수첩 <span class="badge">${run.records.length + Object.values(run.people).reduce((s, p) => s + p.clues.length, 0)}</span></button></div>
    </header>
    <div class="body">
      <div class="mapcol">
        <div class="map" role="img" aria-label="지역 지도">
          <div class="map-img" style="background-image:url(${img('map_region')})"></div>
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
          <div class="brief-head"><b class="serif">${m0.num}월 보고</b><span>강: ${m0.river}</span><span class="note">${m0.note}</span></div>
          <div class="nights">${nights.map((n, i) => `<div class="night"><span class="day">${n.day}일</span>${featChips(n)}</div>`).join('')}</div>
          <p class="hint">${riverMs.length ? '밤 네 개 중 하나를 골라 강가에서 지켜볼 수 있다. 건너는 날도 이 중에서 고른다.' : '물안(강가 마을)에 가야 초소를 지켜볼 수 있다.'}</p>
        </div>
        ${recapHtml(run)}
      </div>
      <div class="side">
        <div class="roster">${alive(run).map(m => memberCard(m)).join('')}
          ${run.members.filter(m => m.status !== 'ok').map(m => `<div class="member gone"><img src="${img(m.art)}" alt="" width="44" height="44"><div><b>${m.name}</b><span>${esc(m.lostWhy || '')}</span></div></div>`).join('')}
          <dl class="stat-legend side-legend">${STATS.map(s => `<div><dt>${s.name}</dt><dd>${s.hint}</dd></div>`).join('')}</dl>
        </div>
        <div class="actions">
          ${plan ? `<div class="planline">건너기 계획: ${nightLabel(run.turn, nights[plan.night])} · ${plan.method === 'broker' ? '브로커가 정한 곳' : POSTS[plan.post].place} · ${METHODS[plan.method].name} · ${plan.who.map(id => memberById(run, id).name).join(', ')} <button class="link" data-act="plan">고치기</button></div>` : ''}
          ${riverMs.length ? `<button class="btn ghost" data-act="plan">${plan ? '건너기 계획 고치기' : '건너기 계획'}</button>` : ''}
          <button class="btn primary" data-act="endturn">달을 넘긴다${unassigned ? ` <small>(명령 없는 ${unassigned}명은 쉰다)</small>` : ''}</button>
        </div>
      </div>
    </div>
    ${G.modal ? modalHtml() : ''}
  </section>`;
}

function recapHtml(run) {
  const last = run.reports[run.reports.length - 1];
  if (!last) return `<div class="recap"><b class="serif">이렇게 한다</b><ol><li>오른쪽 구성원을 눌러 이번 달 명령을 하나씩 준다.</li><li>[달을 넘긴다] — 월말 보고에 무엇이 왜 바뀌었는지 적힌다.</li><li>물안에서 초소를 지켜보고, 수첩에서 규칙과 사람을 추리해, 건널 날과 곳을 정한다.</li></ol></div>`;
  const ls = last.lines.filter(l => l.d.length || l.tag);
  return `<div class="recap"><b class="serif">지난달 — ${MONTHS[Math.min(last.turn, LAST_TURN)].num}월에 바뀐 것</b><ul>${ls.slice(0, 7).map(l => `<li>${esc(l.text)} ${deltaChips(l.d)}</li>`).join('')}</ul></div>`;
}
function memberCard(m) {
  const run = G.run;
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
  if (m.cmd === 'observe') return m.arg != null ? ` · ${run.nights[run.turn][m.arg].day}일 밤` : ' · 맡긴다';
  if (m.cmd === 'contact') { const pid = m.arg?.pid; return pid ? ` · ${PEOPLE[pid].name}${m.arg.req ? ' (부탁)' : ''}` : ''; }
  if (m.cmd === 'prepare') return m.arg ? ` · ${ITEMS[m.arg].name}` : '';
  if (m.cmd === 'move') return ' · 물안';
  return '';
}

// ---------------- 모달 ----------------
function modalHtml() {
  const k = G.modal;
  const body = k === 'cmd' ? cmdModal() : k === 'notebook' ? notebookModal() : k === 'plan' ? planModal() : k === 'report' ? reportModal() : '';
  return `<div class="scrim" data-act="${k === 'report' ? '' : 'close'}"></div><div class="modal m-${k}" role="dialog" aria-modal="true">${body}</div>`;
}

function cmdModal() {
  const run = G.run;
  const m = memberById(run, G.sel);
  const cmds = commandsFor(run, m);
  if (G.step === 'night') {
    const nights = run.nights[run.turn];
    return `<header class="mh"><img src="${img(m.art)}" alt="" width="48" height="48"><div><b class="serif">${m.name} — 강가 관찰</b><span>어느 밤을 지켜볼까. 눈썰미 ${m.stats.eye}${m.traits.includes('bright') ? ' · 눈이 밝다' : ''} → 초소 ${m.stats.eye + (m.traits.includes('bright') ? 1 : 0) >= 4 ? '셋 다' : '둘'}을 본다.</span></div><button class="x" data-act="close" aria-label="닫기">×</button></header>
      <div class="opts">${nights.map((n, i) => { const seen = run.records.filter(r => r.turn === run.turn && r.nightIdx === i).length; const taken = alive(run).filter(x => x !== m && x.cmd === 'observe' && x.arg === i).length; return `<button class="opt" data-act="pickarg" data-v="${i}"><b>${n.day}일 밤</b><span class="chips">${featChips(n)}</span>${taken ? '<small>다른 사람도 이 밤을 본다</small>' : ''}</button>`; }).join('')}
      <button class="opt quiet" data-act="pickarg" data-v="auto"><b>맡긴다</b><span>${J(m.name, '가', '이')} 정보가 많은 밤을 고른다</span></button></div>`;
  }
  if (G.step === 'person') {
    const ids = REGIONS[m.loc].contacts;
    return `<header class="mh"><img src="${img(m.art)}" alt="" width="48" height="48"><div><b class="serif">${m.name} — 접촉</b><span>말주변 ${m.stats.talk}${m.traits.includes('accent') ? ' · 방언이 안 나온다' : ''} → 단서 ${m.stats.talk >= 4 || m.traits.includes('accent') ? '둘' : '하나'}. 부탁하면 상대가 우리 사정을 알게 된다.</span></div><button class="x" data-act="close" aria-label="닫기">×</button></header>
      <div class="people-opts">${ids.map(pid => { const P = PEOPLE[pid], p = run.people[pid]; const av = serviceAvail(run, pid); return `<div class="popt">
        <img src="${img(P.art)}" alt="" width="72" height="72"><div><b class="serif">${P.name}</b><span class="role">${P.role} · 만남 ${p.met}${p.mark !== 'unknown' ? ` · ${p.mark === 'trust' ? '믿음' : '의심'}` : ''}</span><p>${P.profile}</p>
        <div class="pbtns"><button class="btn small" data-act="pickarg" data-v="${pid}">만난다</button>${av.ok ? `<button class="btn small warm" data-act="pickarg" data-v="${pid}|req">만나서 부탁: ${P.serviceName}${av.price ? ` (${av.payNow ? '지금' : '건너는 달에'} 돈 ${av.price})` : ''}</button>` : `<span class="muted">${p.used ? '부탁함' : esc(av.why)}</span>`}</div></div></div>`; }).join('')}</div>`;
  }
  if (G.step === 'item') {
    return `<header class="mh"><img src="${img(m.art)}" alt="" width="48" height="48"><div><b class="serif">${m.name} — 준비</b><span>손재주 ${m.stats.hand}${m.stats.hand >= 4 ? ' → 값 −1' : ''}. 지금 돈 ${run.money}.</span></div><button class="x" data-act="close" aria-label="닫기">×</button></header>
      <div class="opts">${Object.values(ITEMS).map(I => { const c = prepCost(m, I.id); return `<button class="opt" data-act="pickarg" data-v="${I.id}" ${run.money < c ? 'disabled' : ''}><b>${I.name}</b><span>${I.desc}</span><small>값 ${c}${c === 0 ? ' (손재주)' : ''} · 가진 것 ${I.id === 'food' ? run.food : run.items[I.id] || 0}</small></button>`; }).join('')}</div>`;
  }
  return `<header class="mh"><img src="${img(m.art)}" alt="" width="48" height="48"><div><b class="serif">${m.name}</b><span>${m.role} · ${REGIONS[m.loc].name} · 기력 ${m.hp} · 사기 ${m.mor}</span></div><button class="x" data-act="close" aria-label="닫기">×</button></header>
    <div class="opts cmds">${cmds.map(c => `<button class="opt ${m.cmd === c.id ? 'cur' : ''}" data-act="pickcmd" data-v="${c.id}"><b>${c.label}</b><span>${esc(c.sub || '')}</span></button>`).join('')}
    ${m.loc === 'river' ? `<button class="opt" data-act="plan"><b>건너기</b><span>건너기 계획에서 날·곳·방법을 정한다</span></button>` : ''}</div>`;
}

// ---------- 수첩 ----------
function notebookModal() {
  const run = G.run;
  const tabs = [['records', `관찰 기록 ${run.records.length}`], ['people', '사람'], ['hyp', '가설'], ['rumors', `소문 ${run.rumors.length}`]];
  let body = '';
  if (G.tab === 'records') {
    body = run.records.length ? `<table class="rec"><thead><tr><th>#</th><th>밤</th><th>특징</th>${POSTS.map(p => `<th>${p.name}<small>${p.short}</small></th>`).join('')}<th>관찰자</th></tr></thead><tbody>
      ${run.records.map(r => `<tr><td>${r.id}</td><td>${MONTHS[r.turn].num}월 ${r.day}일</td><td class="chips">${featChips(r)}</td>${POSTS.map(p => { const s = r.posts[p.id]; return `<td class="st st-${s || 'na'}">${s ? stateShort(s) : '<span class="muted">못 봄</span>'}</td>`; }).join('')}<td>${r.byName} <span class="rel" title="신뢰도">${'●'.repeat(r.rel)}${'○'.repeat(3 - r.rel)}</span></td></tr>`).join('')}
    </tbody></table><p class="fine">신뢰도 ●는 관찰자의 눈썰미. ●○○ 기록은 틀렸을 수 있다. "밤새 움직이지 않음"은 눈썰미가 좋은 사람만 알아본다.</p>`
      : `<p class="empty serif">아직 관찰 기록이 없다. 물안에서 [강가 관찰]을 명령하면 밤 하나의 초소 상태가 여기 쌓인다.</p>`;
  } else if (G.tab === 'people') {
    const ids = Object.keys(PEOPLE).filter(pid => run.people[pid].met || run.people[pid].clues.length || REGIONS[PEOPLE[pid].region] && alive(run).some(m => m.loc === PEOPLE[pid].region));
    body = `<div class="pcards">${Object.keys(PEOPLE).map(pid => { const P = PEOPLE[pid], p = run.people[pid]; const known = ids.includes(pid); return `<div class="pcard ${p.mark}">
      <img src="${img(P.art)}" alt="" width="80" height="80"><div class="pc"><b class="serif">${P.name}</b><span class="role">${P.role} · ${REGIONS[P.region].name} · 만남 ${p.met}${p.told ? ' · <em class="told">우리 사정을 안다</em>' : ''}</span>
      ${known ? `<p class="prof">${P.profile}</p><ul>${p.clues.map(c => `<li><span class="src">${MONTHS[Math.min(c.turn, LAST_TURN)].num}월 · ${esc(c.by)}</span>${esc(c.text)}</li>`).join('') || '<li class="muted">단서 없음</li>'}</ul>` : '<p class="muted">아직 모른다</p>'}
      ${pid !== 'chief' || p.met ? `<div class="marks">${[['trust', '믿음'], ['unknown', '모름'], ['doubt', '의심']].map(([k, l]) => `<button class="mk ${p.mark === k ? 'on' : ''}" data-act="mark" data-pid="${pid}" data-v="${k}">${l}</button>`).join('')}</div>` : ''}</div></div>`; }).join('')}</div>
      <p class="fine">말이 안 맞는 단서가 둘 이상 풀리지 않으면 의심할 만하다. 의심스러운 일도 다시 만나면 풀리는 경우가 있다.</p>`;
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
    body = `<p class="fine lead">기록을 비교해 빈칸을 채운다. 맞는지는 강을 건넌 뒤에야 안다. 건너기 계획에서 가설과 맞는 밤·곳에 표식이 붙는다.</p>
      <div class="hyps">
        <div class="hyp"><span class="hk">빈틈</span><p class="serif">${fSel('gap', h.gap.f)} 에는 ${pSel('gap', h.gap.p)} 가 빈다.</p>${ev('gap')}</div>
        <div class="hyp"><span class="hk">돌탑</span><p class="serif">${pSel('cairn', h.cairn.p)} 의 경비는 사람이 아니다.</p>${ev('cairn')}</div>
        <div class="hyp"><span class="hk">증원</span><p class="serif">${fSel('surge', h.surge.f)} 에는 ${pSel('surge', h.surge.p)} 경비가 둘로 는다.</p>${ev('surge')}</div>
      </div>`;
  } else {
    body = run.rumors.length ? `<ul class="rumors">${run.rumors.map(r => `<li><span class="src">${MONTHS[Math.min(r.turn, LAST_TURN)].num}월</span>${esc(r.text)}</li>`).join('')}</ul><p class="fine">소문은 반쯤만 맞거나 틀릴 수 있다. 누가 한 말인지 보라.</p>` : '<p class="empty serif">들은 소문이 없다.</p>';
  }
  return `<header class="mh nb"><b class="serif">수첩</b><nav class="tabs">${tabs.map(([k, l]) => `<button class="tab ${G.tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${l}</button>`).join('')}</nav><button class="x" data-act="close" aria-label="닫기">×</button></header><div class="nb-body">${body}</div>`;
}
const stateShort = s => ({ empty: '빔', one: '하나', two: '둘', still: '하나 · 움직이지 않음' }[s]);

// ---------- 건너기 계획 ----------
function planModal() {
  const run = G.run;
  const d = G.planDraft;
  const nights = run.nights[run.turn];
  const m0 = month(run);
  const meths = methodAvail(run);
  const riverMs = at(run, 'river');
  const check = canCross(run, d.who);
  const broker = d.method === 'broker';
  return `<header class="mh"><div><b class="serif">건너기 계획 — ${m0.num}월</b><span>강: ${m0.river}. 날·곳·방법·사람을 고른다. 결과는 이달 말에.</span></div><button class="x" data-act="close" aria-label="닫기">×</button></header>
  <div class="plan">
    <div class="prow"><h4>방법</h4><div class="seg">${meths.map(mm => `<button class="sg ${d.method === mm.id ? 'on' : ''}" data-act="pm" data-v="${mm.id}" ${mm.ok ? '' : 'disabled'}><b>${mm.name}</b><span>${mm.sub}${mm.why ? ' · ' + mm.why : ''}</span></button>`).join('')}</div>
      ${run.flags.broker || run.flags.guide || run.flags.bribed ? '' : '<p class="fine">브로커·어부·경비병에게 [접촉 → 부탁]하면 방법이 늘어난다. 부탁한 사람은 우리 계획을 알게 된다.</p>'}</div>
    ${broker ? `<p class="fine warn">브로커 길은 날과 곳을 브로커가 정한다. 그가 믿을 만한지는 수첩을 보라.</p>` : `
    <div class="prow"><h4>날</h4><div class="seg">${nights.map((n, i) => `<button class="sg ${d.night === i ? 'on' : ''}" data-act="pn" data-v="${i}"><b>${n.day}일</b><span class="chips">${featChips(n)}</span></button>`).join('')}</div></div>
    <div class="prow"><h4>곳</h4><div class="seg posts">${POSTS.map(p => { const marks = d.night != null ? hypMarks(run, nights[d.night], p.id) : []; const hz = HAZARD[m0.ice][p.id]; return `<button class="sg ${d.post === p.id ? 'on' : ''}" data-act="pp" data-v="${p.id}"><b>${p.name} · ${p.place}</b><span>${ICE_WORD[m0.ice]}: ${hazWord(hz)}${d.method === 'bribe' && p.id === run.rules.guardPost ? ' · 매수한 경비병의 초소' : ''}</span>${marks.map(x => `<em class="hm hm-${x.kind}">${x.text}</em>`).join('')}</button>`; }).join('')}</div></div>`}
    <div class="prow"><h4>누가</h4><div class="seg who">${riverMs.map(m => `<button class="sg ${d.who.includes(m.id) ? 'on' : ''}" data-act="pw" data-v="${m.id}" ${m.hp <= 0 ? 'disabled' : ''}><img src="${img(m.art)}" alt="" width="40" height="40"><b>${m.name}</b><span>체력 ${m.stats.str} · 침착 ${m.stats.calm} · 기력 ${m.hp}${m.traits.length ? ' · ' + m.traits.map(t => TRAITS[t].name).join('·') : ''}</span></button>`).join('')}</div>
      <p class="fine">건너는 사람은 이달 다른 명령을 하지 않는다. 남은 사람은 물안에 남아 다음 달 다시 계획할 수 있다.</p></div>
    <div class="prow gear"><h4>물자</h4><p>${['coat', 'cloth', 'pole', 'rope'].map(k => `<span class="chip ${run.items[k] ? 'on' : 'off'}">${ITEMS[k].name} ${run.items[k] || 0}</span>`).join('')}</p></div>
  </div>
  <footer class="mf">${check.ok && (broker || (d.night != null && d.post != null)) ? '' : `<span class="muted">${!check.ok ? esc(check.why) : '날과 곳을 고르라'}</span>`}
    ${run.plan ? '<button class="btn quiet" data-act="plancancel">계획 취소</button>' : ''}
    <button class="btn primary" data-act="planok" ${check.ok && (broker || (d.night != null && d.post != null)) ? '' : 'disabled'}>이 계획으로</button></footer>`;
}

// ---------- 월말 보고 ----------
function reportModal() {
  const run = G.run;
  const rep = run.cur;
  const t = rep.turn;
  if (G.page === 0) {
    return `<div class="paper"><header class="ph"><span class="serif">${MONTHS[Math.min(t, LAST_TURN)].num}월 말 보고</span><small>${run.group}</small></header>
      <section><h4>명령의 결과</h4><ul class="lines">${rep.lines.map(l => lineHtml(l)).join('')}</ul></section>
      ${rep.news.length ? `<section><h4>새로 알게 된 것 <small>수첩에 적었다</small></h4><ul class="news">${rep.news.map(n => `<li class="n-${n.kind}">${n.kind === 'record' ? '<b>관찰</b>' : n.kind === 'clue' ? '<b>사람</b>' : '<b>소문</b>'}${esc(n.text)}${n.rel ? ` <span class="rel">${'●'.repeat(n.rel)}${'○'.repeat(3 - n.rel)}</span>` : ''}</li>`).join('')}</ul></section>` : ''}
      <section class="regions"><h4>감시의 눈</h4>${['home', 'river', 'far'].filter(r => alive(run).some(m => m.loc === r) || r !== 'far').map(r => `<span>${REGIONS[r].name} ${watchBar(run.watch[r])} <b>${run.watch[r]}</b></span>`).join('')}<p class="fine">5 이상이면 수색, 8 이상이면 매달 한 사람이 불려 갈 수 있다, 10이면 끝.</p></section>
      <footer><button class="btn" data-act="rpnext">${run.pendingEvent ? '이달의 일' : '다음 달로'}</button></footer></div>`;
  }
  const ev = EVENTS[run.pendingEvent || G.lastEvent];
  if (!ev) return '';
  const res = G.eventResult;
  return `<div class="paper event"><div class="evart" style="background-image:url(${img(ev.art)})"></div>
    <header class="ph"><span class="serif">${ev.title}</span><small>${ev.place || ''}</small></header>
    <div class="evtext serif">${ev.text(run).map(s => `<p>${esc(s)}</p>`).join('')}</div>
    ${res ? `<ul class="lines">${res.map(l => lineHtml(l)).join('')}</ul><footer><button class="btn" data-act="rpdone">다음 달로</button></footer>`
      : `<div class="evch">${ev.choices(run).map((c, i) => `<button class="btn" data-act="evch" data-i="${i}">${esc(c.label)}${c.sub ? `<small>${esc(c.sub)}</small>` : ''}</button>`).join('')}</div>`}
  </div>`;
}
function lineHtml(l) {
  return `<li class="${l.tag ? 't-' + l.tag : ''}">${l.art ? `<img src="${img(l.art)}" alt="" width="28" height="28">` : '<span class="dot"></span>'}<div><p>${esc(l.text)} ${deltaChips(l.d)}</p>${l.why ? `<p class="why">${esc(l.why)}</p>` : ''}</div></li>`;
}

// ---------------- 건너기 연출 ----------------
function crossScreen() {
  const run = G.run, cs = G.cs;
  const b = cs.beats[cs.beats.length - 1];
  const art = b?.art || 'beat_bank';
  return `<section class="screen cross">
    <div class="art beat" style="background-image:url(${img(art)})"></div><div class="grain"></div>
    <div class="beats-rail">${(() => { const cur = b ? { depart: 0, bank: 1, ice: 2, ice2: 2, far: 3, back: cs.beats.length > 2 ? 2 : 1 }[b.id] : 0; return ['출발', '강둑', '얼음·물', '건너편'].map((n, i) => `<span class="${i <= cur ? 'done' : ''} ${i === cur ? 'now' : ''}">${n}</span>`).join(''); })()}</div>
    <div class="beat-card">
      <h3 class="serif">${b ? b.title : ''}</h3>
      ${b ? b.text.map(s => `<p class="serif">${esc(s)}</p>`).join('') : ''}
      ${b?.basis ? `<p class="basis"><b>판정 근거</b> ${esc(b.basis)}</p>` : ''}
      <div class="beat-actions">${cs.pending ? cs.pending.options.map(o => `<button class="btn" data-act="cschoice" data-v="${o.id}">${esc(o.label)}<small>${esc(o.sub || '')}</small></button>`).join('') : `<button class="btn" data-act="${cs.done ? 'csdone' : 'csnext'}">${cs.done ? (cs.crossed.length ? '건넌 뒤' : '돌아간다') : '계속'}</button>`}</div>
    </div>
  </section>`;
}

// ---------------- 정답 공개 ----------------
function revealScreen() {
  const run = G.run;
  const R = reveal(run);
  const last = run.crossings[run.crossings.length - 1];
  return `<section class="screen reveal scroll">
    <div class="art dim" style="background-image:url(${img('beat_far')})"></div><div class="grain"></div>
    <div class="wrap">
      <h2 class="serif">그 강의 규칙</h2>
      <p class="lead">${last ? `${nightLabel(last.turn, last.night)} · ${last.plan.method === 'broker' ? '브로커 길' : POSTS[last.plan.post].place}. ` : ''}건너고 나서야 알게 된 것들.</p>
      <div class="rv-rules">${R.rules.map(r => `<div class="rv ${r.mine ? (r.right ? 'right' : 'wrong') : 'none'}"><span class="hk">${{ gap: '빈틈', cairn: '돌탑', surge: '증원' }[r.kind]}</span><p class="serif truth">${esc(r.truth)}</p><p class="mine">${r.mine ? `내 가설: ${esc(r.mine)} — <b>${r.right ? '맞았다' : '틀렸다'}</b>` : '가설을 세우지 않았다'}</p></div>`).join('')}</div>
      <h3 class="serif">사람들</h3>
      <div class="rv-people">${R.people.map(p => `<div class="rvp ${p.informant ? 'inf' : ''}"><img src="${img(PEOPLE[p.id].art)}" alt="" width="64" height="64"><div><b class="serif">${p.name}${p.informant ? ' — 밀고자였다' : ''}</b>
        <p>${p.informant ? esc(p.key) : p.key ? '의심은 풀렸다: ' + esc(p.key) : '밀고자가 아니었다.'}</p>${p.plight ? `<p class="plight serif">${esc(p.plight)}</p>` : ''}
        <p class="mine">내 표시: ${{ trust: '믿음', doubt: '의심', unknown: '모름' }[p.mark]}${p.right === true ? ' — 맞았다' : p.right === false ? ' — 틀렸다' : ''} · 만남 ${p.met}${p.told ? ' · 우리 사정을 알았다' : ''}</p></div></div>`).join('')}</div>
      ${R.wrongRecs.length || R.falseRumors.length ? `<h3 class="serif">틀린 기록·헛소문</h3><ul class="plain">${R.wrongRecs.map(w => `<li>관찰 #${w.id}(${w.by})의 ${w.post} 기록은 틀렸다.</li>`).join('')}${R.falseRumors.map(f => `<li>헛소문: ${esc(f.text)}${f.from ? ' — 밀고자가 퍼뜨렸다' : ''}</li>`).join('')}</ul>` : ''}
      <div class="foot"><button class="btn" data-act="afterreveal">${run.end ? '여정 돌아보기' : '건너 변두리에서'}</button></div>
    </div>
  </section>`;
}

// ---------------- 돌아보기 ----------------
function reviewScreen() {
  const run = G.run;
  const end = run.end?.kind;
  const arrived = run.members.filter(m => m.status === 'ok' && m.loc === 'far');
  const behind = run.members.filter(m => (m.status === 'ok' && m.loc !== 'far') || m.status === 'stayed');
  const lost = run.members.filter(m => m.status === 'lost');
  const cbs = cbList(run);
  const mem = loadMemory().filter(e => e.seed !== run.seed);
  const R = reveal(run);
  const missed = [];
  for (const p of R.people) if (!p.met && (p.informant || PEOPLE[p.id].region === 'river')) missed.push(`${J(p.name, '를', '을')} 한 번도 만나지 않았다${p.informant ? ' — 그가 밀고자였다' : ''}.`);
  if (run.records.length < 3) missed.push(`관찰 기록이 ${run.records.length}건뿐이었다. 같은 밤 특징을 비교하려면 서너 건이 필요하다.`);
  for (const r of R.rules) if (!r.mine) missed.push(`${{ gap: '빈틈', cairn: '돌탑', surge: '증원' }[r.kind]} 규칙은 가설로 세우지 않았다: ${r.truth}`);
  const cross = run.crossings.find(c => c.crossed.length) || run.crossings[0];
  return `<section class="screen review scroll">
    <div class="art dim" style="background-image:url(${img(end === 'arrived' ? 'city_edge' : 'memorial')})"></div><div class="grain"></div>
    <div class="wrap">
      <h2 class="serif">${run.group}의 여정</h2>
      <p class="lead serif">${endLine(run)}</p>
      <div class="fates">${arrived.map(m => fate(m, '건넜다')).join('')}${behind.map(m => fate(m, m.status === 'stayed' ? '남았다' : '건너지 못하고 남았다')).join('')}${lost.map(m => fate(m, '돌아오지 않았다')).join('')}</div>
      <h3 class="serif">달마다</h3>
      <div class="timeline">${run.timeline.map(tl => `<div class="tm"><b class="serif">${MONTHS[Math.min(tl.turn, LAST_TURN)].num}월</b>
        <ul>${tl.cmds.map(c => `<li><span>${c.who}</span> ${CMD_NAME[c.cmd]}</li>`).join('')}</ul>
        ${tl.events.map(e => `<p class="tev">사건 · ${e.title}: ${esc(e.choice)}</p>`).join('')}
        ${run.crossings.filter(c => c.turn === tl.turn).map(c => `<p class="tcross">건너기 → ${c.crossed.length ? c.crossed.map(id => memberById(run, id).name).join(', ') + ' 건넘' : '못 건넘'}${c.ambush ? ' (매복)' : ''}</p>`).join('')}
        ${cbs.filter(c => c.setupTurn === tl.turn).map(c => `<p class="tcb set">◇ ${esc(c.name)}</p>`).join('')}${cbs.filter(c => c.payTurn === tl.turn).map(c => `<p class="tcb pay">◆ ${esc(c.name)}</p>`).join('')}
      </div>`).join('')}</div>
      <h3 class="serif">돌아온 선택 <small>${cbs.filter(c => c.payText).length}쌍</small></h3>
      <ul class="cbs">${cbs.map(c => `<li class="${c.payText ? 'paid' : ''}"><span class="cbm">${MONTHS[Math.min(c.setupTurn, LAST_TURN)].num}월</span>${esc(c.setupText)}<span class="arrow">${c.payText ? '→' : '…'}</span>${c.payText ? `<span class="cbm">${MONTHS[Math.min(c.payTurn, LAST_TURN)].num}월</span>${esc(c.payText)}` : '<span class="muted">돌아오기 전에 여정이 끝났다</span>'}</li>`).join('') || '<li class="muted">심어 둔 선택이 없다.</li>'}</ul>
      ${missed.length ? `<h3 class="serif">놓친 것</h3><ul class="plain">${missed.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      <h3 class="serif">같은 갈림길의 다른 무리</h3>
      <ul class="others">${mem.slice(-6).reverse().map(e => `<li><b>${esc(e.group)}</b> · ${esc(e.cross || '건너지 못했다')} · 믿은 사람: ${esc(e.trusted || '없음')} · <span class="muted">${esc(e.line)}</span></li>`).join('')}
      ${mem.length ? '' : '<li class="muted">아직 기억 벽에 다른 무리가 없다.</li>'}</ul>
      <div class="foot"><button class="btn" data-act="towall">기억 벽에 남기고 다른 무리로</button></div>
    </div>
  </section>`;
}
function fate(m, w) { return `<div class="fate"><img src="${img(m.art)}" alt="" width="56" height="56"><b>${m.name}</b><span>${w}</span></div>`; }
function endLine(run) {
  const end = run.end?.kind;
  if (end === 'arrived') {
    const letter = run.flags.letter ? ' 문틈에 두고 온 편지는 지금쯤 누군가 읽었을 것이다.' : '';
    const bus = run.flags.busSeen === 'bus' ? ' 첫차는 다섯 시 사십 분이다. 다음 고비는 버스 검문이다.' : ' 다음 고비는 도시로 가는 버스, 그리고 검문이다.';
    const behind = run.members.filter(m => (m.status === 'ok' && m.loc !== 'far') || m.status === 'stayed').map(m => m.name);
    const bh = behind.length ? ` ${behind.join(', ')}${J(behind[behind.length - 1], '는', '은').slice(-1)} 아직 강 저편에 있다.` : '';
    return `강은 생각보다 짧았다.${bh}${letter}${bus}`;
  }
  if (end === 'summer') return '여름이 끝나도록 강은 그대로였다.';
  return '그들의 이야기는 여기서 끊긴다.';
}

function wallScreen() {
  const mem = loadMemory();
  return `<section class="screen wall scroll">
    <div class="art dim" style="background-image:url(${img('memorial')})"></div><div class="grain"></div>
    <div class="wrap"><h2 class="serif">기억 벽</h2><p class="lead">앞서 간 무리들이 남긴 말.</p>
      <ul class="wall-list">${mem.slice().reverse().map(e => `<li><b class="serif">${esc(e.group)}</b><span>${esc(e.line)}</span>${e.note ? `<em>"${esc(e.note)}"</em>` : ''}</li>`).join('')}</ul>
      <div class="foot"><button class="btn" data-act="choose">무리를 고른다</button><button class="btn quiet" data-act="title">처음으로</button></div></div>
  </section>`;
}

// ---------------- 그리기 ----------------
function render() {
  const s = G.screen;
  app.innerHTML = s === 'title' ? titleScreen() : s === 'choose' ? chooseScreen() : s === 'main' ? mainScreen() : s === 'cross' ? crossScreen() : s === 'reveal' ? revealScreen() : s === 'review' ? reviewScreen() : s === 'wall' ? wallScreen() : '';
  if (G.toast) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = G.toast; app.appendChild(t); G.toast = null; setTimeout(() => t.classList.add('out'), 2600); }
}

// ---------------- 입력 ----------------
app.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  initAudio();
  const act = el.dataset.act;
  const run = G.run;
  if (!act) return;
  sfx.ui();
  switch (act) {
    case 'choose': go(() => { G.screen = 'choose'; }, 'title'); break;
    case 'title': go(() => { G.screen = 'title'; }, 'title'); break;
    case 'wall': go(() => { G.screen = 'wall'; }, 'wall'); break;
    case 'preset': G.presetSel = +el.dataset.i; render(); break;
    case 'start': go(() => { G.run = newRun(PRESETS[G.presetSel].id, seedFromUrl()); G.screen = 'main'; G.modal = null; G.toast = `${month(G.run).num}월. ${G.run.group} — 구성원을 눌러 명령을 내린다.`; }, 'map'); break;
    case 'member': G.sel = el.dataset.id; G.step = null; G.modal = 'cmd'; render(); break;
    case 'close': G.modal = null; G.step = null; render(); break;
    case 'pickcmd': {
      const v = el.dataset.v;
      if (v === 'observe') { G.step = 'night'; render(); break; }
      if (v === 'contact') { G.step = 'person'; render(); break; }
      if (v === 'prepare') { G.step = 'item'; render(); break; }
      setCommand(run, G.sel, v); G.modal = null; render(); break;
    }
    case 'pickarg': {
      const v = el.dataset.v; const m = memberById(run, G.sel);
      if (G.step === 'night') setCommand(run, m.id, 'observe', v === 'auto' ? null : +v);
      else if (G.step === 'person') { const [pid, req] = v.split('|'); setCommand(run, m.id, 'contact', { pid, req: !!req }); }
      else if (G.step === 'item') setCommand(run, m.id, 'prepare', v);
      G.modal = null; G.step = null; sfx.paper(); render(); break;
    }
    case 'notebook': G.modal = 'notebook'; sfx.paper(); render(); break;
    case 'tab': G.tab = el.dataset.v; render(); break;
    case 'mark': run.people[el.dataset.pid].mark = el.dataset.v; render(); break;
    case 'pin': { const h = run.hyp[el.dataset.k]; const id = +el.dataset.id; h.pins = h.pins.includes(id) ? h.pins.filter(x => x !== id) : [...h.pins, id]; render(); break; }
    case 'plan': {
      const riverMs = at(run, 'river').filter(m => m.hp > 0);
      G.planDraft = run.plan ? { ...run.plan, who: [...run.plan.who] } : { night: null, post: null, method: 'walk', who: riverMs.map(m => m.id) };
      G.modal = 'plan'; render(); break;
    }
    case 'pm': G.planDraft.method = el.dataset.v; render(); break;
    case 'pn': G.planDraft.night = +el.dataset.v; render(); break;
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
    case 'rpnext': {
      if (run.pendingEvent) { G.page = 1; G.eventResult = null; sfx.paper(); render(); }
      else finishMonth();
      break;
    }
    case 'evch': { G.lastEvent = run.pendingEvent; const before = run.cur.lines.length; applyEventChoice(run, +el.dataset.i); G.eventResult = run.cur.lines.slice(before); sfx.paper(); render(); break; }
    case 'rpdone': finishMonth(); break;
    case 'csnext': stepCrossing(run, G.cs); crossSound(); render(); break;
    case 'cschoice': stepCrossing(run, G.cs, el.dataset.v); crossSound(); render(); break;
    case 'csdone': {
      const cs = G.cs;
      G.cs = null;
      closeMonth(run);
      rollEvent(run);
      if (cs.crossed.length && !run.revealed) { run.revealed = true; go(() => { G.screen = 'reveal'; }, 'final'); }
      else go(() => { G.screen = 'main'; G.modal = 'report'; G.page = 0; }, 'map');
      break;
    }
    case 'afterreveal': go(() => { if (run.end) G.screen = 'review'; else { G.screen = 'main'; G.modal = 'report'; G.page = 0; } }, run.end ? 'wall' : 'map'); break;
    case 'towall': saveRun(); go(() => { G.screen = 'wall'; }, 'wall'); break;
  }
});
app.addEventListener('change', e => {
  const el = e.target.closest('[data-act="hyp"]');
  if (!el) return;
  const h = G.run.hyp[el.dataset.k];
  const v = el.value;
  h[el.dataset.f] = v === '' ? null : el.dataset.f === 'p' ? +v : v;
  render();
});

function endTurn() {
  const run = G.run;
  sfx.paper();
  const plan = run.plan;
  endMonth(run);
  if (plan && plan.who.length) {
    G.cs = startCrossing(run, plan);
    stepCrossing(run, G.cs);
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
  run.reports.push(run.cur);
  nextMonth(run);
  G.modal = null; G.page = 0; G.eventResult = null;
  if (run.end) {
    if (!run.revealed) { run.revealed = true; go(() => { G.screen = 'reveal'; }, 'final'); }
    else go(() => { G.screen = 'review'; }, 'wall');
    return;
  }
  const m0 = month(run);
  G.toast = `${m0.num}월 · ${m0.season} — 강: ${m0.river}`;
  go(() => {}, 'map');
}
function crossSound() {
  const cs = G.cs; const b = cs.beats[cs.beats.length - 1];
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
  const trusted = Object.values(run.people).filter(p => p.used).map(p => PEOPLE[p.id].name).join(', ');
  const R = reveal(run);
  const learned = R.rules.find(r => r.right) || R.rules[1];
  mem.push({ seed: run.seed, group: run.group, line: endLine(run), cross: c ? `${MONTHS[c.turn].num}월 ${c.night.day}일 · ${c.plan.method === 'broker' ? '브로커 길' : POSTS[c.plan.post].place}` : null, trusted, note: run.informants.length ? `${PEOPLE[run.informants[0]].name}처럼 말 안 맞는 사람을 조심해라.` : learned.truth });
  saveMemory(mem);
}
function seedFromUrl() { const m = /[?&]seed=(\d+)/.exec(location.search); return m ? +m[1] : (Math.random() * 1e9) | 0; }

// 처음 기억 벽이 비지 않게 앞서 간 무리 셋
(function seedWall() {
  if (loadMemory().length) return;
  saveMemory([
    { seed: -1, group: '순옥네', line: '강은 생각보다 짧았다.', cross: '1월 9일 · 넓은 얼음', trusted: '늙은 어부', note: '돌탑 중 하나는 사람이 아니다.' },
    { seed: -2, group: '광철 부자', line: '그들의 이야기는 여기서 끊긴다.', cross: null, trusted: '한 사장', note: '값이 너무 싼 길은 의심해라.' },
    { seed: -3, group: '복순과 아이들', line: '강은 생각보다 짧았다. 다음 고비는 버스 검문이다.', cross: '12월 21일 · 버드나무 여울', trusted: '옥이', note: '비 오는 밤엔 한 초소가 빈다고 들었다. 어느 초소인지는 직접 봐라.' },
  ]);
})();

document.getElementById('mute').addEventListener('click', () => { initAudio(); setMuted(!isMuted()); document.getElementById('mute').classList.toggle('off', isMuted()); });
if (isMuted()) document.getElementById('mute').classList.add('off');
window.__g.render = render;
window.__g.go = (screen) => { G.screen = screen; render(); };
render();
