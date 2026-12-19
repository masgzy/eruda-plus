function matchesFilter(query, request) {
  const network = eruda.get('network')
  network._$search.val(query)
  network._onSearchInput()
  const matches = network._filterFn(request)
  network._$search.val('')
  network._onSearchInput()
  return matches
}

describe('network', function () {
  beforeEach(function () {
    eruda.show('network')
  })

  describe('request', function () {
    it('fetch with URL', function (done) {
      const network = eruda.get('network')
      network.clear()
      const url = new URL('/data.json', window.location.origin)

      fetch(url)
        .then(function () {
          setTimeout(function () {
            const requests = network.requests()
            expect(requests.length).toBeGreaterThan(0)
            expect(
              requests.some(function (request) {
                return request.url === url.href
              })
            ).toBe(true)
            network.clear()
            done()
          }, 500)
        })
        .catch(done.fail)
    })

    it('xhr', function (done) {
      $('.eruda-clear-xhr').click()
      util.ajax.get(window.location.toString(), function () {
        setTimeout(function () {
          expect($('.eruda-requests .luna-data-grid-node')).toHaveLength(1)
          done()
        }, 500)
      })
    })

    it('filters captured traffic by fields, ranges, and body text', function () {
      const request = {
        url: 'https://api.example.test/api/users',
        name: 'users',
        method: 'POST',
        type: 'application',
        subType: 'json',
        chipType: 'xhr',
        status: 404,
        time: 750,
        done: true,
        data: '{"query":"hello world"}',
        resTxt: '{"message":"access denied"}',
        reqHeaders: {
          Authorization: 'Bearer secret',
          'content-type': 'application/json',
        },
        resHeaders: { 'content-type': 'application/json', 'x-trace-id': 'abc123' },
      }

      expect(
        matchesFilter('method:POST host:api.example.test status:4xx duration:>=700 type:json', request)
      ).toBe(true)
      expect(matchesFilter('resBody:"access denied"', request)).toBe(true)
      expect(matchesFilter('reqHeader:/authorization: bearer secret/', request)).toBe(true)
      expect(matchesFilter('resHeader:x-trace-id', request)).toBe(true)
      expect(matchesFilter('reqType:application/json resType:application/json', request)).toBe(true)
      expect(matchesFilter('status:2xx', request)).toBe(false)
      expect(matchesFilter('-resBody:success', request)).toBe(true)
    })

    it('limits request-body filtering to the preview sample', function () {
      const request = {
        data: 'x'.repeat(100 * 1024) + 'needle',
        resTxt: '',
      }
      expect(matchesFilter('reqBody:needle', request)).toBe(false)
    })

    it('filters pending requests by state but excludes unfinished durations', function () {
      const request = { status: 'pending', time: 0, done: false }
      expect(matchesFilter('status:pending', request)).toBe(true)
      expect(matchesFilter('duration:>=0', request)).toBe(false)
    })

    it('fetch accepts URL objects with mock rules', function (done) {
      const network = eruda.get('network')
      const url = new URL('/__eruda_fetch_url_test__', window.location.href)
      network.mock({ pattern: url.href, body: '{"ok":true}' })

      window
        .fetch(url)
        .then(function (response) {
          expect(response.status).toBe(200)
          return response.json()
        })
        .then(function (body) {
          expect(body.ok).toBe(true)
          network.unmock(url.href)
          done()
        })
        .catch(function (err) {
          network.unmock(url.href)
          done.fail(err)
        })
    })

    it('creates bodyless mock responses for 204', function (done) {
      const network = eruda.get('network')
      const url = new URL('/__eruda_fetch_204_test__', window.location.href)
      network.mock({ pattern: url.href, status: 204, body: 'ignored' })

      window
        .fetch(url)
        .then(function (response) {
          expect(response.status).toBe(204)
          expect(response.body).toBe(null)
          network.unmock(url.href)
          done()
        })
        .catch(function (err) {
          network.unmock(url.href)
          done.fail(err)
        })
    })

    it('copies tuple-form request headers', function () {
      const detail = eruda.get('network')._detail
      detail._request = {
        reqHeaders: [['x-session-token', 'secret value']],
        resHeaders: [],
      }
      spyOn(detail, '_copyText')

      detail._copyHeaders('request')

      expect(detail._copyText).toHaveBeenCalledWith(
        'x-session-token: secret value'
      )
    })

    it('copies Headers instances into valid Fetch snippets', function () {
      const detail = eruda.get('network')._detail
      detail._request = {
        url: 'https://example.test/api',
        method: 'GET',
        reqHeaders: new Headers([['x-note', 'say "hello"']]),
      }
      spyOn(detail, '_copyText')

      detail._copyFetch()

      expect(detail._copyText).toHaveBeenCalled()
      expect(detail._copyText.calls.mostRecent().args[0]).toContain(
        '"x-note": "say \\"hello\\""'
      )
    })

    it('does not parse oversized response previews', function () {
      const detail = eruda.get('network')._detail
      const response = detail._responseHtml({
        type: 'text',
        status: 200,
        size: 2000000,
        resTxt: '{"large":true}',
        responseTruncated: true,
        resHeaders: { 'content-type': 'application/json' },
      })

      expect(response).toContain('data-response-length')
      expect(response).not.toContain('"large": true')
    })

    it('evicts old previews within the total response budget', function () {
      const network = eruda.get('network')
      const previousRequests = network._requests
      const previousResponseBytes = network._responseTextBytes
      const oldest = { startTime: 1, resTxt: '' }
      network._requests = { oldest }
      network._responseTextBytes = 0
      network._setResponseText(oldest, 'old'.repeat(100 * 1024), false)
      for (let i = 0; i < 50; i++) {
        const request = { startTime: i + 2, resTxt: '' }
        network._requests['request-' + i] = request
        network._setResponseText(request, 'x'.repeat(100 * 1024), false)
      }

      expect(network._responseTextBytes).toBeLessThanOrEqual(4 * 1024 * 1024)
      expect(oldest.responseEvicted).toBe(true)
      expect(oldest.resTxt).toBe('')
      network._requests = previousRequests
      network._responseTextBytes = previousResponseBytes
    })

    it('preserves optional xhr open arguments', function (done) {
      const network = eruda.get('network')
      const url = new URL('/__eruda_xhr_open_test__', window.location.href)
      network.mock({ pattern: url.href, status: 201, body: 'ok' })
      const xhr = new XMLHttpRequest()
      xhr.onload = function () {
        expect(xhr.status).toBe(201)
        network.unmock(url.href)
        done()
      }
      xhr.onerror = function () {
        network.unmock(url.href)
        done.fail(new Error('mocked XHR failed'))
      }
      xhr.open('GET', url.href, true, '', '')
      xhr.send()
    })
  })
})
