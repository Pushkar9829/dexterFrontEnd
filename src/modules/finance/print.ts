// Printable GST tax invoice (the current app's invoice template: issuer, bill-to, place of supply, HSN/SAC lines,
// amount in words, declaration, bank details, signatory). Uses only the record's own data and the Site Master
// (issuer's bank account): no sample or fallback values — a value that is not on record prints as a blank line.
import { amountInWords } from './amountInWords'
import { STATUS, day, inr, monthLabel, type FinRec } from './lib'
import { approvedGstMapping, findSite } from './lookup'
import { gstCalc } from './calc'
import { loadCompanySettings, type CompanySettings } from './company'

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const blank = (v: unknown) => (v === undefined || v === null || v === '' ? '<span class="line"></span>' : esc(v))

/** Rupees and paise in words (Indian system). */
export function paiseInWords(p: number) {
  const rupees = Math.floor(Math.abs(p) / 100)
  const paise = Math.abs(p) % 100
  const r = amountInWords(rupees)
  if (!paise) return r
  return `${r.replace(/ Only$/, '')} and ${amountInWords(paise).replace(/ Rupees Only$/, '')} Paise Only`
}

/** SAC for ATM operating services when the company settings could not be read (the current app's template). */
const DEFAULT_SAC = '99940'

type InvoiceRec = Pick<FinRec, 'recordId' | 'status' | 'atmId' | 'siteId' | 'ext' | 'data'> & {
  overrides?: Record<string, { value: number }>
}

export function invoiceHtml(
  r: InvoiceRec,
  siteBank?: { bank?: string; accountNo?: string; ifsc?: string; branch?: string; holder?: string } | null,
  preview = false,
  company?: CompanySettings | null,
  mapping?: Record<string, any> | null,
) {
  // client UAT 13.12.2026 (GST Module PDF): the franchise's approved GST mapping supplies the bill-to party (Part B),
  // the issuer's bank account the GST is credited to, and the HSN/SAC + description; company settings otherwise
  const to = mapping?.recipient ?? {}
  const bank = mapping?.accountNumber
    ? {
        bank: mapping.bankName,
        accountNo: mapping.accountNumber,
        ifsc: mapping.ifscCode,
        branch: mapping.branchName,
        holder: mapping.legalBusinessName,
      }
    : siteBank
  const sac = mapping?.hsnSac || company?.sacCode || DEFAULT_SAC
  const service = mapping?.serviceDescription || 'ATM operating services'
  // unapproved: recalculated here, then the overridden figures put back (approved data already holds them)
  const ov = Object.fromEntries(Object.entries(r.overrides ?? {}).map(([k, e]) => [k, e.value]))
  const d: Record<string, any> = { ...r.data, ...(r.status === 'Approved' ? {} : { ...gstCalc(r.data), ...ov }) }
  const rate = d.gstRatePct ?? 18
  const half = rate / 2
  const status = r.recordId ? (STATUS[r.status]?.label ?? r.status) : 'Not saved yet'
  const taxRows = d.interState
    ? `<tr><td class="c">2.</td><td></td><td class="r">Output IGST @ ${esc(rate)}%</td><td class="r">${esc(inr(d.igst ?? 0))}</td></tr>`
    : `<tr><td class="c">2.</td><td></td><td class="r">Output CGST @ ${esc(half)}%</td><td class="r">${esc(inr(d.cgst ?? 0))}</td></tr>
<tr><td class="c">3.</td><td></td><td class="r">Output SGST @ ${esc(half)}%</td><td class="r">${esc(inr(d.sgst ?? 0))}</td></tr>`
  const n = d.interState ? 3 : 4
  const deduction = (label: string, v: unknown) => (Number(v) ? `<tr><td>${esc(label)}</td><td class="r">${esc(inr(v))}</td></tr>` : '')
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.invoiceNumber || r.recordId || 'Invoice preview')}</title>
<style>
body{font:12.5px/1.45 Inter,system-ui,sans-serif;margin:28px;color:black}
h1{font-size:18px;margin:0;text-align:center;letter-spacing:.02em}
.meta{display:flex;justify-content:space-between;margin:8px 0 12px;font-size:12px}
.muted{color:dimgray}
table{width:100%;border-collapse:collapse}
td,th{border:1px solid gray;padding:5px 8px;text-align:left;vertical-align:top}
.r{text-align:right}.c{text-align:center}
.grid{display:grid;grid-template-columns:1fr 1fr;border:1px solid gray;border-bottom:0}
.grid>div{padding:8px 10px}.grid>div+div{border-left:1px solid gray}
.k{color:dimgray;display:inline-block;min-width:118px}
.line{display:inline-block;min-width:160px;border-bottom:1px solid silver;height:1em}
.words{border:1px solid gray;border-top:0;padding:6px 10px}
.foot{display:grid;grid-template-columns:1fr 1fr;border:1px solid gray;border-top:0}
.foot>div{padding:8px 10px}.foot>div+div{border-left:1px solid gray}
.sign{margin-top:42px;text-align:right}
.banner{border:1px dashed gray;padding:6px 10px;margin-bottom:10px;text-align:center}
@media print{.banner{display:none}}
</style></head><body>
${preview ? '<div class="banner">Preview — not saved. Figures are calculated here and again by the server on save.</div>' : ''}
<h1>Tax invoice</h1>
<div class="meta"><span>Invoice no. <b>${blank(d.invoiceNumber)}</b> · Date ${blank(d.invoiceDate ? day(d.invoiceDate) : '')}</span><span>${esc(r.recordId)}${r.recordId ? ' · ' : ''}${esc(status)}${r.ext?.irn ? ` · IRN ${esc(r.ext.irn)}` : ''}${r.ext?.ackNo ? ` · Ack ${esc(r.ext.ackNo)}` : ''}</span></div>
<div class="grid">
<div><b>Invoice issuer</b><br>
<span class="k">Name as per GST</span>${blank(d.franchiseeName)}<br>
<span class="k">Address as per GST</span>${blank(d.address)}<br>
<span class="k">GSTIN/UIN</span>${blank(d.gstNumber)}<br>
<span class="k">State</span>${blank(d.state)} <span class="k" style="min-width:0">Code</span> ${blank(d.stateCode)}<br>
<span class="k">PAN</span>${blank(d.panNumber)}<br>
<span class="k">Contact</span>${blank(d.contactNo)}<br>
<span class="k">Invoice for the month</span>${blank(d.month ? monthLabel(d.month) : '')} · FY ${blank(d.fYear)}</div>
<div><b>Invoice recipient / bill to</b><br>
<span class="k">Name</span>${blank(to.legalBusinessName || company?.legalName)}<br>
<span class="k">Address</span>${blank(to.address || company?.address)}<br>
<span class="k">GSTIN/UIN</span>${blank(to.gstin || company?.gstin)}<br>
<span class="k">PAN</span>${blank(to.panNumber || company?.pan)}<br>
<span class="k">State</span>${blank(company?.state)} <span class="k" style="min-width:0">Code</span> ${blank(to.stateCode || company?.stateCode)}<br>
${company?.email || company?.phone ? `<span class="k">Contact</span>${esc([company.phone, company.email].filter(Boolean).join(' · '))}<br>` : ''}
<span class="k">Place of supply</span>${to.placeOfSupply ? esc(to.placeOfSupply) : `${blank(d.state)}${d.stateCode ? ` (${esc(d.stateCode)})` : ''}`}<br>
<span class="k">ATM ID / site</span>${blank(r.atmId)} · ${blank(r.siteId)}<br>
<span class="k">Location</span>${blank(d.locationName)}</div>
</div>
<table><thead><tr><th class="c" style="width:44px">S.N.</th><th>Description of service(s)</th><th style="width:150px">HSN/SAC</th><th class="r" style="width:140px">Amount</th></tr></thead><tbody>
<tr><td class="c">1.</td><td>${esc(service)}<br>ATM ID ${blank(r.atmId)}</td><td>${esc(sac)}</td><td class="r">${esc(inr(d.basicAmount ?? 0))}</td></tr>
${taxRows}
<tr><td class="c">${n}.</td><td></td><td class="r">Round off</td><td class="r">${esc(inr(d.roundOff ?? 0))}</td></tr>
<tr><th class="c">${n + 1}.</th><th></th><th class="r">Total</th><th class="r">${esc(inr(d.invoiceAmount ?? 0))}</th></tr>
</tbody></table>
<div class="words"><span class="muted">Amount chargeable (in words):</span> ${esc(paiseInWords(Number(d.invoiceAmount ?? 0)))}</div>
<div class="foot">
<div><b>Declaration</b><br>1. Certified that the particulars given above are true and correct.<br>2. Disputes, if any, are subject to the jurisdiction of ${d.state ? esc(d.state) : 'the issuer’s state'} only.</div>
<div><b>Invoice issuer’s bank details</b><br>
<span class="k">Bank name</span>${blank(bank?.bank)}<br>
<span class="k">A/c holder</span>${blank(bank?.holder)}<br>
<span class="k">A/c no.</span>${blank(bank?.accountNo)}<br>
<span class="k">Branch &amp; IFSC</span>${blank([bank?.branch, bank?.ifsc].filter(Boolean).join(' · '))}
<div class="sign">For: ${blank(d.franchiseeName)}<br><br><br>Authorised signatory</div></div>
</div>
<table style="margin-top:14px"><tbody>
<tr><th colspan="2">Payment summary</th></tr>
<tr><td>Invoice total</td><td class="r">${esc(inr(d.invoiceAmount ?? 0))}</td></tr>
${deduction('TDS', d.tds)}${deduction('Cash shortage', d.cashShortageDeduction)}${deduction('Dispute', d.disputeDeduction)}${deduction('Chargeback', d.chargebackDeduction)}${deduction('GST-related', d.gstRelatedDeduction)}
<tr><th>Net payable</th><th class="r">${esc(inr(d.netAmount ?? 0))}</th></tr>
<tr><td>Payment</td><td class="r">${esc(d.paymentStatus ?? '')}${d.paymentDate ? ` on ${esc(day(d.paymentDate))}` : ''}${d.utrNumber ? ` · UTR ${esc(d.utrNumber)}` : ''}</td></tr>
</tbody></table>
${d.remark ? `<p class="muted">${esc(d.remark)}</p>` : ''}
${preview ? '' : '<script>window.onload=function(){window.print()}</script>'}
</body></html>`
}

/**
 * Open the invoice in a new window and print it. The window is opened before anything is awaited (so the browser
 * does not treat it as a pop-up); returns false when the browser blocked it anyway.
 */
export function printGstInvoice(r: InvoiceRec, opts: { preview?: boolean } = {}): boolean {
  const w = window.open('', '_blank')
  if (!w) return false
  w.document.write('<p style="font:13px system-ui;margin:28px">Preparing the invoice…</p>')
  const ref = r.atmId || r.siteId
  const site = ref ? findSite(ref).catch(() => null) : Promise.resolve(null)
  const company = loadCompanySettings().catch(() => null)
  const mapping = site.then((s) => (s?.frId ? approvedGstMapping(s.frId) : null))
  void Promise.all([site, company, mapping]).then(([s, co, m]) => {
    if (w.closed) return
    w.document.open()
    w.document.write(invoiceHtml(r, s?.account ?? null, opts.preview, co, m))
    w.document.close()
  })
  return true
}
