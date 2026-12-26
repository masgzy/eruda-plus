describe('resources', function () {
  let $tool = $('.eruda-resources')

  beforeEach(function () {
    eruda.show('resources')
  })

  describe('localStorage', function () {
    it('show', function () {
      localStorage.clear()
      localStorage.setItem('testKey', 'testVal')
    })

    it('clear', function () {
      $tool.find('.eruda-local-storage .eruda-clear-storage').click()
    })
  })

  describe('sessionStorage', function () {
    it('show', function () {
      sessionStorage.clear()
      sessionStorage.setItem('testKey', 'testVal')
    })

    it('clear', function () {
      $tool.find('.eruda-session-storage .eruda-clear-storage').click()
    })
  })

  describe('SVG images', function () {
    let fixture
    let tool
    beforeEach(function () {
      tool = eruda.get('resources')
      fixture = document.createElement('div')
      document.body.appendChild(fixture)
    })
    afterEach(function () {
      fixture.remove()
      tool.refreshSvg()
    })

    it('resolves sprite references and uses isolated img previews', function () {
      fixture.innerHTML = '<svg><symbol id="test-star"><path d="M0 0"/></symbol></svg>' +
        '<svg id="test-icon"><use href="#test-star"/></svg>'
      tool.refreshSvg()
      const index = tool._svgImages.findIndex(item => item.xml && item.xml.includes('test-icon'))
      expect(index).not.toBe(-1)
      const item = tool._svgImages[index]
      expect(item.xml).toContain('<symbol')
      const list = tool._$svg.get(0)
      expect(list.querySelector('svg')).toBeNull()
      expect(list.querySelector('img[data-index="' + index + '"]').src).toBe(item.src)
    })

    it('deduplicates data URLs across DOM, CSS and open shadow roots', function () {
      const src = 'data:image/svg+xml,%3Csvg%20id%3D%22fixture-icon%22%2F%3E'
      fixture.style.backgroundImage = 'url("' + src + '")'
      const shadow = fixture.attachShadow({ mode: 'open' })
      shadow.innerHTML = '<img src="' + src + '"><svg id="test-shadow-icon"></svg>'
      tool.refreshSvg()
      expect(tool._svgImages.filter(item => item.src === src).length).toBe(1)
      expect(tool._svgImages.some(item => item.xml && item.xml.includes('test-shadow-icon'))).toBe(true)
    })
  })

  it('gives both stores taller grids at every scale', function () {
    const resources = eruda.get('resources')
    for (const store of [resources._localStorage, resources._sessionStorage]) {
      const grid = store._dataGrid
      expect(grid.getOption('minHeight')).toBeGreaterThan(60)
      const max = grid.getOption('maxHeight')
      expect(max).toBeGreaterThan(223)
      store._updateGridHeight(1.5)
      expect(grid.getOption('maxHeight')).toBe(max * 1.5)
      store._updateGridHeight(1)
    }
  })

  describe('cookie', function () {
    it('show', function () {
      util.cookie.set('testKey', 'testVal')
      $tool.find('.eruda-refresh-cookie').click()
    })

    it('clear', function () {
      $tool.find('.eruda-clear-cookie').click()
    })
  })
})
