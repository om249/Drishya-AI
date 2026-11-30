import { safeLink } from './resumeBuilderDocument'
import './resume-paper.css'

const joined = (...fields) => fields.filter(Boolean).join(' · ')

export default function ResumeBuilderPreview({ content, paperRef }) {
  const { contact, sections, formatting } = content
  const styles = {
    '--paper-font-size': formatting.font_size + 'pt', '--paper-line-height': formatting.line_height,
    '--paper-margin': formatting.margin + 'in',
  }
  return <article className="resume-paper" ref={paperRef} data-template={formatting.template}
    data-size={formatting.paper} style={styles} aria-label="Resume preview">
    <header>
      {contact.name && <h2>{contact.name}</h2>}
      {contact.headline && <p className="paper-headline">{contact.headline}</p>}
      <p>{joined(contact.email, contact.phone, contact.location)}</p>
      {contact.links.length > 0 && <div className="paper-links">
        {contact.links.map((link, index) => {
          const url = safeLink(link.url)
          return url ? <a key={index} href={url} target="_blank" rel="noreferrer">{link.label || link.url}</a> : null
        })}
      </div>}
    </header>
    {sections.filter((section) => !section.hidden && section.entries.some((entry) =>
      entry.title || entry.organization || entry.dates || entry.location || entry.text || entry.bullets.some(Boolean),
    )).map((section) => <section key={section.id}>
      <h3>{section.title}</h3>
      {section.entries.map((entry, index) => <div className="paper-entry" key={index}>
        {(entry.title || entry.organization) && <h4>{joined(entry.title, entry.organization)}</h4>}
        {(entry.dates || entry.location) && <p className="paper-meta">{joined(entry.dates, entry.location)}</p>}
        {entry.text && <p>{entry.text}</p>}
        {entry.bullets.some(Boolean) && <ul>{entry.bullets.filter(Boolean).map((bullet, item) => <li key={item}>{bullet}</li>)}</ul>}
      </div>)}
    </section>)}
  </article>
}
