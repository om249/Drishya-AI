import { usePlatform } from '../services/platform'
import { PublicHeader } from './Landing'

const capabilities = [
  ['Nova voice interviews', 'nova_voice'], ['Nova video interviews', 'nova_video'],
  ['New local recordings', 'nova_recording'], ['Resume Builder', 'resume_builder'],
  ['Resume export', 'resume_export'], ['Institution registration', 'institution_registration'],
  ['Coding Arena', 'coding_arena'], ['AI recommendations', 'ai_recommendations'],
]

export default function PublicStatus({ theme, setTheme }) {
  const status = usePlatform()
  return <div className="public-page">
    <PublicHeader theme={theme} setTheme={setTheme} onHome={() => window.location.assign('/')} />
    <main className="public-shell page-content practice-page">
      <header className="practice-heading"><h1>Platform status</h1></header>
      {!status && <p role="status">Platform status is currently unavailable.</p>}
      {status && <section className="practice-panel practice-stack">
        <div className="practice-row"><h2>{status.maintenance ? 'Maintenance in progress' : 'No maintenance scheduled'}</h2>
          <span className="muted">Version {status.version}</span></div>
        <dl className="platform-metrics">
          {capabilities.map(([name, key]) => <div className="practice-inset" key={key}>
            <dt>{name}</dt><dd>{status.features[key] ? 'Enabled' : 'Temporarily unavailable'}</dd>
          </div>)}
        </dl>
        <p className="muted">Feature availability shows the operator’s settings. Individual providers or devices may be unavailable.</p>
      </section>}
      <div className="workspace-actions"><a className="secondary-btn" href="/">Back to Drishya</a></div>
    </main>
  </div>
}
