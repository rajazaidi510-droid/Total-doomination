// Smallest change between two plain JSON values, and how to apply it. Applying never edits an old object:
// every object on a changed path is new, so caches keyed on objects notice by themselves.
// [0, value] replace, [1, {key: patch}, gone] object, [2, drop, {index: patch}, added] array (drop from the front)
const isObj = v => v !== null && typeof v === 'object';

export function diff(a, b) {
  if (a === b) return undefined;
  if (!isObj(a) || !isObj(b) || Array.isArray(a) !== Array.isArray(b)) return [0, b];
  if (Array.isArray(a)) return diffList(a, b);
  const set = {}, gone = [];
  let n = 0;
  for (const k in b) {
    if (b[k] === undefined) continue;
    const p = Object.hasOwn(a, k) ? diff(a[k], b[k]) : [0, b[k]];
    if (p) { set[k] = p; n++; }
  }
  for (const k in a) if (b[k] === undefined) gone.push(k);
  return n || gone.length ? [1, set, gone] : undefined;
}

const sameItem = (x, y) => (isObj(x) && isObj(y) ? (x.id !== undefined ? x.id === y.id : x.t === y.t && x.text === y.text) : x === y);
function diffList(a, b) {
  // logs grow at the end and are trimmed at the front
  let drop = 0;
  if (b.length && isObj(b[0])) { const i = a.findIndex(x => sameItem(x, b[0])); if (i > 0) drop = i; }
  const keep = Math.min(a.length - drop, b.length), set = {};
  let n = 0;
  for (let i = 0; i < keep; i++) { const p = diff(a[i + drop], b[i]); if (p) { set[i] = p; n++; } }
  return n || drop || a.length !== b.length ? [2, drop, set, b.slice(keep), keep] : undefined;
}

export function apply(a, p) {
  if (!p) return a;
  if (p[0] === 0) return p[1];
  if (p[0] === 1) {
    const out = { ...a };
    for (const k in p[1]) out[k] = apply(a[k], p[1][k]);
    for (const k of p[2]) delete out[k];
    return out;
  }
  const out = a.slice(p[1], p[1] + p[4]);
  for (const i in p[2]) out[i] = apply(out[i], p[2][i]);
  return out.concat(p[3]);
}
