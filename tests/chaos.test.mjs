// H: chaos, unrest, projects. Drives only H's own ticks so the numbers are about H.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMap, P } from '../src/map/data.js';
await loadMap();
const { newGame, provsOf, setOwner } = await import('../src/core/state.js');
const U = await import('../src/sim/unrest.js');
const E = await import('../src/sim/events.js');
const Pr = await import('../src/sim/projects.js');
const { EVENTS, SUBVERT } = await import('../src/sim/chaos_config.js');

const DAY = 1440, H = 60;
const game = (o = {}) => newGame({ seed: 5, player: 'PAK', ...o });
const step = S => { S.t++; U.tick(S); E.tick(S); Pr.tick(S); };
const run = (S, min) => { for (let i = 0; i < min; i++) step(S); };
const rich = (S, n) => { for (const k in S.nat[n].res) S.nat[n].res[k] = 100000; };
const act = (mod, S, n, name, args) => {
  const why = mod.checks[name](S, n, args);
  assert.equal(why, null, `${name}: ${why}`);
  return mod.actions[name](S, n, args);
};
const relate = (S, a, b, v) => { S.rel[[a, b].sort().join('|')] = { v, g: [] }; };

// JSON-clean and no reference to a nation that no longer exists
function sound(S) {
  assert.deepEqual(JSON.parse(JSON.stringify(S)), S, 'state is not plain JSON');
  const ok = (n, where) => assert.ok(n === null || n === undefined || S.nat[n], `${where} points at ${n}`);
  for (const id in S.prov) { const p = S.prov[id]; ok(p.own, id + '.own'); ok(p.core, id + '.core'); Object.keys(p.guests).forEach(n => ok(n, id + '.guests')); }
  for (const w of S.wars) { ok(w.a, 'war'); ok(w.b, 'war'); }
  for (const k in S.rel) k.split('|').forEach(n => ok(n, 'rel'));
  for (const b of Object.values(S.blocs)) b.members.forEach(n => ok(n, 'bloc'));
  for (const d of Object.values(S.disputes)) { ok(d.holder, 'dispute'); (d.claimants || []).forEach(n => ok(n, 'claimant')); }
  for (const n of S.order) { assert.ok(S.nat[n]); for (const k in S.nat[n].res) assert.ok(Number.isFinite(S.nat[n].res[k]) && S.nat[n].res[k] >= 0, `${n}.${k} = ${S.nat[n].res[k]}`); }
}

test('text is complete and free of em dashes', () => {
  assert.ok(EVENTS.length >= 70, String(EVENTS.length));
  assert.equal(new Set(EVENTS.map(e => e.key)).size, EVENTS.length);
  assert.ok(Object.keys(Pr.PROJECTS).length >= 15);
  const all = JSON.stringify([EVENTS, Pr.PROJECTS, SUBVERT]);
  assert.ok(!/—|–|Israel/.test(all));
});

test('every event fires, runs to its end and cleans up', () => {
  for (const e of EVENTS) {
    const S = game();
    S.disputes = [
      { id: 'kashmir', name: 'Kashmir', provs: ['PAK_JK'], holder: 'PAK', claimants: ['IND'], type: e.dtype?.[0] || 'territory', heat: 2 },
    ];
    for (const n of S.order) { rich(S, n); S.nat[n].broke = !!e.broke; if (e.gov) S.nat[n].gov = e.gov[0]; }
    relate(S, 'PAK', 'IND', -60);
    const at = e.at === 'w' ? {} : e.at === 'd' ? { did: 'kashmir', pid: 'PAK_JK', nid: 'PAK', other: 'IND' }
      : e.at === 'r' ? { nid: e.aiOnly ? 'FRA' : 'PAK', other: e.aiOnly ? 'DEU' : 'IND' }
        : e.at === 'n' ? { nid: 'PAK' } : { pid: 'PAK_PJ' };
    const ev = E.fire(S, e.key, at);
    assert.ok(ev, e.key);
    assert.ok(!/[{}]/.test(ev.title + ev.text), e.key + ' ' + ev.text);
    sound(S);
    S.t = ev.until - 1;
    E.tick(S); // expiry tick: defaults applied
    S.t = ev.until + 1;
    E.tick(S);
    assert.ok(!S.ev.open.some(x => x.id === ev.id), e.key + ' did not end');
    assert.equal(E.pendingFor(S, 'PAK').some(x => x.id === ev.id), false);
    for (const id in S.prov) assert.ok(!(S.prov[id].hit?.until <= S.t && id === ev.pid), e.key + ' left an output hit');
    sound(S);
  }
});

test('every choice works', () => {
  let n = 0;
  for (const e of EVENTS) {
    const probe = e.choices?.map(c => c.id) || (e.dis && e.sev >= 2 ? ['self', 'ask', 'leave', 'send', 'exploit', 'ignore'] : []);
    for (const id of probe) {
      const bystander = ['send', 'exploit', 'ignore'].includes(id);
      const S = game();
      for (const k of S.order) rich(S, k);
      if (e.gov) S.nat.PAK.gov = e.gov[0];
      relate(S, 'PAK', 'IND', -60);
      const at = e.at === 'r' ? { nid: 'PAK', other: 'IND' } : e.at === 'n' ? { nid: 'PAK' } : { pid: bystander ? 'IND_' + Object.keys(S.prov).find(q => q.startsWith('IND_')).slice(4) : 'PAK_PJ' };
      const ev = E.fire(S, e.key, at);
      const offer = E.pendingFor(S, 'PAK').find(x => x.id === ev.id);
      assert.ok(offer, `${e.key} offers nothing for ${id}`);
      assert.ok(offer.choices.some(c => c.id === id), `${e.key} has no ${id}`);
      act(E, S, 'PAK', 'eventChoice', { id: ev.id, choice: id });
      assert.equal(E.checks.eventChoice(S, 'PAK', { id: ev.id, choice: id }), 'That moment has passed');
      sound(S);
      n++;
    }
  }
  assert.ok(n > 80, String(n));
});

test('pacing: 30 days in calm, normal and wild', () => {
  const rows = [];
  for (const chaos of ['calm', 'normal', 'wild']) {
    let world = 0, near = 0, big = 0, heavyHits = [], revolts = 0, ms = 0, max = 0, ticks = 0;
    for (const seed of [1, 2, 3]) {
      const S = game({ seed, chaos });
      const seen = new Set(), mine = new Set(provsOf(S, 'PAK'));
      for (const pid of [...mine]) for (const q of P[pid].land) mine.add(q);
      for (let t = 0; t < 30 * DAY; t++) {
        const a = performance.now(); step(S); const d = performance.now() - a;
        ms += d; ticks++; if (t > 100) max = Math.max(max, d);
        if (t % H) continue;
        for (const ev of S.ev.open) {
          if (seen.has(ev.id)) continue;
          seen.add(ev.id); world++;
          const e = E.BY_KEY[ev.key];
          if (ev.sev === 3) big++;
          const onMe = ev.nid === 'PAK' || ev.other === 'PAK' || e.at === 'w';
          if (onMe || mine.has(ev.pid)) near++;
          if (onMe && ev.sev >= 2 && (e.fx.dmg > 0 || e.fx.mood < 0 || e.fx.nmood < 0 || e.fx.grief < 0)) heavyHits.push({ seed, t: ev.t });
        }
      }
      revolts += S.chron.filter(c => c.kind === 'revolt').length;
      sound(S);
      assert.ok(S.nat.PAK.alive && provsOf(S, 'PAK').length > 0, 'events ended the game');
    }
    for (let i = 1; i < heavyHits.length; i++) if (heavyHits[i].seed === heavyHits[i - 1].seed)
      assert.ok(heavyHits[i].t - heavyHits[i - 1].t >= DAY - H, `${chaos}: two heavy hits ${heavyHits[i].t - heavyHits[i - 1].t} min apart`);
    const per = v => +(v / 90).toFixed(2);
    rows.push({ chaos, stories: per(world), nearPlayer: per(near), bigEveryDays: +(90 / Math.max(1, big)).toFixed(1), heavyOnPlayer: per(heavyHits.length), revoltsPerGame: +(revolts / 3).toFixed(1), avgMs: +(ms / ticks).toFixed(4), maxMs: +max.toFixed(2) });
  }
  console.table(rows);
  const [c, n, w] = rows;
  assert.ok(c.stories < n.stories && n.stories < w.stories);
  assert.ok(n.stories >= 3 && n.stories <= 6.5, 'normal stories ' + n.stories);
  assert.ok(n.bigEveryDays >= 3.5 && n.bigEveryDays <= 7, 'big ' + n.bigEveryDays);
  assert.ok(n.avgMs < 0.2, 'avg ' + n.avgMs);
});

test('quiet first 12 hours: nothing world-shaking', () => {
  for (let seed = 1; seed < 15; seed++) {
    const S = game({ seed, chaos: 'wild' });
    run(S, 12 * H);
    assert.ok(!S.ev.open.some(e => e.sev === 3));
  }
});

// push one province to the edge with things the player can see
function anger(S, pid) {
  const n = S.nat[S.prov[pid].own];
  n.policies = ['hightax', 'conscription']; n.famine = true; n.weary = 60;
  S.prov[pid].dmg = 40; S.prov[pid].mood = 30;
}

test('a warned player who reacts can prevent a revolt, an idle one cannot', () => {
  for (const react of [false, true]) {
    const S = game({ chaos: 'calm' });
    S.t = 2 * DAY; rich(S, 'PAK'); anger(S, 'PAK_SD');
    let warnedAt = 0, revoltAt = 0;
    for (let i = 0; i < 2 * DAY && !revoltAt; i++) {
      step(S);
      if (S.t % H === 0) {
        S.nat.PAK.famine = true; anger.keep;
        const w = U.moodWhy(S, 'PAK_SD');
        const alarm = S.nat.PAK.inbox.find(m => m.pid === 'PAK_SD' && m.kind === 'alarm' && /edge of armed revolt/.test(m.text));
        if (alarm && !warnedAt) warnedAt = S.t;
        if (react && w.level >= 3) for (const a of ['police', 'concede', 'invest', 'speech']) if (!U.checks[a](S, 'PAK', { pid: 'PAK_SD' })) U.actions[a](S, 'PAK', { pid: 'PAK_SD' });
      }
      if (S.chron.some(c => c.kind === 'revolt' && c.pid === 'PAK_SD')) revoltAt = S.t;
    }
    if (react) assert.equal(revoltAt, 0, 'revolt happened despite action');
    else {
      assert.ok(revoltAt, 'idle player never faced a revolt');
      assert.ok(warnedAt && revoltAt - warnedAt >= 3 * H, `warning ${warnedAt} revolt ${revoltAt}`);
    }
    sound(S);
  }
});

test('mood has reasons and one thing to do', () => {
  const S = game(); anger(S, 'PAK_SD');
  const w = U.moodWhy(S, 'PAK_SD');
  assert.ok(w.reasons.length >= 3 && w.advice && U.checks[w.advice.act]);
});

test('happy country resists subversion, angry one cracks', () => {
  const tally = mood => {
    let drop = 0, coups = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const S = game({ seed });
      for (const q of provsOf(S, 'IND')) S.prov[q].mood = mood;
      for (const k of ['propaganda', 'protests', 'separatists']) drop += U.subvert(S, 'PAK', 'IND', k).drop;
      if (U.subvert(S, 'PAK', 'IND', 'coup').success) coups++;
    }
    return { drop, coups };
  };
  const angry = tally(25), happy = tally(85);
  assert.ok(angry.drop > happy.drop * 5, `${angry.drop} vs ${happy.drop}`);
  assert.ok(happy.coups < 15 && angry.coups > 35, `${happy.coups} ${angry.coups}`);
  const S = game(); rich(S, 'PAK');
  assert.match(U.checks.subvert(S, 'PAK', { target: 'IND', kind: 'protests' }), /spy/);
  S.spies.Y1 = { id: 'Y1', own: 'PAK', at: S.nat.IND.cap, target: 'IND', state: 'ready', until: 0 };
  act(U, S, 'PAK', 'subvert', { target: 'IND', kind: 'protests' });
  assert.equal(S.spies.Y1.state, 'rest');
  sound(S);
});

test('every response action works', () => {
  const S = game(); rich(S, 'PAK');
  S.prov.PAK_SD.units.inf = 100;
  for (const a of ['concede', 'invest', 'autonomy', 'speech', 'police', 'crackdown']) act(U, S, 'PAK', a, { pid: 'PAK_SD' });
  act(U, S, 'PAK', 'counterIntel', {});
  act(U, S, 'PAK', 'cleanIndustry', { on: true });
  const to = S.order.find(n => n !== 'PAK' && !U.checks.cede(S, 'PAK', { pid: 'PAK_SD', to: n }));
  act(U, S, 'PAK', 'cede', { pid: 'PAK_SD', to });
  assert.equal(S.prov.PAK_SD.own, to);
  sound(S);
});

test('breakaway and civil war leave no dangling references', () => {
  const S = game(); S.t = 3 * DAY;
  const n = S.nat.IND, pid = provsOf(S, 'IND').find(q => q !== n.cap);
  const id = U.breakaway(S, [pid], 'IND');
  assert.equal(S.prov[pid].own, id);
  assert.ok(S.nat[id].name && S.nat[id].flag && S.nat[id].leader && U.relv(S, id, 'IND') < 0);
  sound(S);
  // civil war: several angry provinces at once
  const mine = provsOf(S, 'IND').filter(q => q !== n.cap).slice(0, 5);
  for (const q of mine) { S.prov[q].mood = 10; S.prov[q].units.inf = 0; for (const k in S.prov[q].units) S.prov[q].units[k] = 0; }
  const wars = S.wars.length;
  assert.equal(U.revolt(S, mine[0]), 'civilwar');
  assert.equal(S.wars.length, wars + 1);
  assert.ok(provsOf(S, 'IND').length > 0);
  run(S, DAY);
  sound(S);
});

test('revolt never takes the player capital and never removes the player', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const S = game({ seed, player: seed % 2 ? 'PAK' : 'FJI' }); S.t = 3 * DAY;
    const me = S.player, cap = S.nat[me].cap;
    for (const q of provsOf(S, me)) { S.prov[q].mood = 5; for (const k in S.prov[q].units) S.prov[q].units[k] = 0; }
    for (const q of [...provsOf(S, me)]) if (S.prov[q].own === me) U.revolt(S, q);
    assert.equal(S.prov[cap].own, me);
    sound(S);
  }
});

test('union of states absorbs a country cleanly', () => {
  const S = game(); rich(S, 'DEU');
  relate(S, 'DEU', 'LUX', 80);
  S.nat.DEU.pow = 80; S.nat.LUX.pow = 5;
  S.spies.Y2 = { id: 'Y2', own: 'LUX', at: null, target: null, state: 'ready', until: 0 };
  const was = provsOf(S, 'DEU').length + provsOf(S, 'LUX').length;
  act(Pr, S, 'DEU', 'uniteWith', { nid: 'LUX' });
  assert.equal(provsOf(S, 'DEU').length, was);
  assert.ok(!S.nat.LUX && /Union of/.test(S.nat.DEU.name));
  run(S, H);
  sound(S);
});

test('every project can be built and pays out', () => {
  for (const id in Pr.PROJECTS) {
    const nid = ['USA', 'RUS', 'CAN', 'GBR', 'NOR', 'CHN', 'PAK'].find(n => {
      const S = game(); rich(S, n);
      S.blocs = { b: { members: [n, 'DEU'], type: 'economic' } };
      S.proj = { run: [], done: Object.fromEntries((Pr.PROJECTS[id].needs || []).map(k => [k, [n]])) };
      return !Pr.checks.beginProject(S, n, { id });
    });
    assert.ok(nid, id + ' can never be started');
    const S = game(); rich(S, nid);
    S.blocs = { b: { members: [nid, 'DEU'], type: 'economic' } };
    S.proj = { run: [], done: Object.fromEntries((Pr.PROJECTS[id].needs || []).map(k => [k, [nid]])) };
    act(Pr, S, nid, 'beginProject', { id });
    assert.equal(Pr.projectList(S, nid).find(p => p.id === id).state, 'running');
    S.t = Pr.PROJECTS[id].hours * H; Pr.tick(S);
    assert.ok(Pr.perk(S, nid, id), id);
    if (Pr.PROJECTS[id].fx.link) assert.equal(S.links.length, 1, id);
    sound(S);
  }
});

test('deterministic', () => {
  const go = () => { const S = game({ seed: 9, chaos: 'wild' }); run(S, 6 * DAY); return JSON.stringify(S); };
  assert.equal(go(), go());
});

test('covert odds: schooled and stable resist, famine and anger invite, repeats get caught', () => {
  const S = game();
  const set = (n, edu, stab, mood) => { for (const q of provsOf(S, n)) Object.assign(S.prov[q], { edu, stab, mood }); };
  set('JPN', 95, 85, 75); set('COD', 25, 30, 40); S.nat.COD.famine = true;
  const jp = U.covertOdds(S, 'PAK', 'JPN', 'protests'), cd = U.covertOdds(S, 'PAK', 'COD', 'protests');
  assert.ok(jp.success <= 0.15 && cd.success >= 0.6, `${jp.success} ${cd.success}`);
  assert.ok(jp.caught > cd.caught && jp.factors.length >= 3 && jp.caughtFactors.length);
  assert.equal(JSON.stringify(U.covertOdds(S, 'PAK', 'JPN', 'protests')), JSON.stringify(jp), 'odds must be pure');
  const before = U.covertOdds(S, 'PAK', 'COD', 'bribe').caught;
  for (let i = 0; i < 4; i++) U.noteCovert(S, 'PAK', 'COD');
  assert.ok(U.covertOdds(S, 'PAK', 'COD', 'bribe').caught >= before + 0.4);
  S.t += 20 * DAY;
  assert.equal(U.covertOdds(S, 'PAK', 'COD', 'bribe').caught, before);
});

test('caught: penalties, the three answers and the meddler mark', () => {
  for (const how of ['deny', 'apologise', 'own']) {
    const S = game(); rich(S, 'PAK');
    const rep = S.nat.PAK.rep;
    assert.ok(U.caught(S, 'PAK', 'IND', 'coup', 3));
    assert.ok(S.nat.PAK.rep < rep && U.relv(S, 'PAK', 'IND') <= -30 && S.causes['IND|PAK']);
    const offer = E.pendingFor(S, 'PAK').find(x => x.key === 'caught');
    assert.deepEqual(offer.choices.map(c => c.id), ['deny', 'apologise', 'own']);
    act(E, S, 'PAK', 'eventChoice', { id: offer.id, choice: how });
    assert.equal(!!S.causes['IND|PAK'], how !== 'apologise');
    assert.ok(!E.pendingFor(S, 'PAK').length);
    U.caught(S, 'PAK', 'IND', 'bribe'); U.caught(S, 'PAK', 'IND', 'bribe');
    assert.ok(U.meddler(S, 'PAK'));
    run(S, DAY); // unanswered questions lapse cleanly
    assert.ok(!E.pendingFor(S, 'PAK').some(x => x.key === 'caught'));
    sound(S);
  }
});

test('covert odds count our company grip, capped', () => {
  const S = game();
  const pid = provsOf(S, 'COD')[0];
  const odds = () => U.covertOdds(S, 'PAK', 'COD', 'protests');
  const base = odds().success;
  S.sites = [{ id: 1, own: true, home: 'PAK', pid, grip: 40 }];
  assert.ok(odds().success > base && odds().factors.some(f => /grip/.test(f.text)));
  S.sites[0].grip = 100;
  assert.ok(odds().success - base <= 0.101);
  S.sites[0].home = 'CHN';
  assert.equal(odds().success, base);
});

test('brakes: a shattered world cannot keep shattering', () => {
  const S = game(); S.t = 3 * DAY;
  let born = 0;
  for (const nid of ['USA', 'RUS', 'CHN', 'IND', 'CAN', 'BRA']) {
    const mine = provsOf(S, nid).filter(q => q !== S.nat[nid].cap);
    for (const q of mine) { S.prov[q].mood = 5; for (const k in S.prov[q].units) S.prov[q].units[k] = 0; }
    const before = S.order.length;
    for (const q of mine) if (S.prov[q].own === nid) U.revolt(S, q);
    born += S.order.length - before;
  }
  assert.ok(born <= 2, 'born ' + born);
  assert.ok(S.order.every(id => !/(Republic of ){2}/.test(S.nat[id].name) && S.nat[id].name.length <= 40));
  sound(S);
});

test('a reload changes nothing: same state as an uninterrupted run', () => {
  for (const cut of [3 * DAY + 17, 4 * DAY + 59]) {
    const build = S => { if (S.t % 97 === 0) { const q = provsOf(S, 'PAK')[S.t % 3]; if (q) S.prov[q].b.farm++; } };
    const go = (S, until) => { while (S.t < until) { step(S); build(S); } return S; };
    const straight = go(game({ seed: 3, chaos: 'wild' }), 9 * DAY);
    const loaded = go(JSON.parse(JSON.stringify(go(game({ seed: 3, chaos: 'wild' }), cut))), 9 * DAY);
    assert.deepEqual(loaded, straight);
  }
});
