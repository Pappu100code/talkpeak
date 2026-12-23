'use strict';

const { execFile, spawn } = require('node:child_process');

const NO_APP = { appName: '', title: '' };

function macFrontApp() {
  return new Promise((resolve) => {
    execFile('/bin/sh', ['-c', 'lsappinfo info -only name "$(lsappinfo front)"'], { timeout: 800 }, (err, stdout) => {
      if (err) return resolve(NO_APP);
      const match = /"(?:LSDisplayName|name)"\s*=\s*"([^"]*)"/i.exec(String(stdout));
      resolve({ appName: match ? match[1] : '', title: '' });
    });
  });
}

// "focus" answers 1 (a text box has focus), 0 (something that can't take text) or ? (can't tell)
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
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

$notText = @('Button', 'CheckBox', 'RadioButton', 'List', 'ListItem', 'Tree', 'TreeItem', 'Menu', 'MenuItem', 'MenuBar',
  'Tab', 'TabItem', 'Image', 'ToolBar', 'Hyperlink', 'Table', 'DataItem', 'Header', 'HeaderItem', 'Slider', 'ScrollBar')

function Get-FrontApp {
  $h = [TPWin]::GetForegroundWindow()
  $sb = New-Object System.Text.StringBuilder 512
  [void][TPWin]::GetWindowText($h, $sb, 512)
  $procId = 0
  [void][TPWin]::GetWindowThreadProcessId($h, [ref]$procId)
  $name = ''
  try { $name = (Get-Process -Id $procId).ProcessName } catch {}
  $title = $sb.ToString() -replace '[\\r\\n\\t]', ' '
  return "$name\`t$title"
}

function Get-TextFocus {
  try {
    $el = [System.Windows.Automation.AutomationElement]::FocusedElement
    if ($el -eq $null) { return '?' }
    $value = $null
    if ($el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$value)) {
      if ($value.Current.IsReadOnly) { return '0' }
      return '1'
    }
    $type = $el.Current.ControlType.ProgrammaticName -replace '^ControlType\\.', ''
    if ($type -eq 'Edit') { return '1' }
    if ($notText -contains $type) { return '0' }
    return '?'
  } catch {
    return '?'
  }
}

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  $parts = $line.Split(' ')
  if ($parts.Length -gt 1 -and $parts[1] -eq 'focus') { $answer = Get-TextFocus } else { $answer = Get-FrontApp }
  [Console]::Out.WriteLine("$($parts[0])\`t$answer")
  [Console]::Out.Flush()
}
`;

// one PowerShell kept alive, starting a new one per query takes about a second
class WindowsHelper {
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
        const [id, ...fields] = line.split('\t');
        const request = this.pending.get(id);
        if (request) {
          this.pending.delete(id);
          request.resolve(fields);
        }
      }
    });
    this.proc.on('exit', () => {
      for (const request of this.pending.values()) request.resolve([]);
      this.pending.clear();
      this.proc = null;
    });
  }

  ask(kind, timeoutMs) {
    return new Promise((resolve) => {
      try {
        this.ensure();
      } catch {
        resolve([]);
        return;
      }
      const id = String(++this.seq);
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve([]);
      }, timeoutMs);
      this.pending.set(id, { resolve: (fields) => { clearTimeout(timer); resolve(fields); } });
      this.proc.stdin.write(`${id} ${kind}\n`);
    });
  }

  async frontApp(timeoutMs = 1500) {
    const [appName = '', title = ''] = await this.ask('app', timeoutMs);
    return { appName, title };
  }

  async textFocus(timeoutMs = 600) {
    const [answer] = await this.ask('focus', timeoutMs);
    if (answer === '1') return true;
    if (answer === '0') return false;
    return null;
  }

  dispose() {
    if (this.proc) this.proc.kill();
  }
}

// X11 only, Wayland doesn't tell us the focused window
function linuxFrontApp() {
  return new Promise((resolve) => {
    execFile('xdotool', ['getactivewindow', 'getwindowclassname', 'getactivewindow', 'getwindowname'], { timeout: 800 }, (err, stdout) => {
      if (err) return resolve(NO_APP);
      const [appName = '', title = ''] = String(stdout).split('\n');
      resolve({ appName: appName.trim(), title: title.trim() });
    });
  });
}

let windows;
const helper = () => (windows ??= new WindowsHelper());

function getFrontApp() {
  if (process.platform === 'darwin') return macFrontApp();
  if (process.platform === 'win32') return helper().frontApp();
  if (process.platform === 'linux') return linuxFrontApp();
  return Promise.resolve(NO_APP);
}

// true: a text box has focus, false: definitely not, null: unknown (we type anyway)
function hasTextFocus() {
  if (process.platform === 'win32') return helper().textFocus();
  return Promise.resolve(null);
}

function warmUp() {
  if (process.platform === 'win32') helper().frontApp(5000);
}

function dispose() {
  windows?.dispose();
}

module.exports = { getFrontApp, hasTextFocus, warmUp, dispose };
