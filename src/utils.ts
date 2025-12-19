export function hexToStr(n?: number[] | number, prefix = '0x'): string {
  if (n === undefined) return 'undefined';
  if (Array.isArray(n)) {
    return `[${n.map((x) => hexToStr(x)).join(', ')}]`;
  }
  return `${prefix}${n.toString(16).padStart(4, '0')}`;
}
