import { CircleAlert } from 'lucide-react'
export { BrandGlyph as BrandMark } from './Brand'

export function ErrorMessage({ message }) {
  if (!message) return null
  return <div className="error-message" role="alert"><CircleAlert size={18} aria-hidden="true" /><span>{message}</span></div>
}

export function LoadingState() {
  return <div className="loading-state" role="status">
    <span className="sr-only">Loading workspace</span>
    <span className="skeleton skeleton-heading" aria-hidden="true" />
    <span className="skeleton skeleton-body" aria-hidden="true" />
    <span className="skeleton skeleton-panel" aria-hidden="true" />
  </div>
}
