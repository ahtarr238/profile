// Shared definitions for visitor stats.
export const EVENTS = ['contact_whatsapp', 'contact_email', 'project_open', 'video_open', 'cert_open']
// these also say which project or certificate (by its id in cms.json), counted per item
export const ITEM_EVENTS = ['project_open', 'video_open', 'cert_open']
export const ITEM_ID = /^[a-z0-9][a-z0-9-]{0,59}$/ // the admin's slugs
export const MAX_ITEMS = 120 // per day: new ids past this are ignored, so made-up ids can't grow the store
// ?src= tags on links the owner shares (src/lib/track.js), e.g. "ig-bio"
export const CAMPAIGN = /^[a-z0-9][a-z0-9-]{0,39}$/
export const MAX_CAMPAIGNS = 50 // per day, for the same reason as MAX_ITEMS
// Sections a visitor scrolled to (src/lib/track.js, same ids in page order).
export const SECTIONS = ['about', 'projects', 'certificates', 'drop-by', 'contact']
// Steps counted once per visitor per day (HyperLogLog), so the admin can show what share of
// visitors got how far: every visit, each section reached, and the clicks that matter.
export const STEPS = ['visit', ...SECTIONS.map((s) => `saw:${s}`), 'opened_project', 'reached_out']
export const EVENT_STEP = { project_open: 'opened_project', video_open: 'opened_project', contact_whatsapp: 'reached_out', contact_email: 'reached_out' }
export const KEEP_SECONDS = 400 * 24 * 3600 // a little over a year of daily counters

// days are counted in Indonesian time, so "today" matches the owner's day
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' })
export const dayKey = (d = new Date()) => dayFmt.format(d) // YYYY-MM-DD

export function lastDays(n, now = new Date()) {
  const out = []
  for (let i = n - 1; i >= 0; i--) out.push(dayKey(new Date(now.getTime() - i * 86400000)))
  return out
}

export const k = {
  views: (d) => `stats:views:${d}`,
  visitors: (d) => `stats:uv:${d}`,
  refs: (d) => `stats:ref:${d}`,
  campaigns: (d) => `stats:src:${d}`, // "ig-bio" → views
  countries: (d) => `stats:country:${d}`,
  devices: (d) => `stats:device:${d}`,
  events: (d) => `stats:event:${d}`,
  vitals: (d) => `stats:vitals:${d}`, // "lcp:mobile:4" → count (see _vitals.js)
  items: (d) => `stats:item:${d}`, // "video_open:ontime" → count
  step: (s, d) => `stats:step:${s}:${d}`, // HyperLogLog of the visitors who got to step s (STEPS)
  total: 'stats:views:total',
  likes: (d) => `stats:likes:${d}`,
  likesTotal: 'stats:likes:total',
  likeSeen: (d, visitor) => `likes:seen:${d}:${visitor}`, // one like per visitor per day
}
