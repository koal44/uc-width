export function hexToStr(n?: number[] | number): string {
  if (n === undefined) return 'undefined';
  if (Array.isArray(n)) {
    return `[${n.map((x) => hexToStr(x)).join(', ')}]`;
  }
  return `0x${n.toString(16).padStart(4, '0')}`;
}
