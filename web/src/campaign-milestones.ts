// Runs only at a successful, predefined action. No account, path, form or work data.
type Stage = 'firstuse'
const storage = 'public-promotion-v1'

function activeCampaign() {
  if (typeof window === 'undefined' || window.top !== window ||
      window.location.origin !== 'https://debate.paperiq.ai') return
  if (navigator.doNotTrack === '1' ||
      (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true) {
    sessionStorage.removeItem(storage)
    return
  }
  const consent = localStorage.getItem('public-visit-choice-v1')
  if (!consent || !/^yes:[0-9]{13}:promo2$/.test(consent)) return
  const now = Date.now()
  const accepted = Number(consent.split(':')[1])
  if (accepted > now || now - accepted >= 180 * 86400000) return
  const action = JSON.parse(sessionStorage.getItem(storage) || 'null')
  if (action?.consent !== consent || action.landing !== true ||
      typeof action.code !== 'string' || !Number.isSafeInteger(action.time) ||
      action.time < accepted || action.time > now || now - action.time >= 1800000) return
  const match = /^ps-debate-(20[2-9][0-9]{5})-(0[1-9]|[1-9][0-9])-(ig|ip|fb|fp|li|lp|ib|is|yt|x|rd|web|mail|qr|gg|ia|fa|la)()$/.exec(action.code)
  if (!match || match[0] !== action.code) return
  const [, day, slot, channel, route] = match
  if (!day || !slot || !channel) return
  const date = new Date(day.slice(0,4) + '-' + day.slice(4,6) + '-' + day.slice(6) + 'T00:00:00Z')
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0,10).replace(/-/g, '') !== day) return
  const link = 'debate/' + day + '-' + slot + '/' + channel + (route ? '/' + route : '')
  return { action, link }
}

export function campaignMilestone(stage: Stage) {
  try {
    if (stage !== 'firstuse') return
    const promotion = activeCampaign()
    if (!promotion || promotion.action[stage] === true) return
    promotion.action[stage] = true
    sessionStorage.setItem(storage, JSON.stringify(promotion.action))
    void fetch('https://pomsoft.net/psmccollab/events/campaign/' + stage + '/' + promotion.link, {
      method: 'POST', mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer',
      redirect: 'error', keepalive: true
    }).catch(() => {})
  } catch { /* Disabled storage or a blocked counter must not affect the product. */ }
}
