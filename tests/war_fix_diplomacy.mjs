const key = (a, b) => [a, b].sort().join('|');
export const rel = (S, a, b) => a === b ? 'self' : S.wars.includes(key(a, b)) ? 'war' : S.allies.includes(key(a, b)) ? 'ally' : 'neutral';
export function canPass(S, nid, pid) {
  const own = S.prov[pid].own;
  return own !== null && (own === nid || rel(S, nid, own) === 'ally');
}
export const isAlly = (S, a, b) => rel(S, a, b) === 'ally';
