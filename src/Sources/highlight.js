import escape from 'licia/escape'
import { classPrefix as c } from '../lib/util'

// Luna renders each line separately. Never leave a span open across rows.
function paint(type, text) {
  const start = `<span class="${c(type)}">`
  return escape(text).replace(/[^\n]+/g, (line) => start + line + '</span>')
}

const keywords = /^(?:async|await|break|case|catch|class|const|continue|debugger|default|delete|do|else|export|extends|false|finally|for|from|function|if|import|in|instanceof|let|new|null|of|return|static|super|switch|this|throw|true|try|typeof|undefined|var|void|while|yield)$/
const js = /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`|[\w$]+|[=<>!+*/%&|?:.-]+/g
const css = /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[\da-f]+\b|[\w@%-]+/gi
const html = /<!--[\s\S]*?(?:-->|$)|<\/?[!\w](?:"[^"]*"|'[^']*'|[^'"<>])*>/g

function scan(text, pattern, render) {
  let result = ''
  let end = 0
  text.replace(pattern, (token, index) => {
    result += escape(text.slice(end, index)) + render(token, index)
    end = index + token.length
    return token
  })
  return result + escape(text.slice(end))
}

function script(text, style) {
  return scan(text, style ? css : js, (token, index) => {
    if (/^\/[/*]/.test(token)) return paint('comment', token)
    if (/^["'`]/.test(token)) return paint('string', token)
    if (/^[\d#]/.test(token)) return paint('number', token)
    if (style) {
      return paint(text[index + token.length] === ':' ? 'property' : 'keyword', token)
    }
    if (keywords.test(token)) return paint('keyword', token)
    if (/^[^\w$]/.test(token)) return paint('operator', token)
    return text[index + token.length] === '(' ? paint('call', token) : token
  })
}

export default function highlight(text, type) {
  if (type !== 'html') return script(text, type === 'css')
  let end = 0
  let result = ''
  let match
  html.lastIndex = 0
  while ((match = html.exec(text))) {
    const tag = match[0]
    result += escape(text.slice(end, match.index))
    end = html.lastIndex
    if (tag.indexOf('<!--') === 0) {
      result += paint('comment', tag)
      continue
    }
    result += scan(tag, /<\/?[!\w:.-]+|"[^"]*"|'[^']*'|[\w:.-]+|\/?>/g, (part) => {
      if (/^["']/.test(part)) return paint('string', part)
      return paint(/^[</>]/.test(part) ? 'keyword' : 'attribute', part)
    })
    const embedded = /^<(style|script)\b/i.exec(tag)
    if (!embedded) continue
    const style = embedded[1].toLowerCase() === 'style'
    const closing = style ? /<\/style\s*>/gi : /<\/script\s*>/gi
    closing.lastIndex = end
    const close = closing.exec(text)
    const until = close ? close.index : text.length
    result += script(text.slice(end, until), style)
    end = html.lastIndex = until
  }
  return result + escape(text.slice(end))
}
