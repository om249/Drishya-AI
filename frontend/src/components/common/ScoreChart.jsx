import { BarChart3 } from 'lucide-react'

export default function ScoreChart({ points = [], max = 10, unit = '/10', label, empty, series = 'rust' }) {
  const entries = points.filter((item) => Number.isFinite(item.value)).slice(-8)
  if (!entries.length) return <div className="chart-empty">
    <BarChart3 size={25} aria-hidden="true" /><p>{empty}</p>
  </div>

  return <figure className={'score-chart chart-' + series} aria-label={label}>
    <div className="chart-inner">
      <div className="chart-axis" aria-hidden="true"><span>{max}</span><span>{max / 2}</span><span>0</span></div>
      <ol className="chart-bars">
        {entries.map((item, index) => <li key={item.id ?? index} aria-label={item.label + ', ' + item.value + unit}>
          <div className="chart-bar-field">
            <span className="chart-bar" style={{ '--bar-size': Math.min(100, Math.max(0, item.value / max * 100)) + '%' }} />
            <span className="chart-value">{item.value}{unit}</span>
          </div>
          <span className="chart-label" title={item.label}>{item.shortLabel || item.label}</span>
        </li>)}
      </ol>
    </div>
  </figure>
}
