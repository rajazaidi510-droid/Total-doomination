// S.pass = { id: { mode } }, S.passDef = [{ id, name, prov, links }]
export const LANES = [];
export const crosses = (d, a, b) => d.prov.includes(a) || d.prov.includes(b);
export const shutBetween = () => null;
export function passageOpen(S, nid, x) {
  return !(S.passDef || []).some(d => S.pass[d.id].mode === 'closed' && (Array.isArray(x) ? crosses(d, x[0], x[1]) : x === d.id));
}
