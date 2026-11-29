import { useState } from 'react'
import { ErrorMessage } from '../common/Feedback'
import { PracticeLayout } from './PracticeLayout'
import { put, useAction, useResource } from './practiceApi'

export default function LearningRoadmaps() {
  const roadmaps = useResource('/roadmaps')
  const focus = useResource('/analytics/learning-focus')
  const [selected, setSelected] = useState('')
  const action = useAction()
  const roadmap = roadmaps.value?.find((item) => item.path === selected) || roadmaps.value?.[0]
  const completed = roadmap?.stages.filter((stage) => stage.completed).length || 0

  return (
    <PracticeLayout title="Learning Roadmaps" description="Choose a career path and track hands-on milestones." resource={roadmaps}>
      {action.error && <ErrorMessage message={action.error} />}
      {roadmap && <section className="practice-panel practice-stack">
        <label className="field-label">Career path<select className="field-input" value={roadmap.path} onChange={(event) => setSelected(event.target.value)}>
          {roadmaps.value.map((item) => <option key={item.path}>{item.path}</option>)}
        </select></label>
        <div className="practice-row"><h2>{roadmap.path}</h2><span>{completed} of {roadmap.stages.length} stages complete</span></div>
        <progress max={roadmap.stages.length} value={completed} aria-label="Roadmap completion" />
        <ol className="roadmap-stages">
          {roadmap.stages.map((stage) => <li className="practice-inset practice-stack" key={stage.id}>
            <div className="practice-row"><h3>{stage.topic}</h3><span>About {stage.estimated_hours} hours</span></div>
            <p><strong>Prerequisite</strong> · {stage.prerequisite}</p>
            <p><strong>Practice project</strong> · {stage.project}</p>
            <label><input type="checkbox" checked={stage.completed} disabled={action.busy} onChange={(event) => {
              const completed = event.target.checked
              const path = roadmap.path
              action.run(async () => {
                await put('/roadmaps/' + encodeURIComponent(path) + '/stages/' + stage.id, { completed })
                roadmaps.setValue((items) => items.map((item) => item.path === path ? {
                  ...item, stages: item.stages.map((entry) => entry.id === stage.id ? { ...entry, completed } : entry),
                } : item))
              })
            }} /> Stage complete</label>
          </li>)}
        </ol>
        {roadmap.resources?.length > 0 && <div className="practice-inset">
          <h3>Learning resources</h3>
          <ul>{roadmap.resources.map((item) => <li key={item.url}><a href={item.url} target="_blank" rel="noopener noreferrer">{item.label}</a></li>)}</ul>
        </div>}
      </section>}
      <section className="practice-panel practice-stack">
        <h2>Personalized focus</h2>
        {focus.error && <ErrorMessage message={focus.error} />}
        {focus.value && <>
          {focus.value.target && <p>Based on your match for {focus.value.target}.</p>}
          {!focus.value.target && !focus.value.interview_suggestions.length && <p className="muted">Complete an interview or match a resume to see what to practice next.</p>}
          {focus.value.resume_gaps.length > 0 && <p><strong>Skills to document</strong> · {focus.value.resume_gaps.join(', ')}</p>}
          {focus.value.learning_plan.map((item, index) => <div className="practice-inset" key={index}>
            <h3>{item.skill} · {item.priority} priority</h3><p>{item.exercise} · About {item.estimated_hours} hours</p>
          </div>)}
          {focus.value.interview_suggestions.map((item, index) => <p key={index}>{item}</p>)}
        </>}
      </section>
    </PracticeLayout>
  )
}
