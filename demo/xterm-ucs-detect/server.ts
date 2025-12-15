/* eslint-disable no-restricted-properties */

import express from 'express';
import expressWs from 'express-ws';
import pty, { type IDisposable } from 'node-pty';

type Session = {
  term: pty.IPty;
  buf: string;
  bufDisp: IDisposable | null;
};

const isWindows = process.platform === 'win32';

function startServer() {
  const app = expressWs(express()).app;
  const sessions: Record<number, Session> = {};

  app.get('/terminals/shell', (_req, res) => {
    const shell = isWindows ? 'pwsh' : 'bash';
    res.json({ shell });
  });

  app.post('/terminals', (req, res) => {
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (typeof v === 'string') env[k] = v;
    }
    env.COLORTERM = 'truecolor';
    env.PYTHONUTF8 = '1';

    if (typeof req.query.cols !== 'string' || typeof req.query.rows !== 'string') {
      console.error({ req });
      throw new Error('Unexpected query args');
    }
    const cols = parseInt(req.query.cols);
    const rows = parseInt(req.query.rows);
    const banner = typeof req.query.banner === 'string' ? req.query.banner : '';

    const shell = isWindows ? 'powershell.exe' : 'bash';
    const noProfile = env.XTERM_NO_PROFILE === '1';

    const shellArgs: string[] = [];
    if (isWindows) {
      shellArgs.push('-NoLogo', '-NoExit');
      if (noProfile) shellArgs.push('-NoProfile');
      if (banner) shellArgs.push('-Command', banner);
    } else {
      const b = banner ? `${banner}\n` : '';
      const np = noProfile ? ' --noprofile --norc' : '';
      shellArgs.push('-c', `${b}exec bash${np} -i`);
    }

    const term = pty.spawn(shell, shellArgs, {
      name: 'xterm-256color',
      cols: Number.isNaN(cols) ? 80 : cols,
      rows: Number.isNaN(rows) ? 24 : rows,
      cwd: process.cwd(),
      env,
      encoding: 'utf8',
      useConpty: isWindows,
      useConptyDll: isWindows,
    });

    const pid = term.pid;
    console.log(`Created terminal with PID: ${pid}`);
    sessions[pid] = {
      term, buf: '',
      bufDisp: term.onData((d) => { sessions[pid].buf += d; }),
    };

    res.json({ pid: pid });
  });

  app.post('/terminals/:pid/size', (req, res) => {
    if (typeof req.query.cols !== 'string' || typeof req.query.rows !== 'string') {
      throw new Error('Missing cols/rows');
    }

    const pid =  parseInt(req.params.pid);
    const s = sessions[pid] as Session | undefined;
    if (!s) return void res.end();

    const cols = parseInt(req.query.cols);
    const rows = parseInt(req.query.rows);
    if (Number.isNaN(cols) || Number.isNaN(rows)) {
      throw new Error('Bad pid/cols/rows');
    }

    s.term.resize(cols, rows);
    res.end();
  });

  app.ws('/terminals/:pid', function(ws, req) {
    const pid = Number(req.params.pid);
    if (!Number.isInteger(pid)) throw new Error('Bad pid');

    const s = sessions[pid] as Session | undefined;
    if (!s) { ws.close(); return; }
    console.log(`Connected to terminal ${pid}`);

    s.bufDisp?.dispose();
    s.bufDisp = null;

    if (s.buf) ws.send(s.buf);
    s.buf = '';

    s.bufDisp = s.term.onData((d) => { try { ws.send(d); } catch { /*ignore*/ } });

    ws.on('message', function(msg) {
      const b = Buffer.isBuffer(msg) ? msg
        : Array.isArray(msg) ? Buffer.concat(msg)
        : Buffer.from(msg);
      s.term.write(b.toString('utf8'));
    });

    ws.on('close', function() {
      s.bufDisp?.dispose();
      s.term.kill();
      delete sessions[pid];
      console.log(`Closed terminal ${pid}`);
    });
  });

  const port = parseInt(process.env.PORT ?? '3000');
  const host = isWindows ? '127.0.0.1' : '0.0.0.0';

  console.log(`App listening to ${host}:${port}`);
  app.listen(port, host, 0);
}

startServer();
