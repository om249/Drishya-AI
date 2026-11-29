import { Children, useState } from 'react'

const pageSize = 10

export default function DataTable({ label, headings, children }) {
  const rows = Children.toArray(children)
  const [page, setPage] = useState(1)
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize))
  const current = Math.min(page, pageCount)

  return <>
    <div className="table-region" role="region" aria-label={label} tabIndex={0}>
      <table className="data-table">
        <caption className="sr-only">{label}</caption>
        <thead><tr>{headings.map((heading) => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
        <tbody>{rows.slice((current - 1) * pageSize, current * pageSize)}</tbody>
      </table>
    </div>
    {pageCount > 1 && <nav className="practice-row table-pagination" aria-label={label + ' pagination'}>
      <button type="button" className="secondary-btn" disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</button>
      <span className="muted" aria-live="polite">Page {current} of {pageCount}</span>
      <button type="button" className="secondary-btn" disabled={current === pageCount} onClick={() => setPage(current + 1)}>Next</button>
    </nav>}
  </>
}
