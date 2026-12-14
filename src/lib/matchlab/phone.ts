export function normalizePhone(raw: string): string {
  let p = String(raw || '').replace(/\s+/g, '').trim();
  if (p.startsWith('+')) p = p.slice(1);
  if (p.startsWith('254')) p = '0' + p.slice(3);
  if (p.length === 9 && (p.startsWith('7') || p.startsWith('1'))) p = '0' + p;
  return p;
}

export function altPhone(raw: string): string {
  const p = normalizePhone(raw);
  return p.startsWith('0') ? '254' + p.slice(1) : p;
}