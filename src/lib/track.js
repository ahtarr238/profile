// Tells /api/track about a page view or one of a few named clicks. No cookies, no IDs, nothing
// stored in the browser. Skipped on localhost, on /admin, and when the browser asks not to be tracked.
export const off =
  typeof window === 'undefined' ||
  /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname) ||
  window.location.pathname.startsWith('/admin') ||
  navigator.doNotTrack === '1' ||
  navigator.globalPrivacyControl === true

function send(payload) {
  if (off) return
  const body = JSON.stringify(payload)
  // sendBeacon survives the page closing (e.g. right after "Send on WhatsApp")
  if (navigator.sendBeacon?.('/api/track', new Blob([body], { type: 'text/plain' }))) return
  fetch('/api/track', { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => {})
}

// A link the owner shares can carry a tag, e.g. /?src=ig-bio, so the admin can count visits per
// link (Instagram's in-app browser often sends no referrer, so those visits would look direct).
// utm_source is read too, for links made by other tools.
const CAMPAIGN = /^[a-z0-9][a-z0-9-]{0,39}$/

function takeCampaign() {
  try {
    const url = new URL(window.location.href)
    if (!url.searchParams.has('src') && !url.searchParams.has('utm_source')) return ''
    const raw = (url.searchParams.get('src') || url.searchParams.get('utm_source') || '').trim().toLowerCase()
    // drop the tag from the address bar, so a visitor who copies the link doesn't pass it on
    for (const p of ['src', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']) url.searchParams.delete(p)
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
    return CAMPAIGN.test(raw) ? raw : ''
  } catch {
    return ''
  }
}

let viewed = false
export function trackPageview() {
  if (viewed) return
  viewed = true
  const campaign = takeCampaign()
  let ref = ''
  try {
    ref = document.referrer ? new URL(document.referrer).hostname : ''
  } catch {
    // unreadable referrer counts as direct
  }
  send({ t: 'pageview', r: ref, ...(campaign ? { c: campaign } : {}) })
}

/**
 * One of: contact_whatsapp, contact_email, project_open, video_open, cert_open. The last three
 * take the project's or certificate's id from cms.json, so the admin can show which one.
 */
export const trackEvent = (e, id) => send({ t: 'event', e, ...(id ? { i: id } : {}) })

// The sections below the hero, in page order (their element ids). The admin shows how many
// visitors scroll as far as each one. Keep in step with SECTIONS in api/_stats.js.
export const SECTIONS = ['about', 'projects', 'certificates', 'drop-by', 'contact']

/** Watches the sections and reports each one once per page load, when it fills the lower screen. */
export function watchSections() {
  if (off || typeof IntersectionObserver === 'undefined') return () => {}
  const seen = new Set()
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting || seen.has(e.target.id)) continue
        seen.add(e.target.id)
        io.unobserve(e.target)
        send({ t: 'event', e: 'section_view', i: e.target.id })
      }
    },
    // counted once the section's top is above the lower 40% of the screen, not at a glimpse of its edge
    { rootMargin: '0px 0px -40% 0px' },
  )
  for (const id of SECTIONS) {
    const el = document.getElementById(id)
    if (el) io.observe(el)
  }
  return () => io.disconnect()
}
