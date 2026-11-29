import { AudioLines, Camera, MessageSquare } from 'lucide-react'
import { NovaMark } from '../common/Brand'

const modes = [
  { Icon: MessageSquare, label: 'Written', text: 'Read the question and write your answer at your own pace.' },
  { Icon: AudioLines, label: 'Voice', text: 'Hear the question and practice answering aloud. Review the transcript before submission.' },
  { Icon: Camera, label: 'Video', text: 'Practice with a live camera preview alongside Nova.' },
]

export default function ModulePreview({ onAction }) {
  return <div className="page-content practice-page">
    <header className="practice-heading"><h1>Meet Nova</h1><p>Practice for a role with an AI interviewer that adapts to your answers.</p></header>
    <section className="dashboard-nova">
      <div className="dashboard-nova-copy">
        <p className="eyebrow">Nova AI interviewer</p>
        <h2>Practice an interview your way</h2>
        <p>Bring a resume or job description for tailored questions, or choose your own topics and difficulty.</p>
        <div><button type="button" className="primary-btn" onClick={onAction}>Set up an interview</button></div>
      </div>
      <div className="dashboard-nova-art" aria-hidden="true"><div className="visual-grid" /><NovaMark size="large" /></div>
    </section>
    <section className="practice-panel practice-stack">
      <h2>Interview modes</h2>
      <div className="capabilities">
        {modes.map(({ Icon, label, text }) => <article key={label}><Icon size={21} aria-hidden="true" /><h3>{label}</h3><p>{text}</p></article>)}
      </div>
    </section>
  </div>
}
