import { useState } from 'react'
import { ErrorMessage } from '../common/Feedback'
import { post, useAction } from '../practice/practiceApi'
import { safeLink } from './resumeBuilderDocument'

const templates = [
  ['classic', 'ATS Classic'], ['modern', 'Modern Professional'], ['executive', 'Executive'],
  ['minimalist', 'Minimalist'], ['technical', 'Technical'], ['contemporary', 'Contemporary'],
]
const kinds = {
  summary: 'Summary', objective: 'Objective', education: 'Education', experience: 'Experience',
  internships: 'Internships', projects: 'Projects', 'technical-skills': 'Technical Skills',
  'additional-skills': 'Additional Skills', certifications: 'Certifications', achievements: 'Achievements',
  custom: 'Additional Information',
}
const blankEntry = () => ({ title: '', organization: '', dates: '', location: '', text: '', bullets: [] })
const contactFields = [['name', 'Full name'], ['headline', 'Headline'], ['email', 'Email'], ['phone', 'Phone'], ['location', 'Location']]
const entryFields = [['title', 'Title'], ['organization', 'Organization'], ['dates', 'Dates'], ['location', 'Location']]

function ShortField({ label, value, update, maxLength = 240, required = false }) {
  return <label className="field-label">{label}<input className="field-input" value={value} required={required} maxLength={maxLength}
    onChange={(event) => update(event.target.value)} /></label>
}

function WritingAssistant({ path, source, update }) {
  const [intent, setIntent] = useState('clarity')
  const [suggestion, setSuggestion] = useState(null)
  const action = useAction()
  const canSuggest = source.trim().length >= 12 && source.trim().length <= 900

  return <details className="builder-writing">
    <summary>Nova writing suggestions</summary>
    <p className="muted">Nova receives this description when you request an edit. Review its wording and verify all facts before applying.</p>
    <div className="workspace-actions">
      <label className="field-label">Writing goal<select className="field-input" value={intent} onChange={(event) => setIntent(event.target.value)}>
        <option value="clarity">Improve clarity</option><option value="concise">Shorten the wording</option><option value="active">Use active phrasing</option>
      </select></label>
      <button className="secondary-btn" type="button" disabled={!canSuggest || action.busy} onClick={() => action.run(async () => {
        const result = await post(path + '/writing', { text: source, intent })
        setSuggestion({ source, text: result.suggestion })
      })}>{suggestion ? 'Regenerate' : 'Suggest edit'}</button>
    </div>
    {!canSuggest && <p className="muted">Enter 12 to 900 characters in the description to get a suggestion.</p>}
    {action.error && <ErrorMessage message={action.error} />}
    {suggestion && <>
      <label className="field-label">Review or edit the suggestion<textarea className="field-input" maxLength={2400} rows={3}
        value={suggestion.text} onChange={(event) => setSuggestion({ ...suggestion, text: event.target.value })} /></label>
      {suggestion.source !== source && <p className="muted">The original has changed. Generate a new suggestion before applying.</p>}
      <div className="workspace-actions">
        <button className="primary-btn" type="button" disabled={suggestion.source !== source || !suggestion.text.trim()}
          onClick={() => { update(suggestion.text); setSuggestion(null) }}>Apply reviewed wording</button>
        <button className="secondary-btn" type="button" onClick={() => setSuggestion(null)}>Reject</button>
      </div>
    </>}
  </details>
}

export default function ResumeContentEditor({ content, change, path }) {
  const [kind, setKind] = useState('custom')
  const [dragged, setDragged] = useState(null)
  const { contact, formatting, sections } = content
  const updateContact = (key, value) => change({ ...content, contact: { ...contact, [key]: value } })
  const updateFormat = (key, value) => change({ ...content, formatting: { ...formatting, [key]: value } })
  const updateSection = (id, update) => change({ ...content, sections: sections.map((section) => section.id === id ? { ...section, ...update } : section) })
  const updateEntry = (section, index, fields) => updateSection(section.id, {
    entries: section.entries.map((entry, position) => position === index ? { ...entry, ...fields } : entry),
  })

  function reorder(from, to) {
    if (from === to || from < 0 || to < 0 || to >= sections.length) return
    const sorted = [...sections]
    sorted.splice(to, 0, sorted.splice(from, 1)[0])
    change({ ...content, sections: sorted })
  }

  return <>
    <details className="practice-panel builder-details" open>
      <summary>Contact information</summary>
      <div className="practice-form">
        {contactFields.map(([key, label]) => <ShortField key={key} label={label} value={contact[key]}
          update={(value) => updateContact(key, value)} />)}
      </div>
      {contact.links.map((link, index) => <div key={index} className="practice-form builder-link">
        <ShortField label={'Link ' + (index + 1) + ' label'} value={link.label}
          update={(label) => updateContact('links', contact.links.map((item, position) => position === index ? { ...item, label } : item))} />
        <ShortField label={'Link ' + (index + 1) + ' URL'} maxLength={400} value={link.url}
          update={(url) => updateContact('links', contact.links.map((item, position) => position === index ? { ...item, url } : item))} />
        {!!link.url && !safeLink(link.url) && <p className="muted span-all">Enter the complete link, starting with https:// or http://.</p>}
        <button className="secondary-btn" type="button" onClick={() => updateContact('links', contact.links.filter((_, position) => position !== index))}>Remove link</button>
      </div>)}
      <button className="secondary-btn" type="button" disabled={contact.links.length >= 8}
        onClick={() => updateContact('links', [...contact.links, { label: '', url: '' }])}>Add link</button>
    </details>
    <details className="practice-panel builder-details">
      <summary>Template and formatting</summary>
      <div className="practice-form">
        <label className="field-label">Template<select className="field-input" value={formatting.template} onChange={(event) => updateFormat('template', event.target.value)}>
          {templates.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label className="field-label">Paper size<select className="field-input" value={formatting.paper} onChange={(event) => updateFormat('paper', event.target.value)}>
          <option>A4</option><option>Letter</option>
        </select></label>
        {[
          ['font_size', 'Text size (pt)', 9, 14, 0.5],
          ['line_height', 'Line spacing', 1.05, 1.8, 0.05],
          ['margin', 'Page margin (in)', 0.45, 1.1, 0.05],
        ].map(([key, label, min, max, step]) => <label key={key} className="field-label">{label} · {formatting[key]}
          <input type="range" min={min} max={max} step={step} value={formatting[key]} onChange={(event) => updateFormat(key, Number(event.target.value))} />
        </label>)}
      </div>
    </details>
    {sections.map((section, index) => <details className="practice-panel builder-details" open={index === 0 ? true : undefined}
      key={section.id} onDragOver={(event) => { if (dragged !== null) event.preventDefault() }} onDrop={(event) => {
        if (dragged !== null) { event.preventDefault(); reorder(dragged, index); setDragged(null) }
      }}>
      <summary draggable onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', section.id)
        event.dataTransfer.effectAllowed = 'move'
        setDragged(index)
      }} onDragEnd={() => setDragged(null)}>{section.title || 'Untitled section'}{section.hidden && ' (hidden)'}</summary>
      <ShortField label="Section name" maxLength={120} value={section.title} update={(title) => updateSection(section.id, { title })} />
      <div className="workspace-actions">
        <button className="secondary-btn" type="button" disabled={index === 0} onClick={() => reorder(index, index - 1)}>Move up</button>
        <button className="secondary-btn" type="button" disabled={index === sections.length - 1} onClick={() => reorder(index, index + 1)}>Move down</button>
        <button className="secondary-btn" type="button" onClick={() => updateSection(section.id, { hidden: !section.hidden })}>{section.hidden ? 'Show in resume' : 'Hide from resume'}</button>
        <button className="secondary-btn" type="button" onClick={() => change({ ...content, sections: sections.filter((item) => item.id !== section.id) })}>Remove section</button>
      </div>
      {section.entries.map((entry, entryIndex) => <div key={entryIndex} className="practice-form builder-entry">
        <h3 className="span-all">Entry {entryIndex + 1}</h3>
        {entryFields.map(([key, label]) => <ShortField key={key} label={label} value={entry[key]}
          update={(value) => updateEntry(section, entryIndex, { [key]: value })} />)}
        <label className="field-label span-all">Description<textarea className="field-input" rows={4} maxLength={2400} value={entry.text}
          onChange={(event) => updateEntry(section, entryIndex, { text: event.target.value })} /></label>
        {entry.bullets.map((bullet, bulletIndex) => <div className="builder-bullet span-all" key={bulletIndex}>
          <label className="field-label">Bullet {bulletIndex + 1}<textarea className="field-input" rows={2} maxLength={2400} value={bullet}
            onChange={(event) => updateEntry(section, entryIndex, { bullets: entry.bullets.map((item, position) => position === bulletIndex ? event.target.value : item) })} /></label>
          <button className="secondary-btn" type="button" onClick={() => updateEntry(section, entryIndex, { bullets: entry.bullets.filter((_, position) => position !== bulletIndex) })}>Remove bullet</button>
        </div>)}
        <div className="workspace-actions span-all">
          <button className="secondary-btn" type="button" disabled={entry.bullets.length >= 12}
            onClick={() => updateEntry(section, entryIndex, { bullets: [...entry.bullets, ''] })}>Add bullet</button>
          <button className="secondary-btn" type="button" onClick={() => updateSection(section.id, { entries: section.entries.filter((_, position) => position !== entryIndex) })}>Remove entry</button>
        </div>
        <div className="span-all"><WritingAssistant path={path} source={entry.text} update={(text) => updateEntry(section, entryIndex, { text })} /></div>
      </div>)}
      <button className="secondary-btn" type="button" disabled={section.entries.length >= 20}
        onClick={() => updateSection(section.id, { entries: [...section.entries, blankEntry()] })}>Add entry</button>
    </details>)}
    <section className="practice-panel builder-toolbar">
      <label className="field-label">Section type<select className="field-input" value={kind} onChange={(event) => setKind(event.target.value)}>
        {Object.entries(kinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      <button className="secondary-btn" type="button" disabled={sections.length >= 24} onClick={() => change({
        ...content, sections: [...sections, { id: crypto.randomUUID(), kind, title: kinds[kind], hidden: false, entries: [blankEntry()] }],
      })}>Add section</button>
    </section>
  </>
}
