// Rule-based assistant: the same fixed rules as the current app's pages/email/ai.ts (no model is called), ported to the
// v2 Mail type. The current file is not reusable as-is because it reads the demo TRACKERS list; here the linked record
// comes from the mail's own link.
import type { Mail } from './mailTypes'

const text = (m?: Pick<Mail, 'body'>) => (m?.body ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')

export function nameFromEmail(email?: string) {
  if (!email) return 'Sir/Madam'
  return email
    .split('@')[0]!
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

const salutation = (m?: Mail) => {
  if (!m) return 'Dear Sir/Madam,'
  const name = m.folder === 'inbox' ? m.fromName || nameFromEmail(m.fromEmail) : nameFromEmail(m.to[0])
  const last = name.split(' ').slice(-1)[0]
  return /support|team|desk/i.test(name) ? 'Dear Team,' : `Dear ${/a$|i$/i.test(name.split(' ')[0] ?? '') ? 'Ms.' : 'Mr.'} ${last},`
}

/** Canned, content-aware reply suggestion. */
export function suggestReply(m?: Mail, refId?: string) {
  const body = text(m).toLowerCase()
  const sig = 'Regards,\nDexter India Support Team'
  let core: string
  if (/technician/.test(body) && /timeline|resolution/.test(body))
    core =
      'Thank you for your follow-up. Our technician has visited the site and identified the fault. The replacement part has been dispatched and we expect the ATM to be fully operational within 24 hours.\n\nWe will confirm once the repair is complete and the machine has been tested.'
  else if (/document|pan|cheque|gst/.test(body))
    core =
      'Thank you for your email. Please find the requested documents attached. Let us know if anything further is needed to complete the verification.'
  else if (/dispute|debited|not dispensed/.test(body))
    core = `We are sorry for the inconvenience. Your dispute has been logged${refId ? ` under ${refId}` : ''} and the transaction is being reconciled with the ATM journal. Disputes of this type are usually resolved within 5 working days, and any amount found due will be credited back to your account.`
  else if (/meeting|schedule/.test(body))
    core = 'Thank you for reaching out. Please share two convenient slots and I will send a calendar invite.'
  else if (/notice|compliance/.test(body))
    core =
      'We acknowledge receipt of the compliance notice. Our legal team is reviewing it and will share the compliance report within the stipulated time.'
  else core = 'Thank you for your email. We have noted your request and will get back to you with an update shortly.'
  return `${salutation(m)}\n\n${core}\n\n${sig}`
}

export function extractAction(m?: Mail): string | undefined {
  const b = text(m).toLowerCase()
  if (/confirm/.test(b) && /technician|visit/.test(b)) return 'Create a follow-up task to get customer confirmation on the site visit'
  if (/document/.test(b)) return 'Create a follow-up task to collect the requested documents'
  if (/dispute/.test(b)) return 'Create a follow-up task to reconcile the disputed transaction'
  if (/meeting/.test(b)) return 'Create a follow-up task to schedule the meeting'
  if (/notice|compliance/.test(b)) return 'Create a follow-up task to prepare the compliance report'
  return undefined
}

/** Thread summary from the actual messages. */
export function summarize(m: Mail, thread: Mail[], refId?: string) {
  const all = [m, ...thread.filter((x) => x.mailId !== m.mailId)].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  const asks = text(m)
    .split(/(?<=[.!?])\s+|\n/)
    .map((s) => s.trim())
    .filter((s) => /\?|please|kindly|confirm|let me know/i.test(s))
  const atts = all.flatMap((x) => (x.attachments ?? []).map((a) => a.name))
  const sent = all.filter((x) => x.folder === 'sent' && x.mailId !== m.mailId)
  return [
    `• ${all.length} message${all.length > 1 ? 's' : ''} in this thread${refId ? ` for ${refId}` : ''}.`,
    `• Latest: ${m.fromName || m.fromEmail} — “${m.subject || '(no subject)'}”.`,
    ...(asks.length ? [`• Asks: ${asks.slice(0, 2).join(' ')}`] : []),
    ...(sent.length ? [`• We last wrote: “${sent[sent.length - 1]!.subject}”.`] : []),
    ...(atts.length ? [`• Attachments: ${atts.join(', ')}.`] : []),
    `• Suggested next step: ${extractAction(m) ?? 'reply with an update and keep the record current'}.`,
  ].join('\n')
}

export type AssistantOut = { kind: 'summary' | 'reply' | 'text'; text: string }

/** Free-text prompt routing for the assistant box. */
export function answer(prompt: string, m: Mail, thread: Mail[], refId?: string): AssistantOut {
  const p = prompt.toLowerCase()
  if (/summar|tl;?dr|overview/.test(p)) return { kind: 'summary', text: summarize(m, thread, refId) }
  if (/reply|draft|respond|write/.test(p)) return { kind: 'reply', text: suggestReply(m, refId) }
  if (/follow|task|action|next/.test(p)) {
    const a = extractAction(m)
    return { kind: 'text', text: a ? `${a}.\nDue: within 2 working days.` : 'No follow-up action found in this thread.' }
  }
  if (/tone|sentiment|angry|urgent/.test(p)) {
    const urgent = /still not|inconvenience|urgent|asap|immediately/i.test(text(m))
    return {
      kind: 'text',
      text: urgent
        ? 'Tone: frustrated or urgent. The sender is waiting on a resolution timeline — reply today with a concrete ETA.'
        : 'Tone: neutral. No escalation signals found.',
    }
  }
  return {
    kind: 'text',
    text: 'I can summarise this thread, draft a reply, pick out the next step or read the tone. Try “Summarise”, “Draft a reply” or “What is the next step?”.',
  }
}

/* ---- writing helpers for the composer (same rules as the current composer) ---- */
const FIXES: [RegExp, string][] = [
  [/\bplease fine the\b/gi, 'please find the'],
  [/\bworkign\b/gi, 'working'],
  [/\brecieved\b/gi, 'received'],
  [/\brecieve\b/gi, 'receive'],
  [/\bteh\b/gi, 'the'],
  [/\bcompliacne\b|\bcompliacn\b/gi, 'compliance'],
  [/\bverifaication\b|\bverifaiction\b/gi, 'verification'],
  [/\bproejct\b/gi, 'project'],
  [/\bseperately\b/gi, 'separately'],
  [/\bseperate\b/gi, 'separate'],
  [/\boccured\b/gi, 'occurred'],
  [/\buntill\b/gi, 'until'],
  [/\bdefinately\b/gi, 'definitely'],
  [/\badress\b/gi, 'address'],
  [/\bthier\b/gi, 'their'],
  [/\bi am\b/g, 'I am'],
  [/ {2,}/g, ' '],
]
const keepCase = (src: string, out: string) =>
  src[0] && src[0] === src[0].toUpperCase() && src[0] !== src[0].toLowerCase() ? out[0]!.toUpperCase() + out.slice(1) : out
export function fixGrammar(t: string) {
  let s = t
  for (const [re, rep] of FIXES) s = s.replace(re, (x) => (rep === ' ' ? rep : keepCase(x, rep)))
  return s.replace(/(^|[.!?]\s+|\n)([a-z])/g, (_, p: string, c: string) => p + c.toUpperCase())
}
const TONE: [RegExp, string][] = [
  [/^hi team,?/im, 'Dear Team,'],
  [/^hi ([A-Z][a-z]+),?/m, 'Dear $1,'],
  [/\bthanks for\b/gi, 'Thank you for'],
  [/\bthanks\b,?/gi, 'Thank you,'],
  [/\basap\b/gi, 'at the earliest'],
  [/\bpls\b/gi, 'please'],
  [/\blet me know\b/gi, 'kindly let us know'],
  [/\bcan you\b/gi, 'could you kindly'],
  [/\bsorry\b/gi, 'We sincerely apologise'],
]
export function improveTone(t: string) {
  let s = t
  for (const [re, rep] of TONE) s = s.replace(re, rep)
  return s
}
export function shorten(t: string) {
  return t
    .split(/\n{2,}/)
    .map((p) => {
      const x = p.trim()
      if (/^(regards|warm regards|thank you|thanks|best|dear|hi|hello)\b/i.test(x)) return x
      const sentences = x.split(/(?<=[.!?])\s+/).filter(Boolean)
      return ((sentences[0]?.length ?? 0) < 60 ? sentences.slice(0, 2) : sentences.slice(0, 1)).join(' ')
    })
    .filter(Boolean)
    .join('\n\n')
}
