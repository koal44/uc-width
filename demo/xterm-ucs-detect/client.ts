import { Terminal } from '@xterm/xterm';
import { AttachAddon } from '@xterm/addon-attach';
import { FitAddon } from '@xterm/addon-fit';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { UnicodeGraphemesAddon } from '../../vendor/addon-unicode-graphemes/src/UnicodeGraphemesAddon.js';
import { UcWidthAddon } from '../xterm/addon/UcWidthAddon.js';
import '@xterm/xterm/css/xterm.css';

type UcVersion = '6' | '11' | '15-graphemes' | '17';
type Shell = 'bash' | 'pwsh';
const isShell = (s: unknown): s is Shell => s === 'bash' || s === 'pwsh';

let _ucVer: UcVersion = '6';
let _shell: Shell = 'bash';
let _ucsWithLang = false;

let _ucsPromptStep = 0;
const shortUcVer = (ver: UcVersion): string => ver === '15-graphemes' ? '15g' : ver;
const getUcsInputs = () => ({ software: 'xterm.js', version: `5.5.0+UC${shortUcVer(_ucVer)}` });

const isWindows = /Win/.test(navigator.platform);

const terminalContainer = document.getElementById('terminal-container');
if (!terminalContainer) throw new Error('Terminal container not found');
await initTerminal(terminalContainer);

async function initTerminal(container: HTMLElement): Promise<void> {
  // wipe
  container.replaceChildren();

  const term = new Terminal({
    allowProposedApi: true,
    windowsPty: isWindows ? { backend: 'conpty', buildNumber: 22621 } : undefined,
    fontFamily: [
      '"Fira Code"',
      '"Cascadia Mono"',
      'Consolas',
      'monospace',
      '"Noto Sans Mono"',
      '"Powerline Extra Symbols"',
    ].join(', '),
    fontSize: 14,
  });

  // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
  (window as any).term = term;

  term.open(container);
  term.focus();

  const fit = new FitAddon();

  term.loadAddon(fit);
  term.loadAddon(new Unicode11Addon());
  term.loadAddon(new UnicodeGraphemesAddon());
  term.loadAddon(new UcWidthAddon());

  term.unicode.activeVersion = _ucVer;

  // resize => fit
  const ro = new ResizeObserver(() => fit.fit());
  ro.observe(container);

  // fit before spawning PTY so term.cols/rows match the backend session
  fit.fit();

  const { socket, pid } = await connectToServer(term);
  if (!socket || !pid) throw new Error('Failed to start terminal backend');

  initDom(term, socket, fit);

  // backend resizing
  term.onResize(({ cols, rows }) => {
    if (!pid) return;
    void fetch(`/terminals/${pid}/size?cols=${cols}&rows=${rows}`, { method: 'POST' });
  });
}

async function connectToServer(term: Terminal): Promise<{ socket: WebSocket | undefined; pid: number | undefined; }> {
  try {
    // get shell
    let res = await fetch('/terminals/shell');
    if (!res.ok) throw new Error(`GET /terminals/shell failed: ${res.status} ${res.statusText}`);
    const { shell } = await res.json() as { shell: unknown; };
    if (!isShell(shell)) throw new Error('Bad shell from /terminals/shell');
    _shell = shell;

    // send banner, cols, rows and get pid
    res = await fetch(
      `/terminals?cols=${term.cols}&rows=${term.rows}&banner=${encodeURIComponent(makeBanner())}`,
      { method: 'POST' },
    );
    if (!res.ok) throw new Error(`POST /terminals failed: ${res.status} ${res.statusText}`);

    const { pid } = await res.json() as { pid: unknown; };
    if (typeof pid !== 'number' || !Number.isInteger(pid)) throw new Error('Bad pid from /terminals');

    const protocol = location.protocol === 'https:' ? 'wss://' : 'ws://';
    const { hostname, port } = location;
    const socketUrl = `${protocol}${hostname}${port ? `:${port}` : ''}/terminals/${pid}`;

    const socket = new WebSocket(socketUrl);
    socket.addEventListener('open', () => {
      term.loadAddon(new AttachAddon(socket));
    });
    socket.addEventListener('close', () => { term.writeln('\r\n[disconnected]'); });
    socket.addEventListener('error', () => { term.writeln('\r\n[connection error]'); });

    return { socket, pid };
  } catch (e) {
    term.writeln(`\r\n[start error] ${(e as Error).message}`);
    return { socket: undefined, pid: undefined };
  }
}

function initDom(term: Terminal, socket: WebSocket, fit: FitAddon): void {
  const unicodeSelect = document.getElementById('unicode-select') as HTMLSelectElement | null;
  if (!unicodeSelect) throw new Error('Unicode select not found');
  unicodeSelect.value = _ucVer;

  unicodeSelect.addEventListener('change', () => {
    _ucVer = unicodeSelect.value as UcVersion;
    term.unicode.activeVersion = _ucVer;

    if (socket.readyState === WebSocket.OPEN) {
      const msg = `[uc-width] unicode version changed to ${_ucVer}`;
      socket.send(`${_shell === 'pwsh' ? `Write-Output "${msg}"` : `echo "${msg}"`}\r`);
    } else {
      return term.writeln('\r\n[unicode change] backend not connected yet');
    }
  });

  const runButton = document.getElementById('run-ucs-detect') as HTMLButtonElement | null;
  if (!runButton) throw new Error('Run ucs-detect button not found');

  runButton.addEventListener('click', () => {
    if (socket.readyState !== WebSocket.OPEN) {
      return term.writeln('\r\n[run ucs-detect] backend not connected yet');
    }

    const minRows = 24;
    for (let size = 14; size >= 10; size--) {
      term.options.fontSize = size;
      fit.fit();
      if (term.rows >= minRows) break;
    }
    if (term.rows < minRows) {
      term.writeln(`\r\n\x1b[31m[ucs-detect] terminal is too short (${term.rows} < ${minRows}). Resize and try again.\x1b[0m`);
      return;
    }

    _ucsPromptStep = 0;
    const yamlFile = `ucs-xterm-uc${shortUcVer(_ucVer)}.yaml`;
    const yamlPath = `demo/xterm-ucs-detect/results/${yamlFile}`;
    const langArg = _ucsWithLang ? '' : ' --no-languages-test';
    const ucs = `ucs-detect --no-terminal-test${langArg} --save-yaml ${yamlPath}`;
    const windowsCmd = [
      'if (Test-Path .\\.venv\\Scripts\\Activate.ps1) { . .\\.venv\\Scripts\\Activate.ps1 }',
      ucs,
    ].join('; ');
    const unixCmd = [
      '[ -f .venv/bin/activate ] && . .venv/bin/activate',
      ucs,
    ].join('; ');

    socket.send(`${_shell === 'pwsh' ? windowsCmd : unixCmd}\r`);
  });

  // Automate the two ucs-detect prompts (software + version).
  socket.addEventListener('message', (ev) => {
    if (_ucsPromptStep >= 2) return;
    if (typeof ev.data !== 'string') {
      throw new Error('[socket msg] Unexpected non-string message from backend');
    }

    const text = ev.data;

    if (_ucsPromptStep === 0 && text.includes('Enter "Terminal Software"')) {
      socket.send(`${getUcsInputs().software}\r`);
      _ucsPromptStep = 1;
    } else if (_ucsPromptStep === 1 && text.includes('Enter "Software Version"')) {
      socket.send(`${getUcsInputs().version}\r`);
      _ucsPromptStep = 2;
    }
  });

  const langCheckbox = document.getElementById('languages-checkbox') as HTMLInputElement | null;
  if (!langCheckbox) throw new Error('Languages checkbox not found');
  langCheckbox.checked = _ucsWithLang;
  langCheckbox.addEventListener('change', () => {
    _ucsWithLang = langCheckbox.checked;
  });
}

function makeBanner(): string {
  const lines = [
    'ucs-detect demo',
    '----------------------------------------',
    '',
    'Setup:',
    '  1) Install Python 3.x',
    '  2) Create venv: python -m venv .venv',
    _shell === 'pwsh' ? '  3) Activate: . .\\.venv\\Scripts\\Activate.ps1' : '  3) Activate: . .venv/bin/activate',
    '  4) Install: pip install -U ucs-detect',
    '',
    'Run:',
    '  click [Run ucs-detect]',
    '  or type: ucs-detect --no-terminal-test [--no-languages-test]',
    '',
    'Perf:',
    '  - Windows + Languages: ~30–60 min.',
    '  - Linux: often much faster (~120x).',
    '',
    'https://github.com/jquast/ucs-detect',
    '',
    '----------------------------------------',
    '',
  ];

  if (_shell === 'pwsh') { // Powershell
    return lines.map((s) => `'${s.replace(/'/g, "''")}'`).join('; ');
  } else { // bash
    return `cat << 'EOF'\n${lines.join('\n')}\nEOF`;
  }
}
