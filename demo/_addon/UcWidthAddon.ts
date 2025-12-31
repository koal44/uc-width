import type { Terminal, ITerminalAddon } from '@xterm/xterm';
import { UcWidthProvider } from './UcWidthProvider.js';

export class UcWidthAddon implements ITerminalAddon {
  public activate(terminal: Terminal): void {
    terminal.unicode.register(new UcWidthProvider());
  }

  public dispose(): void { }
}
