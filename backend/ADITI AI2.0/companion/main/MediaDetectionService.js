const { spawn } = require('child_process');
const { EventEmitter } = require('events');

// Persistent single-instance PowerShell GSMTC media worker (loads WinRT ONCE — zero spawn storm!)
const PS_MEDIA_WORKER = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
})[0]
function Await($task, $type) {
  $m = $asTaskGeneric.MakeGenericMethod($type)
  $t = $m.Invoke($null, @($task))
  $t.Wait(1500) | Out-Null
  return $t.Result
}
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq 'EXIT') { break }
  if (-not $mgr) { [Console]::Out.WriteLine('{"active":false}'); continue }
  $session = $mgr.GetCurrentSession()
  if (-not $session) { [Console]::Out.WriteLine('{"active":false}'); continue }
  $pb = $session.GetPlaybackInfo()
  $status = $pb.PlaybackStatus.ToString()
  $app = $session.SourceAppUserModelId
  $props = $null
  try { $props = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]) } catch {}
  $obj = @{
    active = $true
    status = $status
    app = [string]$app
    title = if ($props) { [string]$props.Title } else { '' }
    artist = if ($props) { [string]$props.Artist } else { '' }
  }
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress))
}
`;

class MediaDetectionService extends EventEmitter {
  constructor(settingsManager) {
    super();
    this.settings = settingsManager;
    this.timer = null;
    this.worker = null;
    this.awaiting = false;
    this.buf = '';
    this.last = { active: false, status: 'Stopped', app: '', title: '', artist: '', source: 'gsmtc' };
  }

  _spawnWorker() {
    if (process.platform !== 'win32' || this.worker) return;
    try {
      this.worker = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', PS_MEDIA_WORKER], {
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
            const data = JSON.parse(line);
            this._applyState({
              active: Boolean(data.active),
              status: data.status || 'Stopped',
              app: data.app || '',
              title: data.title || '',
              artist: data.artist || '',
              source: 'gsmtc'
            });
          } catch (e) {}
        }
      });
      this.worker.on('exit', () => { this.worker = null; this.awaiting = false; });
      this.worker.on('error', () => { this.worker = null; this.awaiting = false; });
    } catch (e) {
      this.worker = null;
    }
  }

  start(intervalMs = 8000) {
    if (this.timer) return;
    this._spawnWorker();
    this.timer = setInterval(() => this.poll(), intervalMs);
  }

  stop() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.worker) {
      try { this.worker.stdin.write('EXIT\n'); this.worker.kill(); } catch (e) {}
      this.worker = null;
    }
  }

  ingestExternalEvent(payload) {
    if (!payload) return;
    if (this.settings && !this.settings.get('privacy', 'browserIntegration')) return;
    const evt = (payload.event || '').toLowerCase();
    const status = evt === 'paused' ? 'Paused' : (evt === 'stopped' || evt === 'ended') ? 'Stopped' : 'Playing';
    this._applyState({
      active: status !== 'Stopped',
      status,
      app: payload.source || 'YouTube',
      title: payload.title || '',
      artist: payload.artist || '',
      source: 'bridge'
    });
  }

  _applyState(next) {
    const prev = this.last;
    this.last = next;
    const wasPlaying = prev.status === 'Playing';
    const isPlaying = next.status === 'Playing';
    if (!wasPlaying && isPlaying) {
      this.emit(prev.status === 'Paused' ? 'companion:media-resumed' : 'companion:media-started', { ...next });
    } else if (wasPlaying && next.status === 'Paused') {
      this.emit('companion:media-paused', { ...next });
    } else if ((wasPlaying || prev.status === 'Paused') && next.status === 'Stopped') {
      this.emit('companion:media-stopped', { ...next });
    } else if (isPlaying && next.title && next.title !== prev.title) {
      this.emit('companion:media-changed', { ...next });
    }
  }

  poll() {
    if (process.platform !== 'win32') return;
    if (this.settings && !this.settings.get('interaction', 'mediaAwareness')) return;
    if (this.settings && this.settings.get('performance', 'lowPowerMode')) return;
    if (!this.worker) this._spawnWorker();
    if (this.worker && !this.awaiting) {
      this.awaiting = true;
      try { this.worker.stdin.write('POLL\n'); } catch (e) { this.awaiting = false; }
    }
  }

  getState() { return { ...this.last }; }
}

module.exports = { MediaDetectionService };
