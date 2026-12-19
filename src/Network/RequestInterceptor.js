import { absoluteUrl, normalizeMockStatus, parseInitiator, t } from './util'

function createMockResponse(status, body, headers) {
  const responseBody = [204, 205, 304].indexOf(status) >= 0 ? null : body
  return new Response(responseBody, { status, headers })
}

function mockResponseBody(status, body) {
  return [204, 205, 304].indexOf(status) >= 0 ? '' : body
}

export default class RequestInterceptor {
  constructor(dependencies) {
    this._dependencies = dependencies
    this._interceptorInstalled = false
    this._interceptorState = null
  }

  install() {
    if (this._interceptorInstalled) {
      return
    }
    this._interceptorInstalled = true

    const self = this._dependencies
    const simulateXhr = this._simulateXhr.bind(this)
    const origFetch = window.fetch

    // ---- XHR ----
    const proto = window.XMLHttpRequest.prototype
    const origOpen = proto.open
    const origSend = proto.send
    const origSetHeader = proto.setRequestHeader

    proto.open = function (method, url) {
      const args = Array.prototype.slice.call(arguments)
      const urlStr = String(url)
      const rewritten = self.applyRewrite(absoluteUrl(urlStr))
      args[1] = rewritten
      this.__erudaInfo = {
        method: String(method).toUpperCase(),
        original: absoluteUrl(urlStr),
        url: rewritten,
        headers: {},
        initiator: parseInitiator(),
        mock: self.matchMock(rewritten),
        blocked: self.isBlocked(rewritten),
      }
      return origOpen.apply(this, args)
    }
    proto.setRequestHeader = function (key, value) {
      if (this.__erudaInfo && key && value != null)
        this.__erudaInfo.headers[key] = value
      return origSetHeader.apply(this, arguments)
    }
    proto.send = function (data) {
      const info = this.__erudaInfo
      if (!info) return origSend.apply(this, arguments)

      // Best-effort HTTP cache bypass, like DevTools "Disable cache".
      if (self.disableCache() && !info.headers['Cache-Control']) {
        try {
          origSetHeader.call(
            this,
            'Cache-Control',
            'no-cache, no-store, max-age=0'
          )
          origSetHeader.call(this, 'Pragma', 'no-cache')
        } catch {
          // Some headers may be forbidden; ignore.
        }
      }

      const body = typeof data === 'string' ? data : ''

      if (info.blocked) {
        self.recordSynthetic('xhr', info, body, {
          status: 403,
          displayStatus: 'blocked',
          resTxt: '',
          blocked: true,
        })
        simulateXhr(this, {
          status: 403,
          statusText: t('Blocked by eruda'),
          body: '',
          contentType: '',
        })
        return
      }
      if (info.mock) {
        const rule = info.mock
        const mockBody = String(rule.body == null ? '' : rule.body)
        const status = normalizeMockStatus(rule.status)
        const contentType = rule.contentType || 'application/json'
        const responseBody = mockResponseBody(status, mockBody)
        self.recordSynthetic('xhr', info, body, {
          status,
          displayStatus: status + ' *',
          resTxt: responseBody,
          resHeaders: { 'content-type': contentType },
          mock: true,
        })
        const xhr = this
        setTimeout(() => {
          simulateXhr(xhr, {
            status,
            statusText: 'OK',
            body: responseBody,
            contentType,
          })
        }, 0)
        return
      }

      const profile = self.throttleProfile()
      if (profile && profile.offline) {
        self.recordSynthetic('xhr', info, body, {
          status: 0,
          displayStatus: '0',
          resTxt: '',
          netError: true,
        })
        simulateXhr(this, { networkError: true })
        return
      }

      self.pushInitiator({
        url: info.url,
        method: info.method,
        ts: Date.now(),
        initiator: info.initiator,
      })

      if (profile && profile.latency) {
        const args = arguments
        const xhr = this
        setTimeout(() => {
          origSend.apply(xhr, args)
        }, profile.latency)
        return
      }
      return origSend.apply(this, arguments)
    }

    // ---- fetch ----
    if (origFetch) {
      window.fetch = function (input, init) {
        const outerArgs = arguments
        const rawUrl =
          typeof input === 'string'
            ? input
            : input && (input.url || input.href)
            ? input.url || input.href
            : ''
        const method = String(
          (init && init.method) || (input && input.method) || 'GET'
        ).toUpperCase()
        const headers = (init && init.headers) || (input && input.headers) || {}
        const body = init && typeof init.body === 'string' ? init.body : ''
        const urlStr = String(rawUrl)
        const rewritten = self.applyRewrite(absoluteUrl(urlStr))
        const mockRule = self.matchMock(rewritten)
        const blocked = self.isBlocked(rewritten)
        const profile = self.throttleProfile()

        const recordFetch = (displayStatus, opts) => {
          self.recordSynthetic(
            'fetch',
            {
              method,
              original: absoluteUrl(urlStr),
              url: rewritten,
              headers,
              initiator: parseInitiator(),
            },
            body,
            opts
          )
        }

        if (blocked) {
          recordFetch('blocked', {
            status: 403,
            displayStatus: 'blocked',
            resTxt: '',
            blocked: true,
          })
          return Promise.resolve(
            new Response('', {
              status: 403,
              statusText: t('Blocked by eruda'),
            })
          )
        }
        if (mockRule) {
          const mockBody = String(mockRule.body == null ? '' : mockRule.body)
          const status = normalizeMockStatus(mockRule.status)
          const resHeaders = {
            'content-type': mockRule.contentType || 'application/json',
          }
          const responseBody = mockResponseBody(status, mockBody)
          recordFetch(status + ' *', {
            status,
            displayStatus: status + ' *',
            resTxt: responseBody,
            resHeaders,
            mock: true,
          })
          return Promise.resolve(
            createMockResponse(status, responseBody, resHeaders)
          )
        }
        if (profile && profile.offline) {
          recordFetch('0', {
            status: 0,
            displayStatus: '0',
            resTxt: '',
            netError: true,
          })
          return Promise.reject(new TypeError('Failed to fetch'))
        }

        self.pushInitiator({
          url: rewritten,
          method,
          ts: Date.now(),
          initiator: parseInitiator(),
        })

        const run = () => {
          let fetchArgs = outerArgs
          if (rewritten !== urlStr) {
            if (
              typeof input === 'string' ||
              (typeof URL !== 'undefined' && input instanceof URL)
            ) {
              fetchArgs = [rewritten, init]
            } else {
              try {
                fetchArgs = [new Request(rewritten, input), init]
              } catch {
                fetchArgs = outerArgs
              }
            }
          }
          // DevTools "Disable HTTP cache" parity: force no-store without
          // rebuilding Request bodies or dropping Request-only options.
          if (self.disableCache()) {
            fetchArgs = [
              fetchArgs[0],
              { ...(fetchArgs[1] || {}), cache: 'no-store' },
            ]
          }
          return origFetch.apply(this, fetchArgs).then(
            (res) => {
              let extra = 0
              if (profile && profile.bps) {
                const len = +(res.headers.get('content-length') || 0)
                extra =
                  len > 0
                    ? Math.min(8000, (len / profile.bps) * 1000)
                    : profile.latency
              }
              if (extra > 0) {
                return new Promise((resolve) =>
                  setTimeout(() => resolve(res), extra)
                )
              }
              return res
            },
            (err) => {
              throw err
            }
          )
        }

        if (profile && profile.latency) {
          return new Promise((resolve) =>
            setTimeout(resolve, profile.latency)
          ).then(run)
        }
        return run()
      }
    }

    this._interceptorState = {
      proto,
      origOpen,
      origSend,
      origSetHeader,
      wrappedOpen: proto.open,
      wrappedSend: proto.send,
      wrappedSetHeader: proto.setRequestHeader,
      origFetch,
      wrappedFetch: window.fetch,
    }
  }
  _simulateXhr(xhr, opts) {
    const define = (name, value) => {
      try {
        Object.defineProperty(xhr, name, {
          value,
          configurable: true,
        })
      } catch {
        // Ignore.
      }
    }
    if (opts.networkError) {
      define('readyState', 4)
      define('status', 0)
      define('statusText', '')
      define('response', '')
      if (xhr.responseType === '' || xhr.responseType === 'text') {
        define('responseText', '')
      }
      setTimeout(() => {
        try {
          xhr.dispatchEvent(new Event('readystatechange'))
          const ProgressEventCtor = window.ProgressEvent || Event
          xhr.dispatchEvent(new ProgressEventCtor('error'))
          xhr.dispatchEvent(new ProgressEventCtor('loadend'))
        } catch {
          // Ignore.
        }
      }, 0)
      return
    }
    define('readyState', 4)
    define('status', opts.status)
    define('statusText', opts.statusText || 'OK')
    define('response', opts.body)
    if (xhr.responseType === '' || xhr.responseType === 'text') {
      define('responseText', opts.body)
    }
    define('getAllResponseHeaders', () =>
      opts.contentType ? 'content-type: ' + opts.contentType + '\r\n' : ''
    )
    define('getResponseHeader', (name) => {
      if (name && String(name).toLowerCase() === 'content-type')
        return opts.contentType || null
      return null
    })

    setTimeout(() => {
      try {
        xhr.dispatchEvent(new Event('readystatechange'))
        const ProgressEventCtor = window.ProgressEvent || Event
        xhr.dispatchEvent(new ProgressEventCtor('load'))
        xhr.dispatchEvent(new ProgressEventCtor('loadend'))
      } catch {
        // Ignore.
      }
    }, 0)
  }
  destroy() {
    const intercept = this._interceptorState
    if (!intercept) return
    if (intercept.proto.open === intercept.wrappedOpen) {
      intercept.proto.open = intercept.origOpen
    }
    if (intercept.proto.send === intercept.wrappedSend) {
      intercept.proto.send = intercept.origSend
    }
    if (intercept.proto.setRequestHeader === intercept.wrappedSetHeader) {
      intercept.proto.setRequestHeader = intercept.origSetHeader
    }
    if (window.fetch === intercept.wrappedFetch) {
      window.fetch = intercept.origFetch
    }
    this._interceptorState = null
    this._interceptorInstalled = false
  }
}
