const { screen } = require('electron');
const { EventEmitter } = require('events');

class MultiMonitorManager extends EventEmitter {
  constructor() {
    super();
    this._onChange = () => {
      this.emit('display-changed', this.getSummary());
    };
  }

  start() {
    screen.on('display-added', this._onChange);
    screen.on('display-removed', this._onChange);
    screen.on('display-metrics-changed', this._onChange);
  }

  stop() {
    screen.removeListener('display-added', this._onChange);
    screen.removeListener('display-removed', this._onChange);
    screen.removeListener('display-metrics-changed', this._onChange);
  }

  getAllDisplays() {
    return screen.getAllDisplays();
  }

  getPrimary() {
    return screen.getPrimaryDisplay();
  }

  getCursorScreenPoint() {
    return screen.getCursorScreenPoint();
  }

  getVirtualBounds() {
    const displays = this.getAllDisplays();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const d of displays) {
      minX = Math.min(minX, d.bounds.x);
      minY = Math.min(minY, d.bounds.y);
      maxX = Math.max(maxX, d.bounds.x + d.bounds.width);
      maxY = Math.max(maxY, d.bounds.y + d.bounds.height);
    }
    return {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY
    };
  }

  getDisplayAt(x, y) {
    return screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) });
  }

  /**
   * Returns taskbar ground Y for the display containing (x, y).
   */
  getFloorY(x, y, winHeight) {
    const d = this.getDisplayAt(x, y);
    return d.workArea.y + d.workArea.height - winHeight;
  }

  /**
   * Clamp window coordinates safely inside either all monitors or just the primary monitor.
   */
  clampPosition(x, y, winWidth, winHeight, allowMultiMonitor = true) {
    if (!allowMultiMonitor) {
      const wa = this.getPrimary().workArea;
      return {
        x: Math.max(wa.x, Math.min(wa.x + wa.width - winWidth, Math.round(x))),
        y: Math.max(wa.y, Math.min(wa.y + wa.height - winHeight, Math.round(y)))
      };
    }

    const d = this.getDisplayAt(x + winWidth / 2, y + winHeight / 2);
    const vb = this.getVirtualBounds();
    const cx = Math.max(vb.x, Math.min(vb.x + vb.width - winWidth, Math.round(x)));
    // Allow slight bottom overhang (22%) so seated legs can rest flush RIGHT ON TOP of the taskbar!
    const seatOverhang = Math.round(winHeight * 0.22);
    const cy = Math.max(d.workArea.y - 12, Math.min(d.workArea.y + d.workArea.height - winHeight + seatOverhang, Math.round(y)));
    return { x: cx, y: cy, displayId: d.id };
  }

  getNamedPosition(name, winWidth, winHeight) {
    const primary = this.getPrimary();
    const wa = primary.workArea;
    const key = (name || '').toLowerCase();

    if (key.includes('left')) return { x: wa.x + 28, y: wa.y + wa.height - winHeight };
    if (key.includes('center') || key.includes('middle')) return { x: wa.x + Math.round((wa.width - winWidth) / 2), y: wa.y + wa.height - winHeight };
    if (key.includes('top_right')) return { x: wa.x + wa.width - winWidth - 28, y: wa.y + 24 };
    if (key.includes('top_left')) return { x: wa.x + 28, y: wa.y + 24 };
    // Default taskbar_right
    return { x: wa.x + wa.width - winWidth - 48, y: wa.y + wa.height - winHeight };
  }

  getSummary() {
    return this.getAllDisplays().map((d) => ({
      id: d.id,
      bounds: d.bounds,
      workArea: d.workArea,
      scaleFactor: d.scaleFactor,
      primary: d.id === this.getPrimary().id
    }));
  }
}

module.exports = { MultiMonitorManager };
