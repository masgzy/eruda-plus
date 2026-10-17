import { Underline } from '@theojs/lumen'
import DefaultTheme from 'vitepress/theme'
import { inBrowser } from 'vitepress'

import LiveDemo from './LiveDemo.vue'

import '@theojs/lumen/style'
import './custom.css'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    // <Underline /> renders the hero text with the ink-brush stroke
    // (EasyTier's signature "那一抹墨").
    app.component('Underline', Underline)
    // <LiveDemo /> embeds a real eruda-plus console on the home page.
    app.component('LiveDemo', LiveDemo)
  },
  setup() {
    if (!inBrowser) return

    // In-page anchors (hero "在线体验" button) get a smooth scroll, and
    // when the target is the live demo we pulse its bar so the user sees
    // where the actions live. VitePress only intercepts router links,
    // not bare "#hash" hero buttons — and a plain jump feels abrupt.
    document.addEventListener('click', (e) => {
      const a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null
      if (!a) return
      const id = a.getAttribute('href').slice(1)
      if (!id) return
      const target = document.getElementById(id)
      if (!target) return
      e.preventDefault()
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
      // The demo component listens for this (decoupled from Vue internals).
      window.dispatchEvent(new CustomEvent('eruda-plus:pulse-demo'))
    })
  },
}
