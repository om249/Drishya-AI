import { ErrorMessage, LoadingState } from '../common/Feedback'

export function PracticeLayout({ title, description, resource, children, className = '' }) {
  return (
    <div className={'page-content practice-page ' + className}>
      <header className="practice-heading">
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </header>
      {resource?.error && (
        <div className="workspace-actions">
          <ErrorMessage message={resource.error} />
          <button className="secondary-btn" type="button" onClick={resource.refresh}>Retry</button>
        </div>
      )}
      {resource?.value === null && !resource.error && <LoadingState />}
      {children}
    </div>
  )
}
