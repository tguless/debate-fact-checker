// Mount only on a public entry view. Unmounting removes the entire tag context.
const site = 'debate.paperiq.ai'
const pages = ["/"]
const key = 'public-visit-choice-v1'
const lifetime = 180 * 86400000

function privateBrowser() {
  return navigator.doNotTrack === '1' ||
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true
}

function forgetCookies() {
  for (const item of document.cookie.split(';')) {
    const name = item.trim().split('=')[0]
    if (name === 'pv_ga' || name?.startsWith('pv_ga_')) {
      document.cookie = name + '=; Path=/; Max-Age=0; SameSite=Lax; Secure'
    }
  }
}

function choice() {
  try {
    const [answer, saved] = (localStorage.getItem(key) || '').split(':')
    const age = Date.now() - Number(saved)
    if (age >= 0 && age < lifetime && (answer === 'yes' || answer === 'no')) return answer
  } catch { /* No persistent storage means no automatic opt-in. */ }
  return ''
}

// Never forward an external path, search term, arbitrary hostname or campaign parameter.
function source() {
  const allowed = ['google.com', 'bing.com', 'duckduckgo.com', 'yahoo.com',
    'linkedin.com', 'instagram.com', 'facebook.com', 't.co', 'x.com', 'reddit.com',
    'youtube.com', 'chatgpt.com', 'pomsoft.net', 'eyesense.ai', 'paperiq.ai']
  try {
    const from = new URL(document.referrer)
    const host = from.hostname.replace(/^www\./, '')
    if (host !== site && allowed.includes(host)) return 'https://' + host + '/'
  } catch { /* No referrer. */ }
  return ''
}

export function mountPublicVisit() {
  if (window.top !== window || location.protocol !== 'https:' || location.hostname !== site ||
      !pages.includes(location.pathname) || document.getElementById('public-visit-options')) return
  if (privateBrowser()) {
    forgetCookies()
    return
  }
  const container = document.createElement('aside')
  container.id = 'public-visit-options'
  container.setAttribute('aria-label', 'Optional analytics')
  container.style.cssText = 'position:fixed;bottom:max(12px,env(safe-area-inset-bottom));left:12px;z-index:2147483000;width:auto;max-width:calc(100vw - 24px);margin:0;padding:0'
  const panel = container.attachShadow({ mode: 'open' })
  // Static copy only. No page content or input values enter the consent panel.
  panel.innerHTML = `
    <style>
      :host{color-scheme:light}
      [hidden]{display:none!important}
      *{box-sizing:border-box}
      section,button{font:13px/1.45 system-ui,sans-serif;color:#172b40;background:white;text-align:left}
      section{width:335px;max-width:100%;padding:14px 16px;border:1px solid #cbd5e1;border-radius:14px;box-shadow:0 6px 28px #0f172a20;max-height:50vh;overflow:auto}
      p{margin:3px 0 8px}
      summary,button{cursor:pointer}
      summary{color:#385473;font-weight:550}
      details p{font-size:12px;margin-top:7px}
      div{display:flex;gap:8px;margin-top:11px}
      button{font-weight:600;border-radius:8px;border:1px solid #bdcbd9;padding:7px 11px;text-align:center}
      div button{flex:1}
      button:hover{background:#eef4fa;border-color:#627c98}
      button:focus-visible,summary:focus-visible{outline:3px solid #3871be;outline-offset:2px}
      #change{font-size:12px;border-radius:18px;padding:5px 11px;box-shadow:0 2px 7px #0f172a12}
    </style>
    <button type="button" id="change" hidden>Analytics</button>
    <section>
      <strong>Optional analytics</strong>
      <p>Allow Google Analytics cookies to measure visits to this public page? </p>
      <details><summary>What gets shared</summary>
        <p>Google receives the public page name, a browser identifier, device information and, when recognized, the referring site. Your browser connects to Google using its IP address. Advertising features are off.</p>
        <p>We leave out form entries, account details, URL parameters and private work. Your choice stays on this site for up to 180 days. Use Analytics to change it anytime.</p>
      </details>
      <div><button id="no" type="button">No thanks</button><button id="yes" type="button">Allow analytics</button></div>
    </section><slot></slot>`
  const button = (id: string) => panel.querySelector<HTMLButtonElement>('#' + id)!
  const change = button('change')
  const section = panel.querySelector('section')!
  let frame: HTMLIFrameElement | undefined
  function stop() {
    frame?.remove()
    frame = undefined
  }
  function display(value: string) {
    const allowed = value === 'yes' && !privateBrowser() && pages.includes(location.pathname)
    if (allowed && !frame) {
      frame = document.createElement('iframe')
      // The frame needs layout. A display:none document can trigger GA's
      // automatic scroll measurement immediately on legacy data streams.
      frame.setAttribute('aria-hidden', 'true')
      frame.tabIndex = -1
      frame.style.cssText = 'position:absolute;opacity:0;pointer-events:none;width:1px;height:1px;border:none;top:0;left:0'
      frame.title = 'Consented public page measurement'
      frame.referrerPolicy = 'no-referrer'
      frame.dataset.referringSite = source()
      frame.src = '/marketing/public-visit.html'
      container.appendChild(frame)
    }
    if (!allowed) {
      stop()
      forgetCookies()
    }
    change.hidden = !value
    change.setAttribute('aria-label', 'Analytics settings' + (allowed ? ', on' : ', off'))
    section.hidden = !!value
  }
  function choose(value: string) {
    try { localStorage.setItem(key, value + ':' + Date.now()) } catch { /* Current page only. */ }
    display(value)
    change.focus({ preventScroll: true })
  }
  change.onclick = () => {
    section.hidden = false
    change.hidden = true
    button('no').focus({ preventScroll: true })
  }
  button('no').onclick = () => choose('no')
  button('yes').onclick = () => choose('yes')
  function synchronize() { display(choice()) }
  function changed(event: StorageEvent) { if (!event.key || event.key === key) synchronize() }
  document.body.appendChild(container)
  synchronize()
  window.addEventListener('storage', changed)
  window.addEventListener('pagehide', stop)
  window.addEventListener('pageshow', synchronize)
  return () => {
    window.removeEventListener('storage', changed)
    window.removeEventListener('pagehide', stop)
    window.removeEventListener('pageshow', synchronize)
    stop()
    container.remove()
  }
}
