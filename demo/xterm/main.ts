import { Terminal } from '@xterm/xterm';
import { ucWidth } from '../../src/uc-width';

const term = new Terminal({
  cols: 80,
  rows: 24,
  convertEol: true,
});

term.open(document.getElementById('terminal')!);

// Simple header
term.writeln('uc-width · xterm demo');
term.writeln('----------------------');
term.writeln('');

// Test utility
function showSample(str: string) {
  const expected = ucWidth(str);
  term.writeln(`"${str}"  (uc-width=${expected})`);
}

// A few initial samples
showSample('hello');
showSample('コンニチハ');
showSample('🙂👍🏽');
