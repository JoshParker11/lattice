import { Component, type ReactNode } from 'react'

/** Keeps a crash in one page from blanking the whole app; the shell and other pages stay usable. */
export default class Boundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null; key: string }> {
  state = { error: null as Error | null, key: this.props.resetKey }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  static getDerivedStateFromProps(props: { resetKey: string }, state: { key: string }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="card stack">
        <h2>This page hit a problem</h2>
        <p className="muted small">Your progress is safe. Try another page, or reload.</p>
        <pre className="prompt-md">{this.state.error.message}</pre>
        <div className="row">
          <button className="btn primary" onClick={() => window.location.reload()}>Reload</button>
          <a className="btn ghost" href="#/">Today</a>
        </div>
      </div>
    )
  }
}
