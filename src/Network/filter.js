import each from 'licia/each'
import { toHeadersArray } from './headers'

// Compile blocklist text (one pattern per line) into matcher list.
// A pattern can be a literal substring or a /regexp/.
export function compileBlockPatterns(text) {
  const matchers = []
  each(text.split('\n'), (line) => {
    line = line.trim()
    if (line === '' || line.startsWith('#')) return
    if (line.length > 2 && line.startsWith('/') && line.endsWith('/')) {
      try {
        const regex = new RegExp(line.slice(1, -1), 'i')
        matchers.push({ pattern: line, test: (url) => regex.test(url) })
        return
      } catch {
        // Invalid regex, fall back to literal matching.
      }
    }
    const keyword = line.toLowerCase()
    matchers.push({ pattern: line, test: (url) => url.toLowerCase().includes(keyword) })
  })
  return matchers
}

// Compile a pattern that is either "/regex/" or a literal substring.
export function compilePattern(pattern) {
  pattern = String(pattern == null ? '' : pattern).trim()
  if (pattern.length > 2 && pattern.startsWith('/') && pattern.endsWith('/')) {
    try {
      const regex = new RegExp(pattern.slice(1, -1), 'i')
      return {
        test: (url) => regex.test(url),
        replace: (url, to) => url.replace(new RegExp(pattern.slice(1, -1), 'g'), to),
      }
    } catch {
      // Invalid regex, fall back to literal matching.
    }
  }
  const keyword = pattern.toLowerCase()
  return {
    test: (url) => keyword !== '' && url.toLowerCase().includes(keyword),
    replace: (url, to) => url.split(pattern).join(to),
  }
}

// Filter text supports /regex/, quoted values, -negative terms, and capture fields
// such as method:, status:, reqHeader:, reqBody:, resHeader:, and resBody:.
const FILTER_FIELDS = {
  url: 'url',
  host: 'host',
  method: 'method',
  status: 'status',
  type: 'type',
  reqtype: 'reqType',
  requesttype: 'reqType',
  restype: 'resType',
  responsetype: 'resType',
  protocol: 'protocol',
  duration: 'duration',
  reqheader: 'reqHeader',
  requestheader: 'reqHeader',
  reqbody: 'reqBody',
  requestbody: 'reqBody',
  resheader: 'resHeader',
  responseheader: 'resHeader',
  resbody: 'resBody',
  responsebody: 'resBody',
}

const MAX_FILTER_BODY_LENGTH = 100 * 1024

function tokenizeFilter(text) {
  const source = String(text || '')
  const tokens = []
  let token = ''
  let quote = ''
  let inRegex = false
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (quote) {
      if (char === quote) quote = ''
      else token += char
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === '/' && (inRegex || token === '' || token === '-' || token.endsWith(':'))) {
      inRegex = !inRegex
      token += char
      continue
    }
    if (/\s/.test(char) && !inRegex) {
      if (token) tokens.push(token)
      token = ''
    } else {
      token += char
    }
  }
  if (token) tokens.push(token)
  return tokens
}

function numberMatcher(value, isStatus) {
  const text = String(value).toLowerCase()
  if (isStatus && /^(2|3|4|5)xx$/.test(text)) {
    const hundred = Number(text[0]) * 100
    return (number) => number >= hundred && number < hundred + 100
  }
  let match = text.match(/^(>=|<=|>|<)(-?\d+(?:\.\d+)?)$/)
  if (match) {
    const target = Number(match[2])
    if (match[1] === '>=') return (number) => number >= target
    if (match[1] === '<=') return (number) => number <= target
    if (match[1] === '>') return (number) => number > target
    return (number) => number < target
  }
  match = text.match(/^(-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)$/)
  if (match) {
    const low = Number(match[1])
    const high = Number(match[2])
    return (number) => number >= low && number <= high
  }
  if (/^-?\d+(?:\.\d+)?$/.test(text)) {
    const target = Number(text)
    return (number) => number === target
  }
  return null
}

function searchableText(request, field) {
  if (field === 'url') return String(request.url || '')
  if (field === 'host') {
    try {
      return new URL(request.url, location.href).host
    } catch {
      return ''
    }
  }
  if (field === 'method') return String(request.method || '')
  if (field === 'status') return String(request.status == null ? '' : request.status)
  if (field === 'duration') return request.done ? String(request.time || 0) : ''
  if (field === 'type') {
    return [request.type, request.subType, request.chipType].filter(Boolean).join(' ')
  }
  if (field === 'protocol') {
    const url = String(request.url || '')
    return /^(wss?):/i.test(url) ? 'websocket ' + url.split(':')[0] : url.split(':')[0]
  }
  if (field === 'reqType' || field === 'resType') {
    const headers = toHeadersArray(field === 'reqType' ? request.reqHeaders : request.resHeaders)
    const contentType = headers.find(
      (header) => String(header.name).toLowerCase() === 'content-type'
    )
    return contentType ? String(contentType.value) : ''
  }
  if (field === 'reqHeader' || field === 'resHeader') {
    const headers = toHeadersArray(field === 'reqHeader' ? request.reqHeaders : request.resHeaders)
    return headers.map((header) => `${header.name}: ${header.value}`).join('\n')
  }
  if (field === 'reqBody') return String(request.data || '').slice(0, MAX_FILTER_BODY_LENGTH)
  if (field === 'resBody') return String(request.resTxt || '').slice(0, MAX_FILTER_BODY_LENGTH)
  return ''
}

function fieldMatcher(field, value) {
  const test = compilePattern(value).test
  if (field === 'status' || field === 'duration') {
    if (field === 'status' && value.toLowerCase() === 'failed') {
      return (request) => isFailed(request)
    }
    if (field === 'status' && value.toLowerCase() === 'pending') {
      return (request) => request.status === 'pending'
    }
    const matchNumber = numberMatcher(value, field === 'status')
    if (matchNumber) {
      return (request) => {
        const number = field === 'status' ? Number(request.status) : Number(request.time)
        return isFinite(number) && (field !== 'duration' || request.done) && matchNumber(number)
      }
    }
  }
  return (request) => test(searchableText(request, field))
}

export function compileFilter(text) {
  const rules = []
  each(tokenizeFilter(text), (token) => {
    let negative = false
    if (token.length > 1 && token.startsWith('-')) {
      negative = true
      token = token.slice(1)
    }
    const separator = token.indexOf(':')
    const fieldName = separator > 0 ? token.slice(0, separator).toLowerCase() : ''
    const field = FILTER_FIELDS[fieldName]
    if (field && separator < token.length - 1) {
      rules.push({
        negative,
        field,
        test: fieldMatcher(field, token.slice(separator + 1)),
      })
    } else {
      const matcher = compilePattern(token)
      rules.push({
        negative,
        test: (request) =>
          matcher.test([request.url, request.method, request.name].filter(Boolean).join(' ')),
      })
    }
  })
  if (rules.length === 0) return null
  const filter = (request) => {
    for (let i = 0; i < rules.length; i++) {
      const hit = rules[i].test(request)
      if (rules[i].negative && hit) return false
      if (!rules[i].negative && !hit) return false
    }
    return true
  }
  filter.needsResponseData = rules.some((rule) =>
    ['status', 'type', 'resType', 'duration', 'resHeader', 'resBody'].includes(rule.field)
  )
  return filter
}

export function isFailed(r) {
  return (
    r.blocked ||
    r.status === 0 ||
    (typeof r.status === 'number' && r.status >= 400)
  )
}

export function classifyChip(r) {
  if (r.chipType) return r.chipType
  const resHeaders = toHeadersArray(r.resHeaders)
  const contentTypeHeader = resHeaders.find((h) => h.name.toLowerCase() === 'content-type')
  const ct = contentTypeHeader ? contentTypeHeader.value.toLowerCase() : ''
  const url = String(r.url || '').toLowerCase()
  // WebSocket / Wasm / Web manifest (same groups as DevTools chips).
  if (r.subType === 'websocket' || ct.includes('websocket') || /^(ws|wss):/.test(url)) return 'ws'
  if (ct.includes('wasm') || /\.wasm([?#]|$)/.test(url)) return 'wasm'
  if (ct.includes('manifest') || /manifest\.(json|webmanifest)([?#]|$)/.test(url)) return 'manifest'
  if (ct.includes('image/') || /\.(png|jpe?g|gif|webp|svg|ico|bmp)([?#]|$)/.test(url)) return 'img'
  if (ct.includes('video/') || ct.includes('audio/') || /\.(mp4|webm|mp3|wav|ogg|m4a)([?#]|$)/.test(url))
    return 'media'
  if (ct.includes('font') || /\.(woff2?|ttf|otf|eot)([?#]|$)/.test(url)) return 'font'
  if (ct.includes('text/css') || /\.css([?#]|$)/.test(url)) return 'css'
  if (ct.includes('javascript') || ct.includes('ecmascript') || /\.m?js([?#]|$)/.test(url)) return 'js'
  if (ct.includes('text/html') || /\.html?([?#]|$)/.test(url)) return 'doc'
  return 'other'
}
