// Original line icons, 24x24, drawn with currentColor.
const P = {
  gold: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10h5M9.5 14h5"/>',
  food: '<path d="M12 21V8M12 8c0-3 2-5 4-5 0 3-1 5-4 5zM12 13c0-3-3-5-5-5 0 3 2 5 5 5zM12 17c0-3 3-5 5-5 0 3-2 5-5 5z"/>',
  steel: '<path d="M4 6h16v3h-6v6h6v3H4v-3h6V9H4z"/>',
  oil: '<path d="M12 3c3 4.5 6 7.7 6 11a6 6 0 0 1-12 0c0-3.300 3-6.500 6-11z"/>',
  manpower: '<circle cx="12" cy="7" r="3.5"/><path d="M5 21c0-5 3-8 7-8s7 3 7 8"/>',
  influence: '<path d="M6 21V4M6 4h11l-2.500 4L17 12H6"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  play: '<path d="M7 5l12 7-12 7z"/>',
  skip: '<path d="M5 6l8 6-8 6zM18 5v14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  war: '<path d="M4 4l11 11M13 17l4-4M15.500 15.500L20 20M20 4L9 15M7 13l4 4M8.500 15.500L4 20"/>',
  economy: '<path d="M4 20h16M6 20v-7M11 20V8M16 20v-10M4 8l6-4 4 3 6-4"/>',
  research: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M8 15h8"/>',
  world: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18"/>',
  nation: '<path d="M3 9l9-5 9 5zM5 10v8M10 10v8M14 10v8M19 10v8M3 20h18"/>',
  inbox: '<path d="M4 13l3-8h10l3 8v6H4zM4 13h5l1 2h4l1-2h5"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17l9 5 9-5"/>',
  target: '<circle cx="12" cy="12" r="6"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  minus: '<path d="M5 12h14"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
};
export const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[name]}</svg>`;
