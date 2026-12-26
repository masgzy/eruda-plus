import Tool from '../DevTools/Tool'
import LunaObjectViewer from 'luna-object-viewer'
import Settings from '../Settings/Settings'
import ajax from 'licia/ajax'
import copy from 'licia/copy'
import each from 'licia/each'
import isStr from 'licia/isStr'
import escape from 'licia/escape'
import truncate from 'licia/truncate'
import replaceAll from 'licia/replaceAll'
import highlight from 'licia/highlight'
import LunaTextViewer from 'luna-text-viewer'
import evalCss from '../lib/evalCss'
import emitter from '../lib/emitter'
import { t } from '../lib/i18n'
import { classPrefix as c } from '../lib/util'

export default class Sources extends Tool {
  constructor() {
    super()

    this._style = evalCss(require('./Sources.scss'))

    this.name = 'sources'
    this._showLineNum = true
    this._wrap = true
  }
  init($el, container) {
    super.init($el)

    this._container = container
    this._bindEvent()
    this._initCfg()

    emitter.on(emitter.I18N, this._onI18n)
  }
  destroy() {
    this._disposed = true
    if (this._viewer) this._viewer.destroy()
    emitter.off(emitter.I18N, this._onI18n)
    super.destroy()

    evalCss.remove(this._style)
    this._rmCfg()
  }
  set(type, val, url) {
    const request = (this._request = {})
    this._isFetchingData = false
    if (type === 'img') {
      this._isFetchingData = true

      const img = new Image()

      const self = this

      img.onload = function () {
        if (self._disposed || self._request !== request) return
        self._isFetchingData = false
        self._data = {
          type: 'img',
          val: {
            width: this.width,
            height: this.height,
            src: val,
          },
        }

        self._render()
      }
      img.onerror = function () {
        if (self._request !== request) return
        self._isFetchingData = false
      }

      img.src = val

      return
    }

    this._data = { type, val, url }

    this._render()

    return this
  }
  show() {
    super.show()

    if (!this._data && !this._isFetchingData) {
      this._renderDef()
    }

    return this
  }
  _renderDef() {
    if (typeof this._html === 'string') {
      this._data = {
        type: 'html',
        val: this._html,
        url: location.href,
      }

      return this._render()
    }

    if (this._isGettingHtml) return
    this._isGettingHtml = true

    ajax({
      url: location.href,
      success: (data) => (this._html = data),
      error: () => (this._html = t('Sorry, unable to fetch source code:(')),
      complete: () => {
        this._isGettingHtml = false
        if (!this._disposed && !this._data && !this._isFetchingData && this.active) {
          this._renderDef()
        }
      },
      dataType: 'raw',
    })
  }
  _onI18n = () => {
    if (this._data) this._render()
  }
  _bindEvent() {
    this._container.on('showTool', (name, lastTool) => {
      if (name !== this.name && lastTool.name === this.name) {
        delete this._data
      }
    })
  }
  _rmCfg() {
    const cfg = this.config

    const settings = this._container.get('settings')

    if (!settings) return

    settings.remove(cfg, 'showLineNum').remove('Sources')
  }
  _initCfg() {
    const cfg = (this.config = Settings.createCfg('sources', {
      showLineNum: true,
    }))

    if (!cfg.get('showLineNum')) this._showLineNum = false

    cfg.on('change', (key, val) => {
      switch (key) {
        case 'showLineNum':
          this._showLineNum = val
          return
      }
    })

    const settings = this._container.get('settings')
    settings
      .text('Sources')
      .switch(cfg, 'showLineNum', 'Show Line Numbers')
      .separator()
  }
  _render() {
    this._isInit = true

    const data = this._data

    switch (data.type) {
      case 'html':
      case 'js':
      case 'css':
      case 'raw':
        return this._renderCode()
      case 'img':
        return this._renderImg()
      case 'object':
        return this._renderObj()
      case 'iframe':
        return this._renderIframe()
    }
  }
  _renderImg() {
    const { width, height, src } = this._data.val

    this._renderHtml(`<div class="${c('image')}">
      <div class="${c('breadcrumb')}">${escape(truncate(src, 200))}</div>
      <div class="${c('img-container')}" data-exclude="true">
        <img src="${escape(src)}">
      </div>
      <div class="${c('img-info')}">${escape(width)} × ${escape(height)}</div>
    </div>`)
  }
  _renderCode() {
    const data = this._data
    const raw = data.type === 'raw'
    const ext = raw ? 'txt' : data.type
    const name = (data.url || '').split(/[?#]/)[0].split('/').pop() ||
      (data.type === 'html' ? 'index.html' : `source.${ext}`)
    const source = String(data.val == null ? '' : data.val)
    const len = source.length
    const preview = len > MAX_RAW_LEN ? truncate(source, MAX_RAW_LEN) : source
    const lines = preview.split('\n').length
    const status = len > MAX_RAW_LEN ? t('Preview truncated') : t('Read only')
    this._renderHtml(
      `<div class="${c('editor')}">
        <div class="${c('editor-bar')}">
          <span class="${c('file-name')}">${escape(name)}</span>
          <button type="button" class="${c('wrap')}" aria-pressed="${this._wrap}">${t('Wrap')}</button>
          <button type="button" class="${c('copy-source')}">${t('copy')}</button>
        </div>
        <div class="${c('viewport')}">
          <div class="${c(raw ? 'raw' : 'code')}" data-type="${data.type}"></div>
        </div>
        <div class="${c('editor-status')}">
          <span>${ext.toUpperCase()}</span><span>${t('Lines')}: ${lines}</span><span>${status}</span>
        </div>
      </div>`,
      false
    )
    const root = this._$el.get(0)
    const wrap = root.querySelector(c('.wrap'))
    const viewport = root.querySelector(c('.viewport'))
    const syncWrap = () => {
      viewport.classList.toggle(c('nowrap'), !this._wrap)
      wrap.setAttribute('aria-pressed', String(this._wrap))
    }
    syncWrap()
    wrap.onclick = () => {
      this._wrap = !this._wrap
      syncWrap()
    }
    root.querySelector(c('.copy-source')).onclick = () => {
      try {
        if (copy(source) === false) return this._container.notify(t('copyFailed'))
        this._container.notify(t('Copied'), { icon: 'success' })
      } catch {
        this._container.notify(t('copyFailed'))
      }
    }
    let code = preview

    // If source code too big, don't process it.
    if (!raw && len < MAX_BEAUTIFY_LEN) {
      code = highlight(code, data.type, {
        comment: '',
        string: '',
        number: '',
        keyword: '',
        operator: '',
      })
      each(['comment', 'string', 'number', 'keyword', 'operator'], (type) => {
        code = replaceAll(code, `class="${type}"`, `class="${c(type)}"`)
      })
    } else {
      code = escape(code)
    }

    this._viewer = new LunaTextViewer(viewport.firstElementChild, {
      text: code,
      escape: false,
      wrapLongLines: true,
      showLineNumbers: lines <= MAX_LINE_NUMS && this._showLineNum,
    })
  }
  _renderObj() {
    // Using cache will keep binding events to the same elements.
    this._renderHtml(`<ul class="${c('json')}"></ul>`, false)

    let val = this._data.val

    try {
      if (isStr(val)) {
        val = JSON.parse(val)
      }
    } catch {
      // No op
    }

    const objViewer = new LunaObjectViewer(
      this._$el.find('.eruda-json').get(0),
      {
        unenumerable: true,
        accessGetter: true,
        prototype: false,
      }
    )
    objViewer.set(val)
  }
  _renderIframe() {
    this._renderHtml(`<iframe src="${escape(this._data.val)}"></iframe>`)
  }
  _renderHtml(html, cache = true) {
    if (cache && html === this._lastHtml) return
    if (this._viewer) this._viewer.destroy()
    this._viewer = null
    this._lastHtml = html
    this._$el.html(html)
    // Need setTimeout to make it work
    setTimeout(() => (this._$el.get(0).scrollTop = 0), 0)
  }
}

const MAX_BEAUTIFY_LEN = 30000
const MAX_LINE_NUMS = 3000
const MAX_RAW_LEN = 100000
