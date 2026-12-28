const { powerMonitor } = require('electron');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');

// Persistent single-instance PowerShell Win32 probe (compiles WinInfo ONCE — ~0.1% CPU instead of 45%!)
const PS_PERSISTENT_WORKER = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public struct WRECT { public int Left; public int Top; public int Right; public int Bottom; }
public class WinInfo {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out WRECT rect);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr hWnd);
}
"@
$sb = New-Object System.Text.StringBuilder 512
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq 'EXIT') { break }
  $hwnd = [WinInfo]::GetForegroundWindow()
  if ($hwnd -eq [IntPtr]::Zero) { [Console]::Out.WriteLine('{"title":"","process":"","fullscreen":false}'); continue }
  $sb.Length = 0
  [void][WinInfo]::GetWindowText($hwnd, $sb, 512)
  $pidOut = 0
  [void][WinInfo]::GetWindowThreadProcessId($hwnd, [ref]$pidOut)
  $procName = ''
  try { $procName = (Get-Process -Id $pidOut -ErrorAction Stop).ProcessName } catch {}
  $rect = New-Object WRECT
  [void][WinInfo]::GetWindowRect($hwnd, [ref]$rect)
  $min = [WinInfo]::IsIconic($hwnd)
  $max = [WinInfo]::IsZoomed($hwnd)
  $scr = [System.Windows.Forms.Screen]::FromHandle($hwnd).Bounds
  $isFull = ($rect.Left -le $scr.Left -and $rect.Top -le $scr.Top -and $rect.Right -ge $scr.Right -and $rect.Bottom -ge $scr.Bottom -and $procName -ne 'explorer' -and $procName -ne 'ApplicationFrameHost')
  $obj = @{
    title = $sb.ToString()
    process = $procName
    rect = @{ x=$rect.Left; y=$rect.Top; w=($rect.Right-$rect.Left); h=($rect.Bottom-$rect.Top) }
    minimized = $min
    maximized = $max
    fullscreen = $isFull
  }
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress))
}
`;

function classifyCategory(processName, title) {
  const p = (processName || '').toLowerCase();
  const t = (title || '').toLowerCase();
  if (/(youtube|netflix|prime video|twitch)/.test(t) || p.includes('vlc')) return 'video';
  if (p.includes('spotify') || /(spotify|youtube music|soundcloud)/.test(t)) return 'music';
  if (/(code|cursor|pycharm|webstorm|intellij|rider|devenv|sublime|neovim|nvim|wt|windowsterminal|powershell|cmd)/.test(p)) return 'coding';
  if (/(steam|valorant|fortnite|minecraft|elden|cyberpunk|cs2|gta|roblox|dota)/.test(p)) return 'gaming';
  if (/(discord|whatsapp|telegram|slack|teams)/.test(p)) return 'chat';
  if (/(chrome|msedge|firefox|brave|opera)/.test(p)) return 'browser';
  return 'general';
}

class DesktopAwarenessService extends EventEmitter {
  constructor(settingsManager) {
    super();
    this.settings = settingsManager;
    this.timer = null;
    this.worker = null;
    this.awaiting = false;
    this.buf = '';
    this.lastState = {
      title: '', process: '', category: 'general',
      fullscreen: false, minimized: false, maximized: false,
      idleSeconds: 0, locked: false, rect: null
    };
  }

  _spawnWorker() {
    if (process.platform !== 'win32' || this.worker) return;
    try {
      this.worker = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', PS_PERSISTENT_WORKER], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'ignore']
      });
      this.worker.stdout.on('data', (chunk) => {
        this.buf += chunk.toString('utf8');
        const lines = this.buf.split(/\r?\n/);
        this.buf = lines.pop() || '';
        for (const raw of lines) {
          this.awaiting = false;
          const line = raw.trim();
          if (!line.startsWith('{')) continue;
          try {
            const info = JSON.parse(line);
            this._applyInfo(info);
          } catch (e) {}
        }
      });
      this.worker.on('exit', () => {
        this.worker = null;
        this.awaiting = false;
      });
      this.worker.on('error', () => {
        this.worker = null;
        this.awaiting = false;
      });
    } catch (e) {
      this.worker = null;
    }
  }

  _applyInfo(info) {
    const category = classifyCategory(info.process, info.title);
    const switched = info.process !== this.lastState.process || info.title !== this.lastState.title;
    const fullChanged = Boolean(info.fullscreen) !== this.lastState.fullscreen;
    if (!switched && !fullChanged) return;

    this.lastState = {
      ...this.lastState,
      title: info.title || '',
      process: info.process || '',
      category,
      fullscreen: Boolean(info.fullscreen),
      minimized: Boolean(info.minimized),
      maximized: Boolean(info.maximized),
      rect: info.rect || null
    };
    if (switched) this.emit('app-switched', { ...this.lastState });
    if (fullChanged) this.emit('fullscreen-changed', this.lastState.fullscreen);
    this.emit('update', { ...this.lastState });
  }

  start(intervalMs = 6000) {
    if (this.timer) return;
    if (powerMonitor) {
      powerMonitor.on('lock-screen', this._onLock);
      powerMonitor.on('unlock-screen', this._onUnlock);
    }
    this._spawnWorker();
    this.timer = setInterval(() => this.poll(), intervalMs);
  }

  stop() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.worker) {
      try { this.worker.stdin.write('EXIT\n'); this.worker.kill(); } catch (e) {}
      this.worker = null;
    }
    if (powerMonitor) {
      powerMonitor.removeListener('lock-screen', this._onLock);
      powerMonitor.removeListener('unlock-screen', this._onUnlock);
    }
  }

  _onLock = () => {
    this.lastState.locked = true;
    this.emit('lock-changed', true);
    this.emit('update', { ...this.lastState });
  };

  _onUnlock = () => {
    this.lastState.locked = false;
    this.emit('lock-changed', false);
    this.emit('update', { ...this.lastState });
  };

  poll() {
    if (this.lastState.locked) return;
    if (this.settings && !this.settings.get('privacy', 'windowAwareness')) return;
    if (this.settings && this.settings.get('performance', 'lowPowerMode')) return;

    const idleSeconds = powerMonitor ? powerMonitor.getSystemIdleTime() : 0;
    const prevIdle = this.lastState.idleSeconds;
    this.lastState.idleSeconds = idleSeconds;
    if ((prevIdle < 60 && idleSeconds >= 60) || (prevIdle >= 60 && idleSeconds < 60)) {
      this.emit('idle-changed', { idleSeconds, isIdle: idleSeconds >= 60 });
    }

    if (process.platform !== 'win32') return;
    if (!this.worker) this._spawnWorker();
    if (this.worker && !this.awaiting) {
      this.awaiting = true;
      try { this.worker.stdin.write('POLL\n'); } catch (e) { this.awaiting = false; }
    }
  }

  getState() { return { ...this.lastState }; }
}

module.exports = { DesktopAwarenessService };
