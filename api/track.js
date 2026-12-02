// POST /api/track ← the public site reports a page view or one of a few named clicks.
// Privacy: no cookies, nothing stored about the person. A visitor is counted once a day through
// a one-way hash of (secret + day + IP + browser) that changes every day and can't be reversed.
// Abuse: only same-site requests, bots ignored, at most 20 hits a minute per visitor.
import { pipeline, redisReady } from './_redis.js'
import { body, realVisitor, visitorId } from './_visitor.js'
import { CAMPAIGN, EVENTS, EVENT_STEP, ITEM_EVENTS, ITEM_ID, KEEP_SECONDS, MAX_CAMPAIGNS, MAX_ITEMS, SECTIONS, dayKey, k } from './_stats.js'

const device = (ua) => (/ipad|tablet/i.test(ua) ? 'tablet' : /mobi|android|iphone/i.test(ua) ? 'mobile' : 'desktop')

function referrer(raw, ownHost) {
  const host = String(raw || '')
    .toLowerCase()
    .replace(/^www\./, '')
    .slice(0, 60)
  if (!host || host === ownHost.replace(/^www\./, '')) return 'direct'
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) ? host : 'other'
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  const done = () => {
    res.statusCode = 204
    res.end()
  }
  if (req.method !== 'POST') {
    res.statusCode = 405
    res.setHeader('Allow', 'POST')
    return res.end()
  }
  const ua = String(req.headers['user-agent'] || '')
  // anything we won't count still gets a quiet 204, so there's nothing to learn by probing
  if (!redisReady || !realVisitor(req)) return done()

  const data = body(req)
  const isView = data.t === 'pageview'
  const event = !isView && EVENTS.includes(data.e) ? data.e : null
  // a section scrolled into view: only feeds the funnel, not the clicks list
  const section = !isView && data.e === 'section_view' && SECTIONS.includes(data.i) ? data.i : null
  if (!isView && !event && !section) return done()
  const step = isView ? 'visit' : section ? `saw:${section}` : EVENT_STEP[event] || null
  const item = event && ITEM_EVENTS.includes(event) && ITEM_ID.test(String(data.i || '')) ? `${event}:${data.i}` : null
  const campaign = isView && CAMPAIGN.test(String(data.c || '')) ? data.c : null

  const day = dayKey()
  const visitor = visitorId(req, day)

  try {
    const minute = Math.floor(Date.now() / 60000)
    // room for this item or tag today? (one already counted always is)
    const room = item ? [k.items(day), item] : campaign ? [k.campaigns(day), campaign] : null
    const [hits, , roomCount, roomKnown] = await pipeline([
      ['INCR', `rl:${visitor}:${minute}`],
      ['EXPIRE', `rl:${visitor}:${minute}`, 120],
      ...(room ? [['HLEN', room[0]], ['HEXISTS', room[0], room[1]]] : []),
    ])
    if (hits > 20) return done()
    const fits = (max) => Number(roomKnown) === 1 || Number(roomCount) < max

    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase()
    const country = /^[A-Z]{2}$/.test(req.headers['x-vercel-ip-country'] || '') ? req.headers['x-vercel-ip-country'] : '??'
    const cmds = isView
      ? [
          ['INCR', k.views(day)],
          ['PFADD', k.visitors(day), visitor],
          ['HINCRBY', k.refs(day), referrer(data.r, host), 1],
          ['HINCRBY', k.countries(day), country, 1],
          ['HINCRBY', k.devices(day), device(ua), 1],
          ['INCR', k.total],
          ...[k.views(day), k.visitors(day), k.refs(day), k.countries(day), k.devices(day)].map((key) => ['EXPIRE', key, KEEP_SECONDS]),
          ...(campaign && fits(MAX_CAMPAIGNS)
            ? [
                ['HINCRBY', k.campaigns(day), campaign, 1],
                ['EXPIRE', k.campaigns(day), KEEP_SECONDS],
              ]
            : []),
        ]
      : event
        ? [
            ['HINCRBY', k.events(day), event, 1],
            ['EXPIRE', k.events(day), KEEP_SECONDS],
            ...(item && fits(MAX_ITEMS)
              ? [
                  ['HINCRBY', k.items(day), item, 1],
                  ['EXPIRE', k.items(day), KEEP_SECONDS],
                ]
              : []),
          ]
        : []
    if (step) cmds.push(['PFADD', k.step(step, day), visitor], ['EXPIRE', k.step(step, day), KEEP_SECONDS])
    await pipeline(cmds)
  } catch {
    // stats must never break the site; a lost hit is fine
  }
  return done()
}
