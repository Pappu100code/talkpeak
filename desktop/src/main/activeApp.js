'use strict';

const { execFile, spawn } = require('node:child_process');

function macFrontApp() {
  return new Promise((resolve) => {
    execFile('/bin/sh', ['-c', 'lsappinfo info -only name "$(lsappinfo front)"'], { timeout: 800 }, (err, stdout) => {
      if (err) return resolve({ appName: '', title: '' });
      const match = /"(?:LSDisplayName|name)"\s*=\s*"([^"]*)"/i.exec(String(stdout));
      resolve({ appName: match ? match[1] : '', title: '' });
    });
  });
}

const WIN_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class TPWin {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
}
"@
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  $h = [TPWin]::GetForegroundWindow()
  $sb = New-Object System.Text.StringBuilder 512
  [void][TPWin]::GetWindowText($h, $sb, 512)
  $procId = 0
  [void][TPWin]::GetWindowThreadProcessId($h, [ref]$procId)
  $name = ''
  try { $name = (Get-Process -Id $procId).ProcessName } catch {}
  $title = $sb.ToString() -replace '[\\r\\n\\t]', ' '
  [Console]::Out.WriteLine("$line\`t$name\`t$title")
  [Console]::Out.Flush()
}
`;

// one PowerShell kept alive, starting a new one per query takes about a second
class WindowsFrontApp {
  constructor() {
    this.proc = null;
    this.pending = new Map();
    this.buffer = '';
    this.seq = 0;
  }

  ensure() {
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) return;
    const encoded = Buffer.from(WIN_SCRIPT, 'utf16le').toString('base64');
    this.proc = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      let idx;
      while ((idx = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, idx).replace(/\r$/, '');
        this.buffer = this.buffer.slice(idx + 1);
        const [id, appName = '', title = ''] = line.split('\t');
        const resolve = this.pending.get(id);
        if (resolve) {
          this.pending.delete(id);
          resolve({ appName, title });
        }
      }
    });
    this.proc.on('exit', () => {
      for (const resolve of this.pending.values()) resolve({ appName: '', title: '' });
      this.pending.clear();
      this.proc = null;
    });
  }

  query(timeoutMs = 1500) {
    return new Promise((resolve) => {
      try {
        this.ensure();
      } catch {
        resolve({ appName: '', title: '' });
        return;
      }
      const id = String(++this.seq);
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ appName: '', title: '' });
      }, timeoutMs);
      this.pending.set(id, (value) => { clearTimeout(timer); resolve(value); });
      this.proc.stdin.write(`${id}\n`);
    });
  }

  dispose() {
    if (this.proc) this.proc.kill();
  }
}

// X11 only, Wayland doesn't tell us the focused window
function linuxFrontApp() {
  return new Promise((resolve) => {
    execFile('xdotool', ['getactivewindow', 'getwindowclassname', 'getactivewindow', 'getwindowname'], { timeout: 800 }, (err, stdout) => {
      if (err) return resolve({ appName: '', title: '' });
      const [appName = '', title = ''] = String(stdout).split('\n');
      resolve({ appName: appName.trim(), title: title.trim() });
    });
  });
}

let windows;

function getFrontApp() {
  if (process.platform === 'darwin') return macFrontApp();
  if (process.platform === 'win32') {
    windows ??= new WindowsFrontApp();
    return windows.query();
  }
  if (process.platform === 'linux') return linuxFrontApp();
  return Promise.resolve({ appName: '', title: '' });
}

function warmUp() {
  if (process.platform === 'win32') {
    windows ??= new WindowsFrontApp();
    windows.query(5000);
  }
}

function dispose() {
  windows?.dispose();
}

module.exports = { getFrontApp, warmUp, dispose };
