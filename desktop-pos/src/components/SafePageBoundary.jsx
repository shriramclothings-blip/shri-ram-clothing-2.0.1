import React from 'react';

/**
 * Page-level error boundary.
 * Catches render errors in any child page so the cashier sees a recoverable
 * message instead of a blank white screen.  The fault is also written to the
 * Electron desktop log for diagnosis.
 */
export default class SafePageBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    try {
      window.posDesktop?.writeLog?.('error', 'POS page render crashed', {
        message: error?.message || String(error),
        stack: String(info?.componentStack || '').slice(0, 2000),
      });
    } catch (_) {}
    console.error('[POS] page render crashed', error, info);
  }

  handleRetry = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      return (
        <div className="card" style={{ padding: 28, margin: 24, maxWidth: 540 }}>
          <h2 style={{ fontSize: 15, fontWeight: 800, marginBottom: 8, color: '#DC2626' }}>
            This screen hit an unexpected error
          </h2>
          <div style={{
            fontSize: 12.5, color: 'var(--text-secondary)',
            marginBottom: 16, fontFamily: 'Consolas, monospace',
            background: 'var(--bg-subtle)', padding: '8px 12px',
            borderRadius: 8, wordBreak: 'break-word',
          }}>
            {String(this.state.error?.message || this.state.error)}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-navy" onClick={this.handleRetry}>
              Retry This Screen
            </button>
            <button type="button" className="btn btn-outline" onClick={() => window.location.reload()}>
              Reload POS App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
