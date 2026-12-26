describe('sources', function () {
  let tool = eruda.get('sources')
  const find = (selector) => tool._$el.get(0).querySelector(selector)

  beforeEach(function () {
    eruda.show('sources')
  })

  // Luna schedules the first text render through a 16 ms throttle.
  function afterRender(check) {
    const observer = new MutationObserver(() => {
      if (!find('.luna-text-viewer-line-text')) return
      observer.disconnect()
      check()
    })
    observer.observe(tool._$el.get(0), { childList: true, subtree: true })
  }

  it('raw', function (done) {
    afterRender(() => {
      expect(find('.eruda-raw button')).toBeNull()
      expect(find('.eruda-raw').textContent).toContain('<button>example</button>')
      done()
    })
    tool.set('raw', '<button>example</button>')
  })

  it('shows the filename, keeps stack targets and toggles wrap in place', function (done) {
    afterRender(() => {
      checkWrap()
      done()
    })
    tool.set('js', 'let x = 1\nx++', '/dir/app.js?v=2#part')
    expect(find('.eruda-file-name').textContent).toBe('app.js')
  })

  it('colors long HTML previews, embedded styles and scripts without decoding entities', function (done) {
    afterRender(() => {
      const token = find('.eruda-keyword')
      expect(getComputedStyle(token).color).not.toBe(getComputedStyle(find('.eruda-code')).color)
      expect(find('.eruda-attribute').textContent).toBe('id')
      expect(find('.eruda-property').textContent).toBe('color')
      expect(find('.eruda-number').textContent).toBe('42')
      expect(find('.eruda-code').textContent).toContain('&lt;')
      expect(find('.eruda-code script')).toBeNull()
      done()
    })
    tool.set('html', '<div id="x">&lt;</div>\n<style>a{color:red}</style>\n<script>const x = 42</script>\n' + 'a'.repeat(31000))
  })

  function checkWrap() {
    const line = find('.luna-text-viewer-table-row .luna-text-viewer-line-number')
    expect(line.textContent.trim()).toBe('1')
    const wrap = find('.eruda-wrap')
    wrap.click()
    expect(wrap.getAttribute('aria-pressed')).toBe('false')
    expect(find('.eruda-viewport').classList.contains('eruda-nowrap')).toBe(true)
    expect(find('.luna-text-viewer-line-number')).toBe(line)
    wrap.click()
    expect(wrap.getAttribute('aria-pressed')).toBe('true')
  }
})
