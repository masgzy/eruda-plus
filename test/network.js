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
