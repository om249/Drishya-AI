import { useState } from 'react'
import { ArrowUpRight, AudioLines, BookOpen, Camera, Code2, FileText, MessageSquare, Target } from 'lucide-react'
import { Brand, NovaMark } from './common/Brand'
import ThemeControl from './common/ThemeControl'

const modes = [
  { name: 'Written', Icon: MessageSquare, guide: 'Think through your answer in writing.' },
  { name: 'Voice', Icon: AudioLines, guide: 'Read the prompt aloud and practice answering by voice.' },
  { name: 'Video', Icon: Camera, guide: 'Practice in an interview room with your camera preview.' },
]
const capabilities = [
  { Icon: FileText, title: 'Resume intelligence', text: 'Compare the experience on your resume with a role and see where you can strengthen the evidence.' },
  { Icon: Code2, title: 'Coding and assessments', text: 'Practice technical problems, check your understanding with timed assessments, and review your approach.' },
  { Icon: BookOpen, title: 'Learning and career planning', text: 'Turn feedback into a roadmap and keep track of the roles you want to pursue.' },
]

export function PublicHeader({ theme, setTheme, onSignIn, onRegister, onHome }) {
  return <header className="public-header">
    <div className="public-shell public-header-inner">
      <Brand onClick={onHome} />
      {!onHome && <nav className="public-nav" aria-label="Main navigation"><a href="#nova">Meet Nova</a><a href="#toolkit">Explore tools</a><a href="#how-it-works">How it works</a></nav>}
      <div className="public-actions">
        <ThemeControl theme={theme} setTheme={setTheme} />
        {onSignIn && <button type="button" className="ghost-btn" onClick={onSignIn}>Sign in</button>}
        {onRegister && <button type="button" className="primary-btn" onClick={onRegister}>Create account</button>}
      </div>
    </div>
  </header>
}

export default function Landing({ theme, setTheme, onSignIn, onRegister }) {
  const [mode, setMode] = useState(0)
  return <div className="public-page" id="top">
    <a className="skip-link" href="#welcome">Skip to content</a>
    <PublicHeader theme={theme} setTheme={setTheme} onSignIn={onSignIn} onRegister={onRegister} />
    <main id="welcome" tabIndex={-1}>
      <section className="public-shell landing-hero">
        <div className="landing-copy">
          <p className="eyebrow"><span className="eyebrow-line" /> Interview and career practice</p>
          <h1>Make your next<br className="hero-break" /> interview count<span>.</span></h1>
          <p>Practice with Nova, learn from your answers, and build a preparation routine around the roles you want.</p>
          <div className="hero-actions">
            <button type="button" className="primary-btn" onClick={onRegister || onSignIn}>{onRegister ? 'Start practicing for free' : 'Sign in'}</button>
            <a className="ghost-btn" href="#nova">Meet Nova</a>
          </div>
        </div>
        <div className="landing-visual" id="nova">
          <div className="visual-grid" aria-hidden="true" />
          <div className="product-preview">
            <div className="product-preview-head">
              <span><NovaMark /> <strong>Nova</strong><small>Interview preview</small></span>
              <span className="preview-status"><i /> Practice</span>
            </div>
            <div className="preview-stage">
              <NovaMark size="large" />
              <span className="eyebrow">Example interview prompt</span>
              <p>How would you explain a technical decision to someone joining your team?</p>
            </div>
            <div className="preview-modes" role="group" aria-label="Explore interview modes">
              {modes.map(({ name, Icon }, index) => <button type="button" key={name} aria-pressed={index === mode} onClick={() => setMode(index)}><Icon size={16} aria-hidden="true" /><span>{name}</span></button>)}
            </div>
            <p className="preview-guide" aria-live="polite">{modes[mode].guide}</p>
          </div>
        </div>
      </section>

      <section className="public-shell landing-toolkit" id="toolkit">
        <div className="landing-section-heading"><span className="eyebrow">Your toolkit</span><h2>Prepare beyond the interview</h2></div>
        <div className="capabilities">
          {capabilities.map(({ Icon, title, text }) => <article key={title}><Icon size={22} aria-hidden="true" /><h3>{title}</h3><p>{text}</p></article>)}
        </div>
      </section>

      <section className="landing-method" id="how-it-works"><div className="public-shell method-inner">
        <div className="landing-section-heading"><Target size={24} aria-hidden="true" /><h2>How Drishya works</h2></div>
        <ol>
          <li><h3>Choose a role</h3><p>Set a target role, difficulty, and topics. Add a resume or job description for more context.</p></li>
          <li><h3>Practice with Nova</h3><p>Answer in writing, by voice, or with video. Review feedback on each question.</p></li>
          <li><h3>Plan your next step</h3><p>Use your results to prioritize skills, revisit a roadmap, or prepare for another role.</p></li>
        </ol>
      </div></section>

      <section className="public-shell landing-cta">
        <div><h2>Pick a role and take the first step.</h2><p>Drishya is free to use.</p></div>
        <button type="button" className="primary-btn" onClick={onRegister || onSignIn}>{onRegister ? 'Create your account' : 'Sign in'} <ArrowUpRight size={17} aria-hidden="true" /></button>
      </section>
    </main>
    <footer className="public-footer public-shell"><Brand /><span>Interview and career preparation</span><a href="/status">Platform status</a><a href="#top">Back to top</a></footer>
  </div>
}
