export const hasTransit = (S, a, b) => (S.transit || []).includes(a + '>' + b);
