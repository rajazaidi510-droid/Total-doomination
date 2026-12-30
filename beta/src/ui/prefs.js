import { h } from './dom.js';
import { open } from './sheets.js';
import { row, rows, choose } from './widgets.js';
import { play } from './feel.js';
import { settings, applySettings } from './app.js';

const flip = (b, key, title, sub) => row(b, { title, sub, trail: () => (settings[key] ? 'On' : 'Off'), onTap: () => { settings[key] = !settings[key]; applySettings(); b.run(); } });
const SIZES = [{ value: 0.9, title: 'Small' }, { value: 1, title: 'Normal' }, { value: 1.15, title: 'Large' }, { value: 1.3, title: 'Largest' }];
const VOLS = [{ value: 0.25, title: 'Quiet' }, { value: 0.6, title: 'Medium' }, { value: 1, title: 'Loud' }];
const nameOf = (list, v) => list.find(x => x.value === v)?.title || '';

export function settingsSheet() {
  open({ id: 'settings', title: 'Settings', tall: true }, (body, b) => {
    body.append(rows(
      row(b, { title: 'Text size', trail: () => nameOf(SIZES, settings.text), onTap: () => choose('Text size', SIZES, settings.text, v => { settings.text = v; applySettings(); }) }),
      flip(b, 'sound', 'Sound', 'Clicks and alerts'),
      row(b, { title: 'Volume', trail: () => nameOf(VOLS, settings.vol), onTap: () => choose('Volume', VOLS, settings.vol, v => { settings.vol = v; applySettings(); play('confirm'); }) }),
      flip(b, 'motion', 'Reduced motion', 'Panels appear without sliding'),
      flip(b, 'fx', 'Map effects', 'Moving markers and flashes'),
      flip(b, 'autosave', 'Autosave', 'Every 2 minutes. Pause and leaving always save.'),
      flip(b, 'pause', 'Pause on important events', 'Attacks, declarations, demands')));
  });
}

const HOW = [
  ['The world', 'Every country is run by someone with goals, friends and grudges. Tap the map to open a province, then its country.'],
  ['Time', 'Play and pause at the top. Tap the speed to go faster, hold it to choose. Skip runs until something happens. Time stops when the game is hidden.'],
  ['Troops', 'One unit stands for about a thousand soldiers, or a small group of machines.'],
  ['Your economy', 'Provinces make gold, food, steel, oil, manpower and influence every hour. Tap the resource bar to see where it goes. Build before you fight.'],
  ['War', 'Recruit in a province, then move or attack from it. The forecast shows your chance and what decides it. Wars tire your people and cost trade.'],
  ['Friends and enemies', 'Trade with anyone who will have you, join or found a bloc, and check what happens before a hostile act. The strong get away with more, but not with everything.'],
  ['Winning', 'Hold half the map or 40% of world wealth for a day, lead a bloc with half the world’s power, build the Meridian Project, or have the best score when time runs out.'],
  ['Keys', 'Space pauses. 1 to 5 set the speed. Escape closes a panel.'],
];
export function howToSheet() {
  open({ id: 'howto', title: 'How to play', tall: true }, body => {
    body.append(...HOW.flatMap(([t, x]) => [h('h3', {}, t), h('p', {}, x)]));
  });
}
