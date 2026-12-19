import detectBrowser from 'licia/detectBrowser'
import detectOs from 'licia/detectOs'
import escape from 'licia/escape'
import { t } from '../lib/i18n'

const browser = detectBrowser()

export default [
  {
    name: 'Location',
    val() {
      return escape(location.href)
    },
  },
  {
    name: 'User Agent',
    val: navigator.userAgent,
  },
  {
    name: 'Device',
    val() {
      return [
        '<table><tbody>',
        `<tr><td class="eruda-device-key">${t('screen')}</td><td>${screen.width} × ${screen.height}</td></tr>`,
        `<tr><td>${t('viewport')}</td><td>${window.innerWidth} × ${window.innerHeight}</td></tr>`,
        `<tr><td>${t('pixel ratio')}</td><td>${window.devicePixelRatio}</td></tr>`,
        '</tbody></table>',
      ].join('')
    },
  },
  {
    name: 'System',
    val() {
      return [
        '<table><tbody>',
        `<tr><td class="eruda-system-key">${t('os')}</td><td>${detectOs()}</td></tr>`,
        `<tr><td>${t('browser')}</td><td>${browser.name} ${browser.version}</td></tr>`,
        '</tbody></table>',
      ].join('')
    },
  },
  {
    name: 'About',
    val: `<a href="https://github.com/masgzy/eruda-plus" target="_blank" rel="noreferrer noopener">eruda-plus v${VERSION}</a>`,
  },
]
