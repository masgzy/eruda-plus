import $ from 'licia/$'
import trim from 'licia/trim'
import isEmpty from 'licia/isEmpty'
import each from 'licia/each'
import map from 'licia/map'
import escape from 'licia/escape'
import Emitter from 'licia/Emitter'
import truncate from 'licia/truncate'
import emitter from '../lib/emitter'
import contain from 'licia/contain'
import { classPrefix as c } from '../lib/util'
import {
  curlStr,
  fetchStr,
  parseQueryParams,
  prettyJson,
  getCookieList,
  getTimingSegments,
  toHeadersArray,
  formatMs,
  jsonTreeHtml,
  initiatorLabel,
  t,
} from './util'

const TABS = [
  { id: 'headers', key: 'headers' },
  { id: 'payload', key: 'payload' },
  { id: 'preview', key: 'preview' },
  { id: 'response', key: 'response' },
  { id: 'cookies', key: 'cookies' },
  { id: 'initiator', key: 'initiator' },
  { id: 'timing', key: 'timing' },
]

const MAX_RES_LEN = 100000

export default class Detail extends Emitter {
  constructor($container, devtools) {
    super()
    this._$container = $container
    this._devtools = devtools

    this._request = null
    this._activeTab = 'headers'
    this._bindEvent()
    emitter.on(emitter.I18N, this._onI18n)
  }
  destroy() {
    emitter.off(emitter.I18N, this._onI18n)
  }
  _onI18n = () => {
    // Re-render the open detail view so labels follow the new language.
    if (this._request && this._$container.css('display') !== 'none') {
      this._render()
    }
  }
  show(data) {
    this._request = data
    this._activeTab = 'headers'
    this._render()
    this._$container.show()
  }
  hide() {
    this._$container.hide()
    this.emit('hide')
  }
  _render() {
    const tabsHtml = map(TABS, (tab) => {
      const active = tab.id === this._activeTab ? c('active') : ''
      return `<div class="${c('tab')} ${active}" data-tab="${tab.id}">${t(tab.key)}</div>`
    }).join('')

    // DevTools-style single-row header: close button, detail tabs, then
    // the request actions on the right. The URL itself lives in the
    // Headers tab's General section (Request URL row), like real DevTools.
    const html = `<div class="${c('tabs')}">
      <span class="${c('dt-close')}" data-tab="close">✕</span>
      <div class="${c('dt-tabs')}" style="flex:1;overflow-x:auto">${tabsHtml}</div>
      <span class="${c('icon-play replay')}" title="${t('replay')}"></span>
      <span class="${c('icon-curl copy-curl')}" title="${t('copyCurl')}"></span>
      <span class="${c('copy-fetch')}" title="${t('copyFetch')}">{ }</span>
      <span class="${c('icon-copy copy-res')}" title="${t('copyResponse')}"></span>
    </div>
    <div class="${c('tab-content')}"></div>`

    this._$container.html(html)
    this._$content = this._$container.find(c('.tab-content'))
    this._renderTab()
  }
  _renderTab() {
    const data = this._request

    // Update active tab class.
    each(TABS, (tab) => {
      const $tab = this._$container.find(`[data-tab="${tab.id}"]`)
      if (tab.id === this._activeTab) {
        $tab.addClass(c('active'))
      } else {
        $tab.rmClass(c('active'))
      }
    })

    let html = ''
    switch (this._activeTab) {
      case 'headers':
        html = this._headersHtml(data)
        break
      case 'payload':
        html = this._requestHtml(data)
        break
      case 'preview':
        html = this._previewHtml(data)
        break
      case 'response':
        html = this._responseHtml(data)
        break
      case 'cookies':
        html = this._cookiesHtml()
        break
      case 'initiator':
        html = this._initiatorHtml(data)
        break
      case 'timing':
        html = this._timingHtml(data)
        break
    }

    this._$content.html(html)
  }
  _section(title, body, startCollapsed = false, copyHeaders) {
    const collapsed = startCollapsed ? c('collapsed') : ''
    const copyAction = copyHeaders
      ? `<button class="${c('copy-section')}" data-copy-headers="${copyHeaders}" title="${t('copyHeaders')}">${t('copy')}</button>`
      : ''
    return `<div class="${c('section')} ${collapsed}">
      <h2 class="${c('sec-title')}"><span class="${c('icon-caret-down caret')}"></span>${escape(title)}${copyAction}</h2>
      <div class="${c('section-body')}">${body}</div>
    </div>`
  }
  _kvTable(rows, keyTitle = t('Name'), valTitle = t('Value')) {
    if (isEmpty(rows)) {
      return `<table class="${c('headers')}"><tbody><tr><td>${t(
        'Empty'
      )}</td></tr></tbody></table>`
    }
    const tr = map(rows, (row) => {
      return `<tr>
        <td class="${c('key')}">${escape(row.name)}</td>
        <td>${escape(row.value)}</td>
      </tr>`
    }).join('')
    return `<table class="${c('headers')}"><thead><tr><th class="${c(
      'key'
    )}">${escape(keyTitle)}</th><th>${escape(
      valTitle
    )}</th></tr></thead><tbody>${tr}</tbody></table>`
  }
  _generalRows(data) {
    const rows = [
      { name: t('Request URL'), value: data.url },
    ]
    if (data.originalUrl && data.originalUrl !== data.url) {
      rows.push({ name: t('originalUrl'), value: data.originalUrl })
    }
    rows.push({ name: t('Request Method'), value: data.method })
    let statusVal
    let cls = 'st-ok'
    if (data.status === 'blocked') {
      statusVal = t('blocked (403)')
      cls = 'st-err'
    } else if (data.status === 0 || data.status === 'pending') {
      statusVal = String(data.status)
      cls = data.status === 0 ? 'st-err' : 'st-warn'
    } else {
      statusVal = `${data.status}`
      if (data.status < 200 || data.status >= 400) cls = 'st-err'
      else if (data.status >= 300) cls = 'st-warn'
    }
    rows.push({ name: t('Status Code'), value: statusVal, cls })
    return rows
  }
  _headersHtml(data) {
    const generalRows = map(this._generalRows(data), (row) => {
      return `<tr>
        <td class="${c('key')}">${escape(row.name)}</td>
        <td class="${row.cls ? c(row.cls) : ''}">${escape(row.value)}</td>
      </tr>`
    }).join('')
    const general = `<table class="${c('headers')}"><tbody>${generalRows}</tbody></table>`

    const resHeaders = toHeadersArray(data.resHeaders)
    const reqHeaders = toHeadersArray(data.reqHeaders)
    const queryParams = parseQueryParams(data.url)

    let html = this._section(t('general'), general)

    // DevTools shows a yellow "Provisional headers are shown" banner when
    // real request headers are unavailable (resource requests not hooked).
    if (
      isEmpty(reqHeaders) &&
      !data.blocked &&
      !data.mock &&
      data.status !== 'blocked' &&
      data.status !== 'pending'
    ) {
      html += `<div class="${c('provisional')}"><span class="${c('prov-icon')}">⚠</span>${t('provisionalHeaders')} <a class="${c('prov-link')}" href="https://developer.chrome.com/docs/devtools/network/reference#provisional-headers" target="_blank" rel="noopener">${t('learnMore')}</a></div>`
    }

    html += this._section(
      t('responseHeaders'),
      this._kvTable(resHeaders, t('Header'), t('Value')),
      false,
      'response'
    )
    html += this._section(
      t('requestHeaders'),
      this._kvTable(reqHeaders, t('Header'), t('Value')),
      false,
      'request'
    )
    if (queryParams.length > 0) {
      html += this._section(
        t('queryParams'),
        this._kvTable(queryParams)
      )
    }
    if (data.blocked || data.status === 'blocked') {
      html += `<div class="${c('hint')} ${c('st-err')}">${t('blockedHint')}</div>`
    } else if (data.mock) {
      html += `<div class="${c('hint')} ${c('st-mock')}">${t('mockHint')}</div>`
    }

    return html
  }
  _cookiesHtml() {
    const cookies = getCookieList()
    return this._section(t('cookies'), this._kvTable(cookies))
  }
  _requestHtml(data) {
    if (isEmpty(data.data)) {
      return `<div class="${c('hint')}">${t('emptyBody')}</div>`
    }

    const reqHeaders = toHeadersArray(data.reqHeaders)
    const contentType = getHeaderName(reqHeaders, 'content-type') || ''

    let html = ''
    if (contain(contentType, 'application/x-www-form-urlencoded')) {
      const formData = parseBodyPairs(data.data)
      html += this._section(t('formData'), this._kvTable(formData))
    }
    const pretty = prettyJson(data.data)
    if (pretty !== data.data) {
      html += this._section(
        t('requestPayload') + ' (JSON)',
        `<pre class="${c('code')}">${escape(pretty)}</pre>`
      )
    } else if (html === '') {
      html += this._section(
        t('requestPayload'),
        `<pre class="${c('code')}">${escape(truncateStr(data.data))}</pre>`
      )
    }

    return html
  }
  _previewHtml(data) {
    if (data.type === 'image' && !data.mock) {
      if (data.size > MAX_RES_LEN || data.responseTruncated) {
        return `<div class="${c('hint')} ${c('large-response')}">${t(
          'largeImagePreviewSkipped'
        )}</div>`
      }
      return `<div class="${c('image-preview')}"><img src="${escape(
        data.url
      )}" alt="preview" /></div>`
    }
    if (data.responseTruncated && (isEmpty(data.resTxt) || trim(data.resTxt) === '')) {
      return this._largeResponsePreview('', data.responseEvicted)
    }
    if (!isEmpty(data.resTxt) && trim(data.resTxt) !== '') {
      if (data.resTxt.length > MAX_RES_LEN || data.responseTruncated) {
        return this._largeResponsePreview(data.resTxt, data.responseEvicted)
      }
      const tree = jsonTreeHtml(data.resTxt)
      if (tree) return tree
    }
    return `<div class="${c('hint')}">${t('previewUnavailable')}</div>`
  }
  _initiatorHtml(data) {
    if (!data.initiator) {
      return `<div class="${c('hint')}">${t('noStack')}</div>`
    }
    return `<div class="${c('init-block')}">
      <div class="${c('hint')}">${t('initiatorHint')}</div>
      <div class="${c('init-file')}">${escape(initiatorLabel(data.initiator))}</div>
      <div class="${c('init-url')}">${escape(
        data.initiator.file + ':' + data.initiator.line + ':' + data.initiator.col
      )}</div>
    </div>`
  }
  _largeResponsePreview(text, evicted = false) {
    const sample = text
      ? `<pre class="${c('code')}">${escape(
          text.slice(0, MAX_RES_LEN)
        )}\n…</pre>`
      : ''
    return this._section(
      t('response'),
      `<div class="${c('hint')} ${c('large-response')}" data-response-length="${text.length}">${t(
        evicted ? 'responsePreviewEvicted' : 'largeResponse'
      )}</div>${sample}`
    )
  }
  _responseHtml(data) {
    const resHeaders = toHeadersArray(data.resHeaders)
    const contentType = getHeaderName(resHeaders, 'content-type') || ''

    let statusHtml = ''
    if (data.blocked || data.status === 'blocked') {
      statusHtml = `<div class="${c('hint')} ${c('st-err')}">${t('blockedHint')}</div>`
    } else if (data.mock) {
      statusHtml = `<div class="${c('hint')} ${c('st-mock')}">${t('mockHint')}</div>`
    }

    if (data.type === 'image') {
      if (data.size > MAX_RES_LEN || data.responseTruncated) {
        return `${statusHtml}<div class="${c('hint')} ${c('large-response')}">${t(
          'largeImagePreviewSkipped'
        )}</div>`
      }
      return `${statusHtml}<div class="${c('image-preview')}"><img src="${escape(
        data.url
      )}" alt="response image" /></div>`
    }

    const resTxt = data.resTxt
    if (data.responseTruncated) {
      return `${statusHtml}${this._largeResponsePreview(
        resTxt || '',
        data.responseEvicted
      )}`
    }
    if (isEmpty(resTxt) || trim(resTxt) === '') {
      return `${statusHtml}<div class="${c('hint')}">${t('emptyRes')}</div>`
    }
    if (resTxt.length > MAX_RES_LEN) {
      return `${statusHtml}${this._largeResponsePreview(resTxt)}`
    }

    const pretty = prettyJson(resTxt)
    const isJsonPretty = pretty !== resTxt
    const title = isJsonPretty ? t('response') + ' (JSON)' : t('response')
    const body = `<pre class="${c('code')}">${escape(
      truncateStr(pretty)
    )}</pre>`

    return `${statusHtml}${this._section(
      `${title}  |  ${contentType || t('unknown type')}`,
      body
    )}`
  }
  _timingHtml(data) {
    const timing = getTimingSegments(data)
    const total = timing.total || data.time || 0

    let rows = ''
    each(timing.segments, (seg) => {
      const dur = Math.max(0, seg.to - seg.from)
      const left = timing.total > 0 ? (seg.from / timing.total) * 100 : 0
      const width =
        timing.total > 0 ? ((seg.to - seg.from) / timing.total) * 100 : 0
      rows += `<div class="${c('timing-row')}">
        <span class="${c('t-label')}">${escape(t(seg.name))}</span>
        <div class="${c('t-track')}"><div class="${c(
        't-bar'
      )} ${c(seg.cls)}" style="left:${left}%;width:${width}%"></div></div>
        <span class="${c('t-val')}">${escape(formatMs(dur))}</span>
      </div>`
    })

    rows += `<div class="${c('timing-row')} ${c('t-total')}">
      <span class="${c('t-label')}">${t('Total')}</span>
      <div class="${c('t-track')}"><div class="${c(
      't-bar'
    )} ${c('total')}" style="left:0;width:100%"></div></div>
      <span class="${c('t-val')}">${escape(formatMs(total))}</span>
    </div>`

    const note = timing.precise
      ? ''
      : `<div class="${c('hint')}">${t('timingHint')}</div>`

    return `<div class="${c('timing')}">${rows}</div>${note}`
  }
  _replay = async () => {
    const data = this._request
    if (!data) return

    const headers = {}
    const rh = toHeadersArray(data.reqHeaders)
    each(rh, (header) => {
      headers[header.name] = header.value
    })
    Object.keys(headers).forEach((name) => {
      if (name.toLowerCase() === 'content-length') delete headers[name]
    })

    const init = { method: data.method, headers }
    if (!contain(['GET', 'HEAD'], data.method) && data.data) {
      init.body = data.data
    }

    try {
      await fetch(data.url, init)
      this._devtools.notify(t('replayed'), { icon: 'success' })
    } catch (e) {
      this._devtools.notify(t('replayFailed') + e.message, { icon: 'error' })
    }
  }
  _copyCurl = () => {
    const data = this._request
    if (!data) return

    this._copyText(
      curlStr({
        requestMethod: data.method,
        url() {
          return data.url
        },
        requestFormData() {
          return data.data
        },
        requestHeaders() {
          const reqHeaders = toHeadersArray(data.reqHeaders)
          reqHeaders.push({ name: 'User-Agent', value: navigator.userAgent })
          reqHeaders.push({ name: 'Referer', value: location.href })
          return reqHeaders
        },
      })
    )
  }
  _copyFetch = () => {
    const data = this._request
    if (!data) return
    this._copyText(fetchStr(data))
  }
  _copyRes = () => {
    const data = this._request
    if (!data) return

    let out = `${data.method} ${data.url} ${data.status}\n`
    if (!isEmpty(data.data)) {
      out += `\n${t('Request Data')}\n\n`
      out += `${data.data}\n`
    }
    const reqHeaders = toHeadersArray(data.reqHeaders)
    const resHeaders = toHeadersArray(data.resHeaders)
    if (!isEmpty(reqHeaders)) {
      out += `\n${t('requestHeaders')}\n\n`
      each(reqHeaders, (h) => (out += `${h.name}: ${h.value}\n`))
    }
    if (!isEmpty(resHeaders)) {
      out += `\n${t('responseHeaders')}\n\n`
      each(resHeaders, (h) => (out += `${h.name}: ${h.value}\n`))
    }
    if (data.resTxt) out += `\n${data.resTxt}\n`
    this._copyText(out)
  }
  _copyHeaders = (kind) => {
    const data = this._request
    if (!data) return
    const headers = toHeadersArray(
      kind === 'response' ? data.resHeaders : data.reqHeaders
    )
    const text = headers
      .map((header) => `${header.name}: ${header.value}`)
      .join('\n')
    if (!text) {
      this._devtools.notify(t('noHeadersToCopy'), { icon: 'error' })
      return
    }
    this._copyText(text)
  }
  _copyText(text) {
    writeClipboardText(text)
      .then(() => this._devtools.notify(t('copied'), { icon: 'success' }))
      .catch(() => this._devtools.notify(t('copyFailed'), { icon: 'error' }))
  }
  _bindEvent() {
    const devtools = this._devtools
    const self = this

    this._$container
      .on('click', c('.back'), () => this.hide())
      .on('click', c('.dt-close'), () => this.hide())
      .on('click', c('.copy-res'), this._copyRes)
      .on('click', c('.copy-curl'), this._copyCurl)
      .on('click', c('.copy-fetch'), this._copyFetch)
      .on('click', c('.replay'), this._replay)
      .on('click', c('.copy-section'), function (e) {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        self._copyHeaders(this.getAttribute('data-copy-headers'))
      })
      .on('click', c('.tab'), function () {
        const tab = $(this).data('tab')
        if (!tab) return
        self._activeTab = tab
        self._renderTab()
      })
      .on('click', c('.sec-title'), function () {
        $(this)
          .parent(c('.section'))
          .toggleClass(c('collapsed'))
      })
      .on('click', c('.code'), () => {
        const data = this._request
        const resTxt = data.resTxt
        if (this._activeTab === 'response' && resTxt) {
          if (isJsonStr(resTxt)) {
            return showSources('object', resTxt)
          }
          switch (data.subType) {
            case 'css':
              return showSources('css', resTxt)
            case 'html':
              return showSources('html', resTxt)
            case 'javascript':
              return showSources('js', resTxt)
            case 'json':
              return showSources('object', resTxt)
          }
        }
        if (this._activeTab === 'request' && data.data && isJsonStr(data.data)) {
          return showSources('object', data.data)
        }
      })

    const showSources = (type, data) => {
      const sources = devtools.get('sources')
      if (!sources) {
        return
      }

      sources.set(type, data)

      devtools.showTool('sources')
    }
  }
}

function writeClipboardText(text) {
  const value = String(text)
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      return Promise.resolve(navigator.clipboard.writeText(value)).catch(() =>
        writeClipboardFallback(value)
      )
    } catch {
      return writeClipboardFallback(value)
    }
  }
  return writeClipboardFallback(value)
}

function writeClipboardFallback(text) {
  return new Promise((resolve, reject) => {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.top = '0'
    textarea.style.left = '-9999px'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    let copied = false
    try {
      textarea.focus()
      textarea.select()
      textarea.setSelectionRange(0, textarea.value.length)
      copied = document.execCommand('copy')
    } catch {
      copied = false
    } finally {
      if (textarea.parentNode) textarea.parentNode.removeChild(textarea)
    }
    if (copied) resolve()
    else reject(new Error('Clipboard write failed'))
  })
}

function getHeaderName(headers, name) {
  const header = headers.find(
    (h) => h.name.toLowerCase() === name.toLowerCase()
  )
  return header ? header.value : ''
}

function parseBodyPairs(text) {
  const ret = []
  each(text.split('&'), (pair) => {
    if (pair === '') return
    const idx = pair.indexOf('=')
    const name = idx === -1 ? pair : pair.slice(0, idx)
    const value = idx === -1 ? '' : pair.slice(idx + 1)
    let dName = name
    let dValue = value
    try {
      dName = decodeURIComponent(name.replace(/\+/g, ' '))
      dValue = decodeURIComponent(value.replace(/\+/g, ' '))
    } catch {
      // Keep raw values.
    }
    ret.push({ name: dName, value: dValue })
  })
  return ret
}

function truncateStr(text) {
  if (text.length > MAX_RES_LEN) return truncate(text, MAX_RES_LEN)
  return text
}

function isJsonStr(str) {
  try {
    JSON.parse(str)
    return true
  } catch {
    return false
  }
}
