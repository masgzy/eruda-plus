<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import { erudaBundlePath } from './erudaBundle.js'

// ---------------------------------------------------------------------------
// LiveDemo — a real eruda-plus console embedded on the home page.
//
// - No iframe: the script is injected into this document directly, so the
//   console can use the full screen width on any device.
// - The entry is a full-width horizontal bar that blends into the page
//   (no card, no border box); tapping it expands the actions downward
//   with a native grid-rows transition plus a WAAPI button stagger.
//   (User feedback: a plain dropdown felt out of place.)
// - anime.js v4 was evaluated for this (latest stable 4.x, ~6KB gz for
//   the used subset). The animations we need are two CSS transitions and
//   one stagger, so we ship zero extra dependencies and write them by
//   hand. Morphicons (guillermolg00) is React-only, hence the hand-made
//   CSS morph icon below.
// ---------------------------------------------------------------------------

const open = ref(false)
const ready = ref(false)

// The component is shared by the zh root and /en/ pages; follow the site
// language instead of showing Chinese labels on the English site.
const EN = () => typeof location !== 'undefined' && location.pathname.startsWith('/en')

const JS_URL = `${import.meta.env.BASE_URL}${erudaBundlePath}`

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-eruda-plus]')
    if (existing) return resolve()
    const s = document.createElement('script')
    s.src = src
    s.dataset.erudaPlus = 'true'
    s.onload = resolve
    s.onerror = () => reject(new Error('failed to load eruda.js'))
    document.head.appendChild(s)
  })
}

async function boot() {
  try {
    await loadScript(JS_URL)
    const eruda = window.eruda
    if (!eruda) return

    if (!eruda._isInit) {
      eruda.init()
      // Give the demo its own browser position default (bottom-right).
      eruda.position({ x: window.innerWidth - 60, y: window.innerHeight - 80 })
    }
    ready.value = true
  } catch (e) {
    console.error('[LiveDemo]', e)
  }
}

onMounted(() => {
  boot()
  // The theme dispatches this when the hero "在线体验" button is clicked.
  window.addEventListener('eruda-plus:pulse-demo', pulse)
})
onUnmounted(() => window.removeEventListener('eruda-plus:pulse-demo', pulse))

// ---- demo actions ---------------------------------------------------------

function withNetwork(name, fn) {
  const eruda = window.eruda
  const network = eruda && eruda.get && eruda.get('network')
  if (!network) return
  fn(network, eruda)
}

const groups = [
  {
    name: ['控制台', 'Console'],
    tests: [
      {
        label: ['打印各种数据类型', 'Log various types'],
        toast: ['已打印 · 打开控制台查看', 'Logged · open the console to view'],
        run() {
          console.log('普通字符串', 'hello eruda-plus')
          console.info('数字与数组', 42, [1, 2, 3])
          console.warn('警告信息：性能可能受影响')
          console.log('对象', { name: 'eruda-plus', version: '0.3.0', nested: { ok: true } })
          console.log('DOM 节点', document.body)
        },
      },
      {
        label: ['console.error 调用栈', 'console.error stack'],
        toast: ['错误已记录 · 打开控制台查看调用栈', 'Error logged · open the console for the stack'],
        run() {
          console.error('Something went wrong while rendering widgets')
        },
      },
      {
        label: ['console.time / count', 'console.time / count'],
        toast: ['计时完成 · 打开控制台查看', 'Timer done · open the console to view'],
        run() {
          console.time('demo-timer')
          let sum = 0
          for (let i = 0; i < 1e6; i++) sum += i
          console.timeEnd('demo-timer')
          console.count('demo-counter')
        },
      },
    ],
  },
  {
    name: ['异常', 'Errors'],
    tests: [
      {
        label: ['未捕获异常（Uncaught）', 'Uncaught exception'],
        toast: ['异常已抛出 · 控制台查看 Uncaught 堆栈', 'Thrown · check the Uncaught stack in the console'],
        run() {
          setTimeout(() => {
            // eslint-disable-next-line no-undef
            nullReferenceDemo()
          }, 50)
        },
      },
      {
        label: ['未捕获的 Promise 拒绝', 'Unhandled promise rejection'],
        toast: ['Promise 已拒绝 · 控制台查看 Uncaught (in promise)', 'Rejected · check "Uncaught (in promise)" in the console'],
        run() {
          Promise.reject(new Error('network timeout after 3000ms'))
        },
      },
    ],
  },
  {
    name: ['网络', 'Network'],
    tests: [
      {
        label: ['XHR 请求（200）', 'XHR request (200)'],
        net: true,
        toast: ['XHR 已发送 · 点开悬浮球看网络面板', 'XHR sent · open the floating ball to see it in Network'],
        run() {
          const xhr = new XMLHttpRequest()
          xhr.open('GET', `${import.meta.env.BASE_URL}eruda.js?t=${Date.now()}`, true)
          xhr.send()
        },
      },
      {
        label: ['fetch 请求（404）', 'fetch request (404)'],
        net: true,
        toast: ['fetch 已发送 · 网络面板查看 404', 'fetch sent · see the 404 in the Network panel'],
        run() {
          fetch(`${import.meta.env.BASE_URL}not-found-demo.json`).catch(() => {})
        },
      },
      {
        label: ['屏蔽请求（403）', 'Block request (403)'],
        net: true,
        toast: ['已屏蔽请求 · 网络面板查看 403', 'Blocked · see the 403 in the Network panel'],
        run: () =>
          withNetwork('block', (network) => {
            network.block('/blocked-demo')
            fetch(`${import.meta.env.BASE_URL}blocked-demo`).catch(() => {})
          }),
      },
      {
        label: ['Mock 响应（500）', 'Mock response (500)'],
        net: true,
        toast: ['已 Mock 为 500 · 网络面板查看', 'Mocked as 500 · see it in the Network panel'],
        run: () =>
          withNetwork('mock', (network) => {
            network.mock({
              url: '/mock-demo',
              response: { status: 500, body: '{"code":500,"message":"mocked server error"}' },
            })
            fetch(`${import.meta.env.BASE_URL}mock-demo`).catch(() => {})
          }),
      },
      {
        label: ['Slow 3G 节流下载', 'Slow 3G throttled download'],
        net: true,
        toast: ['Slow 3G 已开启 · 网络面板查看时序', 'Slow 3G on · check the timing in the Network panel'],
        run: () =>
          withNetwork('throttle', (network) => {
            network.throttle('slow3g')
            fetch(`${import.meta.env.BASE_URL}eruda.js?t=${Date.now()}`)
              .then((r) => r.text())
              .then(() => network.throttle('none'))
              .catch(() => network.throttle('none'))
          }),
      },
    ],
  },
]

// ---- interaction ----------------------------------------------------------

// Pick from a [zh, en] pair based on the current site language.
function pick(v) {
  return Array.isArray(v) ? (EN() ? v[1] : v[0]) : v
}

const barEl = ref(null)
const wrapEl = ref(null)

function toggle() {
  open.value = !open.value
  if (open.value) nextFrame(staggerButtons)
}

function nextFrame(fn) {
  requestAnimationFrame(() => requestAnimationFrame(fn))
}

function staggerButtons() {
  // Respect the OS "reduce motion" preference: no stagger at all.
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const root = wrapEl.value
  if (!root || typeof root.animate !== 'function') return
  const buttons = root.querySelectorAll('.demo-btn')
  buttons.forEach((btn, i) => {
    btn.animate(
      [
        { opacity: 0, transform: 'translateY(-6px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 240, delay: 60 + i * 32, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)', fill: 'backwards' }
    )
  })
}

function openConsole() {
  const eruda = window.eruda
  if (eruda) eruda.show()
}

function run(test) {
  if (test.net && !ready.value) {
    showToast(EN() ? 'eruda is still loading, please wait…' : 'eruda 还在加载中，请稍候…')
    return
  }
  try {
    test.run()
  } catch (e) {
    showToast((EN() ? 'Failed: ' : '执行失败：') + e.message)
    return
  }
  if (test.toast) showToast(pick(test.toast))
}

// Page-level toast (outside the console), so every action gives feedback
// even before the user has discovered the floating button.
const toast = ref('')
let toastTimer = 0
function showToast(msg) {
  toast.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 2200)
}

defineExpose({
  pulse,
})

function pulse() {
  // Used by the "在线体验" hero button: flash the bar so users see
  // where the actions live.
  open.value = true
  nextFrame(staggerButtons)
  const el = barEl.value
  if (!el) return
  el.classList.remove('pulse')
  // Force reflow so the animation restarts on repeated clicks.
  void el.offsetWidth
  el.classList.add('pulse')
  el.addEventListener('animationend', () => el.classList.remove('pulse'), { once: true })
}
</script>

<template>
  <div class="live-demo">
    <button ref="barEl" class="demo-bar" type="button" :aria-expanded="open" @click="toggle">
      <span class="demo-dot" :class="ready ? 'ok' : 'loading'"></span>
      <span class="demo-title">{{ pick(['功能测试', 'Test']) }}{{ ready ? '' : pick([' · 加载中', ' · loading']) }}</span>
      <span class="demo-hint">
        {{ open
          ? pick(['点击动作，然后打开右下角悬浮球观察', 'Run an action, then open the floating ball to inspect'])
          : pick(['模拟日志 / 异常 / 弱网 / Mock', 'Simulate logs / errors / slow networks / mocks']) }}
      </span>
      <span class="demo-morph" :class="{ open }" aria-hidden="true"><i></i><i></i></span>
    </button>

    <div ref="wrapEl" class="demo-wrap" :class="{ open }">
      <div class="demo-clip">
        <div class="demo-groups">
          <section v-for="g in groups" :key="g.name[0]" class="demo-group">
            <div class="demo-group-name">{{ pick(g.name) }}</div>
            <div class="demo-group-btns">
              <button
                v-for="tst in g.tests"
                :key="tst.label[0]"
                type="button"
                class="demo-btn"
                :disabled="tst.net && !ready"
                @click="run(tst)"
              >
                {{ pick(tst.label) }}
              </button>
            </div>
          </section>
        </div>
        <div class="demo-foot">
          {{ pick(['悬浮球就在页面右下角 ——', 'The floating ball sits at the bottom-right corner —']) }}
          <a href="javascript:void(0)" @click.prevent="openConsole">{{ pick(['点这里直接打开控制台', 'click here to open the console']) }}</a>
        </div>
      </div>
    </div>

    <Teleport to="body">
      <Transition name="demo-toast">
        <div v-if="toast" class="demo-toast">{{ toast }}</div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.live-demo {
  margin-top: 14px;
}

/* --- the bar: full-width, blends into the page, no card chrome ---------- */
.demo-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 13px 14px;
  border: none;
  border-top: 1px solid var(--vp-c-divider);
  border-bottom: 1px solid var(--vp-c-divider);
  background: transparent;
  cursor: pointer;
  text-align: left;
  transition: background 0.25s;
}
.demo-bar:hover {
  background: var(--vp-c-bg-soft);
}
.demo-bar:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: -2px;
}
.demo-bar.pulse {
  animation: demo-bar-pulse 1.1s ease-out 2;
}
@keyframes demo-bar-pulse {
  0% {
    background: var(--vp-c-brand-soft);
  }
  100% {
    background: transparent;
  }
}

.demo-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--vp-c-text-3);
}
.demo-dot.loading {
  animation: demo-blink 1.2s ease-in-out infinite;
}
.demo-dot.ok {
  background: #3dd68c;
  box-shadow: 0 0 0 0 rgba(61, 214, 140, 0.7);
  animation: demo-breath 2.4s ease-in-out infinite;
}
@keyframes demo-blink {
  0%,
  100% {
    opacity: 0.35;
  }
  50% {
    opacity: 1;
  }
}
@keyframes demo-breath {
  0% {
    box-shadow: 0 0 0 0 rgba(61, 214, 140, 0.55);
  }
  70% {
    box-shadow: 0 0 0 7px rgba(61, 214, 140, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(61, 214, 140, 0);
  }
}

.demo-title {
  flex: none;
  font-size: 14px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}
.demo-hint {
  flex: 1;
  min-width: 0;
  font-size: 12.5px;
  color: var(--vp-c-text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* plus → x morph icon (two bars, the vertical one rotates away) --------- */
.demo-morph {
  position: relative;
  flex: none;
  width: 22px;
  height: 22px;
}
.demo-morph i {
  position: absolute;
  left: 3px;
  right: 3px;
  top: 10px;
  height: 2px;
  border-radius: 1px;
  background: var(--vp-c-text-2);
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}
.demo-morph i:first-child {
  transform: rotate(90deg);
}
.demo-morph.open i:first-child {
  transform: rotate(0deg);
}
.demo-morph.open i:last-child {
  transform: rotate(180deg);
}

/* --- expansion: grid-rows trick keeps it height-agnostic --------------- */
.demo-wrap {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.38s cubic-bezier(0.4, 0, 0.2, 1);
}
.demo-wrap.open {
  grid-template-rows: 1fr;
}
.demo-clip {
  overflow: hidden;
  min-height: 0;
}
.demo-groups {
  padding: 16px 2px 4px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.demo-group-name {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--vp-c-text-3);
  text-transform: uppercase;
  margin-bottom: 8px;
}
.demo-group-btns {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 8px;
}
.demo-btn {
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: 13px;
  cursor: pointer;
  text-align: center;
  transition: border-color 0.2s, color 0.2s;
}
.demo-btn:hover:not(:disabled) {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}
.demo-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.demo-foot {
  padding: 12px 2px 16px;
  font-size: 12.5px;
  color: var(--vp-c-text-3);
}
.demo-foot a {
  color: var(--vp-c-brand-1);
  text-decoration: none;
}

/* --- page toast --------------------------------------------------------- */
.demo-toast {
  position: fixed;
  left: 50%;
  bottom: 34px;
  transform: translateX(-50%);
  z-index: 1000;
  background: #3c4043;
  color: #e8eaed;
  font-size: 13px;
  line-height: 1.5;
  padding: 10px 18px;
  border-radius: 6px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
  pointer-events: none;
  max-width: calc(100vw - 40px);
}
.demo-toast-enter-active,
.demo-toast-leave-active {
  transition: opacity 0.2s, transform 0.2s;
}
.demo-toast-enter-from,
.demo-toast-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(10px);
}

@media (max-width: 640px) {
  .demo-group-btns {
    grid-template-columns: repeat(2, 1fr);
  }
  .demo-hint {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .demo-wrap,
  .demo-morph i,
  .demo-dot.loading,
  .demo-dot.ok {
    transition: none;
    animation: none;
  }
}
</style>
