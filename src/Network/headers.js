import each from 'licia/each'

// Normalize a headers object / Headers instance into an array of { name, value }
export function toHeadersArray(headers) {
  if (!headers) return []
  const ret = []
  if (Array.isArray(headers)) {
    each(headers, (header) => {
      if (Array.isArray(header) && header.length >= 2) {
        ret.push({ name: header[0], value: header[1] })
      } else if (header && typeof header === 'object') {
        if (header.name != null) {
          ret.push({ name: header.name, value: header.value })
        } else {
          each(header, (value, name) => ret.push({ name, value }))
        }
      }
    })
    return ret
  }
  if (typeof headers.forEach === 'function') {
    headers.forEach((value, name) => ret.push({ name, value }))
    return ret
  }
  if (typeof headers === 'string') {
    each(headers.split(/\r?\n/), (line) => {
      const separator = line.indexOf(':')
      if (separator > 0) {
        ret.push({
          name: line.slice(0, separator).trim(),
          value: line.slice(separator + 1).trim(),
        })
      }
    })
    return ret
  }
  each(headers, (value, name) => ret.push({ name, value }))
  return ret
}
