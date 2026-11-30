import paperCss from './resume-paper.css?inline'

export function safeLink(value) {
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

export function printResume(paper, title, formatting) {
  const frame = document.createElement('iframe')
  frame.title = 'Resume print document'
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;border:0'
  document.body.append(frame)
  const doc = frame.contentDocument
  doc.title = title
  const sheet = doc.createElement('style')
  const paperSize = formatting.paper === 'Letter' ? 'letter' : 'A4'
  const margin = Math.max(0.45, Math.min(1.1, Number(formatting.margin) || 0.7))
  sheet.textContent = paperCss + '\n@page { size: ' + paperSize + '; margin: ' + margin + 'in; }'
    + '\nhtml,body{margin:0;padding:0} .resume-paper{width:auto!important;min-height:0!important;aspect-ratio:auto!important;padding:0!important;box-shadow:none!important}'
  doc.head.append(sheet)
  doc.body.append(doc.importNode(paper, true))
  const printWindow = frame.contentWindow
  const close = () => frame.remove()
  printWindow.addEventListener('afterprint', close, { once: true })
  try {
    printWindow.focus()
    printWindow.print()
  } catch (error) {
    close()
    throw error
  }
}
