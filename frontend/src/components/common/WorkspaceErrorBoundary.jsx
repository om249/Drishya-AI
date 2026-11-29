import { Component } from 'react'

export default class WorkspaceErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <section className="page-content practice-stack" role="alert">
      <h1>This page couldn’t load</h1>
      <p>Reload to get the latest version of the workspace.</p>
      <div><button type="button" className="primary-btn" onClick={() => window.location.reload()}>Reload workspace</button></div>
    </section>
  }
}
