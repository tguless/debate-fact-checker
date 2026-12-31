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
  clearPromotion()
  for (const item of document.cookie.split(';')) {
    const name = item.trim().split('=')[0]
    if (name === 'pv_ga' || name?.startsWith('pv_ga_')) {
      document.cookie = name + '=; Path=/; Max-Age=0; SameSite=Lax; Secure'
    }
  }
}


// Only a fixed Pomsoft placement on its intended public page can be attributed.
// Never pass through a visitor-supplied campaign name, account, query or page URL.
const promoStorage = 'public-promotion-v1'
function publicPromotion() {
  const match = /^#ps=(ps-debate-(20[2-9][0-9]{5})-(0[1-9]|[1-9][0-9])-(ig|ip|fb|fp|li|lp|ib|is|yt|x|rd|web|mail|qr|gg|ia|fa|la)())$/.exec(window.location.hash)
  if (!match || window.location.search) return
  const [, code, day, slot, channel, route] = match
  if (!code || !day || !slot || !channel) return
  const date = new Date(day.slice(0,4) + '-' + day.slice(4,6) + '-' + day.slice(6) + 'T00:00:00Z')
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0,10).replace(/-/g, '') !== day) return
  const paths: Record<string, string> = {"main": "/"}
  const path = paths[route || 'main']
  if (!path || path.replace(/\/$/, '') !== window.location.pathname.replace(/\/$/, '')) return
  return { code, link: 'debate/' + day + '-' + slot + '/' + channel + (route ? '/' + route : '') }
}

function clearPromotion() {
  try { sessionStorage.removeItem(promoStorage) } catch { /* Storage unavailable. */ }
}

// One observed landing or signup click per placement in this tab for 30 minutes.
// A saved code is never sufficient to start tracking a visit on another page.
function promotionCounter(promo: ReturnType<typeof publicPromotion>) {
  const sent = new Set<string>()
  return (stage: 'landing' | 'intent') => {
    if (!promo || privateBrowser() || sent.has(stage) || publicPromotion()?.code !== promo.code) return
    sent.add(stage)
    try {
      const stored = JSON.parse(sessionStorage.getItem(promoStorage) || 'null')
      const consent = localStorage.getItem(key)
      const age = Date.now() - Number(stored?.time)
      const current = stored?.code === promo.code && stored.consent === consent && age >= 0 && age < 1800000
      if (current && stored[stage] === true) return
      sessionStorage.setItem(promoStorage, JSON.stringify({
        consent,
        signup: current && stored.signup === true,
        firstuse: current && stored.firstuse === true,
        code: promo.code, time: current ? stored.time : Date.now(),
        landing: stage === 'landing' || (current && stored.landing === true),
        intent: stage === 'intent' || (current && stored.intent === true)
      }))
    } catch { /* Still deduplicate on this page when tab storage is disabled. */ }
    void fetch('https://pomsoft.net/psmccollab/events/campaign/' + stage + '/' + promo.link, {
      method: 'POST', mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer',
      keepalive: true
    }).catch(() => { /* A blocked counter must never interrupt navigation. */ })
  }
}

function choice() {
  try {
    const [answer, saved, scope] = (localStorage.getItem(key) || '').split(':')
    if (answer === 'yes' && scope !== 'promo2' && publicPromotion()) return ''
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
      <p>Allow Google Analytics cookies on public pages? For a campaign visit, also let Pomsoft count first use in this tab for 30 minutes.</p>
      <details><summary>What gets shared</summary>
        <p>Google receives the public page name, a browser identifier, device information and, when recognized, the referring site. Your browser connects to Google using its IP address. Advertising features are off.</p>
        <p>Google receives a fixed campaign code on the public page. Pomsoft counts the visit. After that, your browser sends Pomsoft only this code and a milestone, once each per campaign visit. We count first use when an analysis finishes.</p>
        <p>We leave out form entries, account details, other URL details and private work. Your choice stays on this site for up to 180 days. Use Analytics to change it anytime.</p>
      </details>
      <div><button id="no" type="button">No thanks</button><button id="yes" type="button">Allow analytics</button></div>
    </section><slot></slot>`
  const button = (id: string) => panel.querySelector<HTMLButtonElement>('#' + id)!
  const change = button('change')
  const section = panel.querySelector('section')!
  let frame: HTMLIFrameElement | undefined
  const promo = publicPromotion()
  const count = promotionCounter(promo)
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
      if (promo && publicPromotion()?.code === promo.code) {
        frame.dataset.promotion = promo.code
        count('landing')
      }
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
    try { localStorage.setItem(key, value + ':' + Date.now() + (promo ? ':promo2' : ':public')) } catch { /* Current page only. */ }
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
