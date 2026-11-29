export function Brand({ onClick }) {
  if (onClick) return <button type="button" className="brand" onClick={onClick} aria-label="Drishya home"><BrandGlyph /><span>Drishya<span className="brand-period">.</span></span></button>
  return <a className="brand" href="#top" aria-label="Drishya home"><BrandGlyph /><span>Drishya<span className="brand-period">.</span></span></a>
}

export function BrandGlyph() {
  return <span className="brand-glyph" aria-hidden="true"><i /><i /><i /></span>
}

export function NovaMark({ size = 'small' }) {
  return <span className={'nova-mark nova-mark-' + size} aria-hidden="true"><i /><i /><i /><b /></span>
}
