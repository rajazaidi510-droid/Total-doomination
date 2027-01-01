// Everything beyond your borders: nations, blocs, trade, the United Nations, sanctions, disputes and more.
import { peaceLines, termList } from './dialogs.js';
import { h } from './dom.js';
import { open, back, confirmSheet } from './sheets.js';
import { row, rows, hero } from './widgets.js';
import { G, me, order, whyNot } from './game.js';
import { nname, flag, living, relWord } from './common.js';
import { countrySheet } from './country.js';
import { blocsSheet } from './blocs.js';
import { dealsSheet, unSheet, sanctionsSheet, demandsSheet, spiesSheet } from './affairs.js';
import { disputesSheet } from './disputes.js';
import { projectsSheet, rankingsSheet, chronicleSheet, newsSheet } from './records.js';
import { cap1, plural } from './fmt.js';

const offers = () => G.S.offers.filter(o => o.to === G.me);

export function worldSheet() {
  open({ id: 'world', title: 'The world', root: true, tall: true }, (body, b) => {
    const incoming = h('div', { class: 'rows' });
    b.list(incoming, offers, o => o.id, (get, cb) => row(cb, {
      lead: flag(get().from), title: () => `${nname(get().from)} offers ${get().kind}`, sub: 'Tap to answer', onTap: () => offerSheet(get().id),
    }));
    body.append(hero(b, { title: () => `${living().length} governments`, sub: () => { const n = G.S.wars.length; return n ? `${plural(n, 'war')} going on` : 'A rare moment of peace'; } }), incoming, rows(
      row(b, { title: 'Countries', sub: 'Every one of them, and what they think', onTap: nationsSheet }),
      row(b, { title: 'Blocs', sub: () => { const n = me().blocs?.length || 0; return n ? `You are in ${n}` : 'You are in none'; }, onTap: blocsSheet }),
      row(b, { title: 'Trade agreements', sub: () => `${(G.S.deals || []).filter(d => d.a === G.me || d.b === G.me).length} of yours`, onTap: dealsSheet }),
      row(b, { title: 'United Nations', sub: () => `${(G.S.votes || []).filter(v => v.body === 'UN').length} on the floor`, onTap: unSheet }),
      row(b, { title: 'Sanctions', sub: () => `${(G.S.sanctions || []).filter(s => s.on === G.me).length} against you`, onTap: sanctionsSheet }),
      row(b, { title: 'Demands', sub: () => `${(G.S.demands || []).filter(d => d.to === G.me || d.from === G.me).length} involving you`, onTap: demandsSheet }),
      row(b, { title: 'Disputes', sub: 'Who claims what, and why it matters', onTap: () => disputesSheet() }),
      row(b, { title: 'Spies', sub: () => plural(Object.values(G.S.spies).filter(s => s.own === G.me).length, 'agent'), onTap: spiesSheet }),
      row(b, { title: 'Great projects', sub: 'Races that change the map', onTap: projectsSheet }),
      row(b, { title: 'Rankings and victory', sub: 'Who is ahead', onTap: rankingsSheet }),
      row(b, { title: 'News', sub: () => G.S.news.at(-1)?.text || 'Quiet', onTap: newsSheet }),
      row(b, { title: 'Chronicle', sub: 'The story so far', onTap: chronicleSheet })));
  });
}

function offerSheet(id) {
  const o = G.S.offers.find(x => x.id === id);
  if (!o) return;
  open({ id: 'offer:' + id, title: `${nname(o.from)}: ${o.kind}` }, (body, b) => {
    const lines = o.kind === 'peace' ? peaceLines(o.from, o.to, o.data) : [{ text: 'Neither side attacks the other' }];
    const costly = lines.filter(l => l.costly);
    const accept = () => { if (order('answerOffer', { id, yes: true }).ok) back(); };
    body.append(
      h('div', { html: flag(o.from, true) }),
      h('p', {}, `${nname(o.from)} offers ${o.kind === 'peace' ? 'peace' : 'a non-aggression pact'}.`),
      h('h3', {}, 'If you accept'), termList(lines),
      rows(
        row(b, { title: 'Accept', sub: () => whyNot('answerOffer', { id, yes: true }) || (costly.length ? 'You give something up. You will be asked again.' : 'Agree to this'), onTap: () => (costly.length && !whyNot('answerOffer', { id, yes: true }) ? confirmSheet('Give this up?', costly.map(l => l.text).join('. ') + '. This cannot be undone.', 'Accept', accept) : accept()) }),
        row(b, { title: 'Refuse', sub: () => whyNot('answerOffer', { id, yes: false }) || 'Turn it down', onTap: () => { if (order('answerOffer', { id, yes: false }, 'refuse').ok) back(); } }),
        row(b, { title: 'Their country page', onTap: () => countrySheet(o.from) })));
  });
}

const SORTS = [['near', 'Friends and foes first'], ['power', 'By power'], ['name', 'By name']];
function nationsSheet() {
  open({ id: 'nations', title: 'Countries', tall: true }, (body, b) => {
    let sort = 'near';
    const q = h('input', { type: 'search', placeholder: 'Search countries', 'aria-label': 'Search countries' });
    const rank = id => (id === G.me ? -1 : ({ 'At war': 0, Ally: 1, Rival: 2, Friend: 3, Pact: 4, Truce: 5, Warm: 6, Cold: 7 }[relWord(id)] ?? 8));
    let cache = null, at = 0;
    const items = () => {
      const now = performance.now(), s = q.value.trim().toLowerCase();
      if (cache && now - at < 2000 && cache.s === s && cache.sort === sort) return cache.list;
      at = now;
      const list = living().filter(id => !s || G.S.nat[id].name.toLowerCase().includes(s));
      const pow = id => G.S.nat[id].pow || 0;
      // once per country, not once per comparison
      const key = sort === 'near' ? new Map(list.map(id => [id, rank(id)])) : null;
      list.sort(sort === 'name' ? (x, y) => nname(x).localeCompare(nname(y)) : sort === 'power' ? (x, y) => pow(y) - pow(x) : (x, y) => key.get(x) - key.get(y) || pow(y) - pow(x));
      cache = { s, sort, list };
      return list;
    };
    let limit = 9; // what fits on screen; the rest arrives just after the sheet is up
    const list = h('div', { class: 'rows' });
    b.list(list, () => items().slice(0, limit), id => id, (get, cb) => {
      const id = get();
      return row(cb, { lead: flag(id), title: nname(id), sub: `${cap1(G.S.nat[id].tier || '')} power`, trail: id === G.me ? 'You' : relWord(id), onTap: () => countrySheet(id) });
    }, 'No country by that name.');
    q.addEventListener('input', () => b.run());
    // the rest of the rows arrive a slice at a time, and stop arriving once the sheet is closed
    const more = () => setTimeout(() => { if (limit >= 250 || list.closest('.out') || (limit > 9 && !list.isConnected)) return; limit += 25; b.run(); more(); }, 40);
    more();
    const sorter = row(b, { title: 'Order', trail: () => SORTS.find(s => s[0] === sort)[1], onTap: () => { sort = SORTS[(SORTS.findIndex(s => s[0] === sort) + 1) % SORTS.length][0]; b.run(); } });
    body.append(q, rows(sorter), list);
  });
}
