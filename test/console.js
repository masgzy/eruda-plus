describe('console', function () {
  let tool = eruda.get('console')
  tool.config.set('asyncRender', false)
  let $tool = $('.eruda-console')
  let logger = tool._logger

  function log(i) {
    return logs()[i].container
  }

  function logs() {
    return logger.displayLogs
  }

  beforeEach(function () {
    eruda.show().show('console')
    logger.clear(true)
  })

  describe('config', function () {
    let config = tool.config

    it('override console', function () {
      config.set('overrideConsole', true)
      console.log('test')
      expect($(log(0))).toContainText('test')
    })
  })

  describe('ui', function () {
    it('keeps one clickable location per frame and a compact source label', function () {
      const err = new Error('Profile')
      err.stack = 'Error: Profile\n    at load (https://example.org/app.js:12:3)'
      tool.error(err)
      const source = log(0).querySelector('.eruda-error-source')
      expect(source.textContent).toBe('app.js:12')
      expect(source.dataset.url).toBe('https://example.org/app.js')
      expect(log(0).querySelector('.luna-console-stack').textContent.trim())
        .toBe('at load (https://example.org/app.js:12:3)')
    })

    it('clear', function () {
      tool.log('test')
      $('.eruda-clear-console').click()
      expect($tool.find('.eruda-logs li')).toHaveLength(0)
    })

    it('level', function () {
      tool.log('test')
      tool.warn('test')
      expect(logs()).toHaveLength(2)
      $('.eruda-level[data-level="warning"]').click()
      expect(logs()).toHaveLength(1)
      const selected = () => $tool.find('.eruda-level.eruda-active')
      expect(selected().attr('data-level')).toBe('warning')
      $('.eruda-level[data-level="error"]').click()
      expect(selected().length).toBe(1)
      expect(selected().attr('data-level')).toBe('error')
      expect(logs()).toHaveLength(0)
      $('.eruda-level[data-level="all"]').click()
      expect(selected().attr('data-level')).toBe('all')
      expect(logs()).toHaveLength(2)
    })
  })

  describe('execute', function () {
    let input = $tool.find('textarea')[0]

    function key(options) {
      const event = new KeyboardEvent(
        'keydown',
        Object.assign({ key: 'Enter', bubbles: true, cancelable: true }, options)
      )
      input.dispatchEvent(event)
      return event
    }

    afterEach(function () {
      tool._hideInput()
      input.value = ''
    })

    it('js', function () {
      $tool.find('textarea').val('1+2')
      $('.eruda-execute').click()
      expect($(log(1))).toContainText('3')
    })

    it('executes Enter and retains focus for the next command', function () {
      input.focus()
      spyOn(input, 'focus').and.callThrough()
      input.value = '6 * 7'
      expect(key().defaultPrevented).toBe(true)
      expect($(log(1))).toContainText('42')
      expect(input.value).toBe('')
      expect(input.focus).toHaveBeenCalled()
      expect(document.activeElement).toBe(input)
    })

    it('preserves Shift+Enter and IME composition', function () {
      input.value = '1 + 2'
      expect(key({ shiftKey: true }).defaultPrevented).toBe(false)
      expect(key({ isComposing: true }).defaultPrevented).toBe(false)
      expect(key({ keyCode: 229 }).defaultPrevented).toBe(false)
      expect(logs()).toHaveLength(0)
      expect(input.value).toBe('1 + 2')
    })

    it('does not evaluate blank commands', function () {
      input.value = '  '
      key()
      expect(logs()).toHaveLength(0)
    })

    it('collapses the editor with Escape without erasing the draft', function () {
      input.focus()
      input.value = 'draft'
      key({ key: 'Escape' })
      expect($tool.find('.eruda-js-input')).not.toHaveClass('eruda-active')
      expect(input.value).toBe('draft')
      expect(logs()).toHaveLength(0)
    })
  })

  describe('events', function () {
    it('log', function () {
      let sum = 0
      function add(num) {
        sum += num
      }
      tool.on('log', add)
      tool.log(5)
      expect(sum).toBe(5)
      tool.log(6)
      expect(sum).toBe(11)
      tool.off('log', add)
      tool.log(1)
      expect(sum).toBe(11)
    })
  })
})
