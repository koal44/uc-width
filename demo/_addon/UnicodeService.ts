export class UnicodeService {
  static extractShouldJoin(value: number): boolean {
    return (value & 1) !== 0;
  }

  static extractWidth(value: number) {
    return ((value >> 1) & 0x3) as 0 | 1 | 2;
  }

  static extractCharKind(value: number): number {
    return value >> 3;
  }

  static createPropertyValue(state: number, width: number, shouldJoin: boolean = false): number {
    return ((state & 0xffffff) << 3) | ((width & 3) << 1) | (shouldJoin ? 1 : 0);
  }
}
