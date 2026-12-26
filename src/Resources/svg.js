import { isErudaEl } from '../lib/util'

const svgData = /^data:image\/svg\+xml[;,]/i
const svgPath = /\.svgz?$/i
const href = (el) => el.getAttribute('href') || el.getAttribute('xlink:href')

// Keep sprite references usable outside their document without inserting
// page-supplied markup into the inspector's DOM.
function serialize(svg, root) {
  const uses = svg.querySelectorAll('use')
  if (!uses.length) return new XMLSerializer().serializeToString(svg)
  const clone = svg.cloneNode(true)
  const defs = svg.ownerDocument.createElementNS(svg.namespaceURI, 'defs')
  const included = new Set()
  for (const use of uses) {
    const ref = href(use)
    if (!ref || ref[0] !== '#' || included.has(ref)) continue
    const target = root.getElementById(ref.slice(1))
    if (!target || target.namespaceURI !== svg.namespaceURI ||
      svg.contains(target) || target.contains(svg)) continue
    included.add(ref)
    defs.appendChild(target.cloneNode(true))
  }
  if (defs.firstChild) clone.insertBefore(defs, clone.firstChild)
  return new XMLSerializer().serializeToString(clone)
}

export default function collectSvg() {
  const images = new Map()
  const add = (src, base, typed = false) => {
    if (!src || src[0] === '#') return
    let url
    try {
      url = new URL(src, base)
    } catch {
      return
    }
    if (!svgData.test(url.href)) {
      if (!/^(https?|blob|file):$/.test(url.protocol)) return
      if (!typed && !svgPath.test(url.pathname)) return
    }
    if (!images.has(url.href)) images.set(url.href, { src: url.href })
  }

  function scan(root) {
    // Skip the entire inspector subtree, including its own shadow host.
    const doc = root.ownerDocument || root
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (el) => el.id === 'eruda' ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    })
    let el
    while ((el = walker.nextNode())) {
      if (el.shadowRoot) scan(el.shadowRoot)
      const base = doc.baseURI
      switch (el.localName) {
        case 'svg': {
          try {
            const xml = serialize(el, root)
            if (!images.has(xml)) {
              images.set(xml, { xml, src: 'data:image/svg+xml,' + encodeURIComponent(xml) })
            }
          } catch {
            // An invalid surrogate in one SVG must not hide the rest.
          }
          break
        }
        case 'img':
          add(el.currentSrc, base)
          add(el.getAttribute('src'), base)
          break
        case 'use':
        case 'image':
          add(href(el), base)
          break
        case 'link':
          if (el.relList && el.relList.contains('icon')) add(el.href, base, el.type === 'image/svg+xml')
          break
        case 'object':
        case 'embed':
        case 'source':
          add(el.data || el.src, base, el.type === 'image/svg+xml')
          break
        case 'iframe':
          if (el.contentDocument) scan(el.contentDocument)
          break
      }
      if (el.hasAttribute('style')) scanStyle(el.getAttribute('style'), base)
    }
    for (const sheet of Array.from(root.styleSheets || [])) {
      if (isErudaEl(sheet.ownerNode)) continue
      try {
        for (const rule of sheet.cssRules) {
          scanStyle(rule.cssText, sheet.href || doc.baseURI, true)
        }
      } catch {
        // Cross-origin stylesheets are opaque; loaded images appear in timing.
      }
    }
    const perf = doc.defaultView && doc.defaultView.performance
    if (root === doc && perf && perf.getEntriesByType) {
      for (const entry of perf.getEntriesByType('resource')) {
        if (['img', 'css', 'image', 'object', 'embed', 'link', 'use'].includes(entry.initiatorType)) {
          add(entry.name, doc.baseURI, entry.contentType === 'image/svg+xml')
        }
      }
    }
  }

  function scanStyle(text, base, dataOnly = false) {
    // Don't fetch unused external URLs from stylesheet rules.
    const urls = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi
    let match
    while ((match = urls.exec(text))) {
      const src = match[1] || match[2] || match[3] || ''
      if (!dataOnly || svgData.test(src)) add(src, base)
    }
  }

  scan(document)
  return Array.from(images.values())
}
