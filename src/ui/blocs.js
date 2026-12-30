// Blocs: join, leave, found, invite, put things to the members, and see them on the map.
import { h } from './dom.js';
import { open, back, toast } from './sheets.js';
import { btn, row, rows, choose, facts } from './widgets.js';
import { G, me, order, whyNot, showBloc } from './game.js';
import { nname, flag, living } from './common.js';
import { countrySheet } from './country.js';
import { voteRows } from './affairs.js';
import { hostile } from './dialogs.js';
import { cap1 } from './fmt.js';

const all = () => Object.keys(G.S.blocs || {});
const bloc = id => G.S.blocs[id];
const mine = id => !!bloc(id)?.members.includes(G.me);
const TYPES = [['defence', 'Defence', 'Members defend each other'], ['economic', 'Economic', 'Freer trade between members'], ['forum', 'Forum', 'Talk, vote, act together']];

export function blocsSheet() {
  open({ id: 'blocs', title: 'Blocs', tall: true }, (body, b) => {
    const list = h('div', { class: 'rows' });
    b.list(list, () => all().sort((x, y) => mine(y) - mine(x) || bloc(x).name.localeCompare(bloc(y).name)), id => id, (get, cb) => {
      const id = get();
      return row(cb, { title: () => bloc(id)?.name ?? 'Dissolved', sub: () => (bloc(id) ? `${cap1(bloc(id).type)}, ${bloc(id).members.length} members` : ''), trail: () => (mine(id) ? 'Member' : ''), onTap: () => blocSheet(id) });
    }, 'There are no blocs.');
    body.append(btn(b, 'Found a new bloc', { cls: 'primary', onTap: foundSheet }), list);
  });
}

export function blocSheet(id) {
  const first = bloc(id)?.name || 'Bloc';
  open({ id: 'bloc:' + id, title: () => bloc(id)?.name ?? first, tall: true }, (body, b) => {
    const host = h('div');
    b.list(host, () => [bloc(id) ? 'live' : 'gone'], k => k, (get, cb) => (get() === 'live' ? page(cb, id) : h('p', { class: 'empty' }, `${first} has broken up.`)));
    body.append(host);
  });
}

function page(b, id) {
  const x = () => bloc(id) || { members: [], rules: {} };
  const members = h('div', { class: 'rows' });
  b.list(members, () => x().members, m => m, (get, cb) => row(cb, { lead: flag(get()), title: nname(get()), trail: () => (x().lead === get() ? 'Leads' : ''), onTap: () => countrySheet(get()) }));
  return h('div', {},
    facts(b, [
      ['Kind', () => cap1(x().type || '')],
      ['Leader', () => nname(x().lead)],
      ['Members defend each other', () => (x().rules?.mutualDefence ? 'Yes' : 'No')],
      ['Free trade inside', () => (x().rules?.freeTrade ? 'Yes' : 'No')],
      ['Joint sanctions', () => (x().rules?.jointSanctions ? 'Yes' : 'No')],
      ['Votes pass by', () => cap1(x().rules?.vote || '')],
    ]),
    b.show(btn(b, 'Ask to join', { cls: 'primary', why: () => whyNot('joinBloc', { bloc: id }), onTap: () => order('joinBloc', { bloc: id }) }), () => !mine(id)),
    b.show(btn(b, 'Put something to the members', { cls: 'primary', onTap: () => proposeSheet(id) }), () => mine(id)),
    rows(row(b, { title: 'Show members on the map', onTap: () => showBloc(id) }),
      b.show(row(b, { title: 'Invite a country', onTap: () => inviteSheet(id) }), () => mine(id))),
    h('h3', {}, 'Open votes'), voteRows(b, v => v.body === id),
    h('h3', {}, 'Members'), members,
    b.show(h('div', { class: 'apart' }, rows(row(b, {
      title: 'Leave this bloc', sub: () => whyNot('leaveBloc', { bloc: id }) || 'Members will remember',
      onTap: () => (whyNot('leaveBloc', { bloc: id }) ? order('leaveBloc', { bloc: id }) : hostile('leaveBloc', { bloc: id }, `Leave ${x().name}`)),
    }))), () => mine(id)));
}

function inviteSheet(id) {
  open({ id: 'invite:' + id, title: 'Invite to ' + bloc(id).name, tall: true }, (body, b) => {
    const list = living().filter(n => n !== G.me && !bloc(id).members.includes(n) && !whyNot('inviteBloc', { bloc: id, nid: n }));
    body.append(list.length ? rows(list.map(n => row(b, { lead: flag(n), title: nname(n), onTap: () => order('inviteBloc', { bloc: id, nid: n }) }))) : h('p', { class: 'empty' }, 'Nobody can be invited right now.'));
  });
}

const KINDS = [['admit', 'Admit a country'], ['expel', 'Expel a member'], ['sanction', 'Sanction a country together'], ['war', 'Go to war together'], ['budget', 'Common budget'], ['freeTrade', 'Free trade inside']];
function proposeSheet(id) {
  open({ id: 'propose:' + id, title: 'Put to the vote', tall: true }, (body, b) => {
    body.append(rows(KINDS.map(([kind, title]) => row(b, {
      title,
      sub: () => (kind === 'budget' || kind === 'freeTrade' ? whyNot('proposeVote', { body: id, kind }) || 'Tap to call the vote' : 'Choose the country'),
      onTap: () => {
        if (!bloc(id)) return toast('That bloc has broken up.');
        if (kind === 'budget' || kind === 'freeTrade') return order('proposeVote', { body: id, kind });
        const m = bloc(id).members;
        const who = living().filter(n => n !== G.me && (kind === 'expel' ? m.includes(n) : !m.includes(n))).filter(on => !whyNot('proposeVote', { body: id, kind, on }));
        if (!who.length) return order('proposeVote', { body: id, kind, on: kind === 'expel' ? m.find(n => n !== G.me) : living().find(n => !m.includes(n)) });
        choose(title, who.map(n => ({ value: n, title: nname(n), lead: flag(n) })), null, on => order('proposeVote', { body: id, kind, on }));
      },
    }))));
  });
}

const COLOURS = [['#4f7fbf', 'Blue'], ['#3f8f6b', 'Green'], ['#a8602f', 'Rust'], ['#8b6bb1', 'Violet'], ['#c2a03c', 'Ochre'], ['#b0475a', 'Claret']];
function foundSheet() {
  open({ id: 'found', title: 'Found a bloc', tall: true }, (body, b) => {
    const cfg = { type: 'defence', color: COLOURS[0][0], vote: 'majority', openTo: 'invite' };
    const name = h('input', { type: 'text', maxlength: 40, placeholder: 'Name of the bloc', 'aria-label': 'Bloc name' });
    name.addEventListener('input', () => b.run());
    const args = () => ({
      name: name.value.trim(), type: cfg.type, color: cfg.color,
      rules: { mutualDefence: cfg.type === 'defence', freeTrade: cfg.type === 'economic', jointSanctions: cfg.type !== 'forum', openTo: cfg.openTo, vote: cfg.vote },
    });
    const pick = (title, key, opts) => row(b, {
      title, trail: () => opts.find(o => o[0] === cfg[key])[1],
      onTap: () => choose(title, opts.map(([value, t, sub]) => ({ value, title: t, sub })), cfg[key], v => { cfg[key] = v; b.run(); }),
    });
    body.append(h('label', { class: 'field' }, h('span', {}, 'Name'), name),
      rows(pick('Kind', 'type', TYPES), pick('Who may join', 'openTo', [['invite', 'By invitation'], ['region', 'Our region']]),
        pick('Votes pass by', 'vote', [['majority', 'Majority'], ['unanimous', 'Everyone agreeing']]), pick('Map colour', 'color', COLOURS)),
      btn(b, 'Found it', { cls: 'primary', why: () => (!args().name ? 'Give it a name first.' : whyNot('foundBloc', args())), onTap: () => { if (order('foundBloc', args()).ok) back(); } }));
  });
}
