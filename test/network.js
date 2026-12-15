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
  })
})
