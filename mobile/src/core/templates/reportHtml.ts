import { COLORS } from '../brand';
import { ORG } from '../config';
import { dateLabel, monthLabel } from '../months';
import type { MobileLine, MonthlyReport, ReceiptRange, Totals, VoidedLine, WeeklyReport } from '../reports';
import { BASE_CSS, BRAND, esc, usd } from './html';

/**
 * `group`: totals only, safe to post in the youth WhatsApp group.
 * `leadership`: includes named lists (arrears, unpaid), for leaders only.
 */
export type Audience = 'group' | 'leadership';

export const REPORT_PAGE = { width: 595, height: 842 }; // A4 portrait, points

/** Styles for the governance sections, which only the leadership copy carries. */
const LEADERSHIP_CSS = `
  .void-alert { background: ${COLORS.redSoft}; border: 1.5px solid ${BRAND.red}; border-radius: 8px; padding: 10px 12px; margin: 12px 0; }
  .void-title { font-weight: 800; color: ${BRAND.red}; font-size: 12px; }
  .void-note { font-size: 11px; color: ${BRAND.ink}; margin-top: 4px; }
  .small-note { font-size: 9.5px; margin-top: 4px; }
  .signoff-box { margin-top: 28px; padding-top: 14px; border-top: 1px solid ${BRAND.line}; break-inside: avoid; page-break-inside: avoid; }
  .signoff-title { font-weight: 800; font-size: 10px; margin-bottom: 24px; color: ${BRAND.ink}; letter-spacing: .6px; }
  .sig-row { display: flex; gap: 16px; }
  .sig { flex: 1; }
  .sig-line { border-bottom: 1px solid ${BRAND.ink}; height: 26px; }
  .sig-role { font-size: 9.5px; margin-top: 4px; color: ${BRAND.ink}; font-weight: 700; }
  .sig-sub { font-size: 9px; margin-top: 14px; color: ${BRAND.muted}; border-top: 1px dotted ${BRAND.line}; padding-top: 3px; }`;

function shell(title: string, subtitle: string, audience: Audience, body: string, logo: string, generatedAt: string) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>${BASE_CSS}
  @page { size: A4; margin: 28pt; }
  .kpis { display: flex; gap: 8px; margin: 10px 0; }
  .kpi { flex: 1; border: 1px solid ${BRAND.line}; border-radius: 8px; padding: 8px 10px; }
  .kpi .v { font-size: 20px; font-weight: 800; color: ${BRAND.blue}; }
  .kpi .l { font-size: 10px; color: ${BRAND.muted}; text-transform: uppercase; letter-spacing: .5px; }
  .tag { display: inline-block; font-size: 9.5px; padding: 2px 8px; border-radius: 10px; font-weight: 700;
         background: ${audience === 'group' ? COLORS.greenSoft : COLORS.redSoft}; color: ${audience === 'group' ? COLORS.green : COLORS.red}; }
  tr:nth-child(even) td { background: ${COLORS.bg}; }
  .warn { color: ${BRAND.red}; font-weight: 600; }${audience === 'leadership' ? LEADERSHIP_CSS : ''}
</style></head><body>
<div class="head"><img src="${logo}" alt=""/><div>
  <div class="org1">${esc(ORG.church.toUpperCase())}</div>
  <div class="org2">${esc(ORG.assembly)}</div>
  <div class="org3">${esc(ORG.department)} — ${esc(title)}</div>
  <div class="muted">${esc(subtitle)} &nbsp; <span class="tag">${audience === 'group' ? 'GROUP SUMMARY' : 'LEADERSHIP — CONFIDENTIAL'}</span></div>
</div></div>
${body}
<div class="foot">Generated ${esc(generatedAt)}. Amounts in USD. Subscription: ${usd(ORG.subscriptionUsd)} per member per month.</div>
</body></html>`;
}

const kpi = (v: string, l: string) => `<div class="kpi"><div class="v">${esc(v)}</div><div class="l">${esc(l)}</div></div>`;

function totalsRow(label: string, t: Totals) {
  return `<tr><td>${esc(label)}</td><td class="num">${t.receipts}</td><td class="num">${usd(t.cash)}</td><td class="num">${usd(t.mobile)}</td><td class="num"><b>${usd(t.total)}</b></td></tr>`;
}

function rangesTable(ranges: ReceiptRange[]) {
  if (!ranges.length) return '';
  return `<h1>Receipt numbers issued</h1><table><tr><th>Series</th><th>First</th><th>Last</th><th class="num">Count</th><th>Missing numbers</th></tr>
${ranges
  .map(
    (r) =>
      `<tr><td>${esc(r.series)}</td><td>${esc(r.first)}</td><td>${esc(r.last)}</td><td class="num">${r.count}</td><td class="${r.missing.length ? 'warn' : ''}">${r.missing.length ? esc(r.missing.join(', ')) : 'none'}</td></tr>`,
  )
  .join('')}</table>`;
}

/** Leadership only: every void is listed, with its reason, so a quiet void cannot hide a missing payment. */
function voidedTable(voided: VoidedLine[]) {
  return `<h1>Voided receipts</h1>${
    voided.length
      ? `<table><tr><th>Receipt</th><th class="num">Amount</th><th>Reason</th><th>Voided by</th></tr>${voided
          .map(
            (v) =>
              `<tr><td>${esc(v.receiptNo)}${
                v.fromEarlierPeriod ? `<div class="warn small-note">Paid ${esc(dateLabel(v.paidOn))}, may be counted in an earlier report</div>` : ''
              }</td><td class="num">${usd(v.amountUsd)}</td><td>${esc(v.reason)}</td><td>${esc(v.by)}</td></tr>`,
          )
          .join('')}</table>`
      : '<p class="muted">None.</p>'
  }`;
}

function voidAlertBox(voided: VoidedLine[]) {
  if (!voided.length) return '';
  const totalVoided = voided.reduce((a, v) => a + v.amountUsd, 0);
  const earlier = voided.filter((v) => v.fromEarlierPeriod);
  const earlierNote = earlier.length
    ? `<div class="void-note"><b>${earlier.length} of these ${earlier.length === 1 ? 'was' : 'were'} paid before this period (${usd(
        earlier.reduce((a, v) => a + v.amountUsd, 0),
      )}).</b> An earlier report may have counted that money as received; if so, it has left the books since that report, which may already be signed off.</div>`
    : '';
  return `<div class="void-alert">
    <div class="void-title">ATTENTION: ${voided.length} ${voided.length === 1 ? 'RECEIPT' : 'RECEIPTS'} VOIDED (${usd(totalVoided)})</div>
    <div class="void-note">Check each voided receipt and its reason in the "Voided receipts" section before signing this report off.</div>${earlierNote}
  </div>`;
}

/**
 * The total is added up from the rows shown, so what the leader ticks against the EcoCash
 * statement is exactly what is totalled. Tests check it equals the report's mobile money total.
 */
function mobileReconciliationTable(items: MobileLine[]) {
  if (!items.length) return '<h1>Mobile Money (EcoCash) Reconciliation</h1><p class="muted">No mobile money receipts in this period.</p>';
  const total = items.reduce((a, m) => a + m.amountUsd, 0);
  const ref = (r: string | null) => (r ? `<code>${esc(r)}</code>` : '<span class="warn">NO REFERENCE</span>');
  const rows = items
    .map(
      (m) =>
        `<tr><td>${esc(dateLabel(m.paidOn))}</td><td>${esc(m.receiptNo)}</td><td>${esc(m.memberName)}</td><td>${ref(m.mobileRef)}</td><td class="num">${usd(m.amountUsd)}</td><td>${esc(m.collectedBy)}</td></tr>`,
    )
    .join('');
  return `<h1>Mobile Money (EcoCash) Reconciliation</h1>
<table><tr><th>Date</th><th>Receipt</th><th>Member</th><th>Reference</th><th class="num">Amount</th><th>Collector</th></tr>${rows}<tr><td colspan="4"><b>Total Mobile Collections</b></td><td class="num"><b>${usd(total)}</b></td><td></td></tr></table>
<p class="muted small-note">Tick each reference against the EcoCash statement before signing off.</p>`;
}

const SIGNERS = ['Prepared by (collector)', 'Checked by (the other collector)', 'Approved by (youth leader or pastor)'];

function governanceSignoff() {
  const sig = (role: string) => `<div class="sig"><div class="sig-line"></div><div class="sig-role">${esc(role)}</div><div class="sig-sub">Name and date</div></div>`;
  return `<div class="signoff-box"><div class="signoff-title">GOVERNANCE &amp; AUDIT SIGN-OFF</div><div class="sig-row">${SIGNERS.map(sig).join('')}</div></div>`;
}

export function weeklyReportHtml(r: WeeklyReport, audience: Audience, logo: string, generatedAt: string): string {
  let body = '';
  if (audience === 'leadership') {
    body += voidAlertBox(r.voided);
  }
  body += `<div class="kpis">${kpi(usd(r.totals.total), 'Collected')}${kpi(String(r.totals.receipts), 'Receipts')}${kpi(String(r.membersPaying), 'Members paid')}</div>
<table><tr><th></th><th class="num">Receipts</th><th class="num">Cash</th><th class="num">Mobile money</th><th class="num">Total</th></tr>
${totalsRow('This week', r.totals)}</table>`;
  if (r.byDay.length) {
    body += `<h1>By day</h1><table><tr><th>Date</th><th class="num">Collected</th></tr>${r.byDay
      .map((d) => `<tr><td>${esc(dateLabel(d.date))}</td><td class="num">${usd(d.total)}</td></tr>`)
      .join('')}</table>`;
  }
  if (audience === 'leadership') {
    body += `<h1>By collector</h1><table><tr><th>Collector</th><th class="num">Receipts</th><th class="num">Cash</th><th class="num">Mobile money</th><th class="num">Total</th></tr>
${r.byCollector.map((c) => totalsRow(c.name, c.totals)).join('') || '<tr><td colspan="5" class="muted">No receipts this week.</td></tr>'}</table>`;
    body += rangesTable(r.ranges);
    body += mobileReconciliationTable(r.mobilePayments);
    body += voidedTable(r.voided);
    body += governanceSignoff();
  }
  return shell('Weekly Collections', `${dateLabel(r.from)} – ${dateLabel(r.to)}`, audience, body, logo, generatedAt);
}

export function monthlyReportHtml(r: MonthlyReport, audience: Audience, logo: string, generatedAt: string): string {
  const pct = `${Math.round(r.collectionRate * 100)}%`;
  let body = '';
  if (audience === 'leadership') {
    body += voidAlertBox(r.voided);
  }
  body += `<div class="kpis">${kpi(usd(r.received.total), 'Received this month')}${kpi(pct, `Paid up for ${monthLabel(r.month)}`)}${kpi(
    `${r.coveredForMonth}/${r.activeMembers}`,
    'Members covered',
  )}</div>
<table><tr><th></th><th class="num">Receipts</th><th class="num">Cash</th><th class="num">Mobile money</th><th class="num">Total</th></tr>
${totalsRow(monthLabel(r.month), r.received)}${totalsRow(`Year to date (${r.month.slice(0, 4)})`, r.yearToDate)}</table>
<h1>Where this month's money went</h1>
<table>
<tr><td>Months paid in advance</td><td class="num">${usd(r.advanceReceived)}</td></tr>
<tr><td>Earlier months cleared (arrears)</td><td class="num">${usd(r.arrearsCleared)}</td></tr>
<tr><td>Members exempt this month</td><td class="num">${r.exemptForMonth}</td></tr>
<tr><td>Members with arrears</td><td class="num">${r.arrears.length}</td></tr>
<tr><td>Total arrears outstanding</td><td class="num"><b>${usd(r.totalArrears)}</b></td></tr>
</table>`;
  if (audience === 'leadership') {
    body += rangesTable(r.ranges);
    body += mobileReconciliationTable(r.mobilePayments);
    body += `<h1>Arrears by member</h1>${
      r.arrears.length
        ? `<table><tr><th>No.</th><th>Name</th><th>Owing since</th><th class="num">Months</th><th class="num">Amount</th></tr>${r.arrears
            .map(
              (a) =>
                `<tr><td>${esc(a.memberNo)}</td><td>${esc(a.name)}</td><td>${esc(monthLabel(a.oldest))}</td><td class="num">${a.monthsOwed}</td><td class="num">${usd(a.amountOwed)}</td></tr>`,
            )
            .join('')}</table>`
        : '<p class="muted">Nobody is in arrears.</p>'
    }`;
    body += voidedTable(r.voided);
    body += governanceSignoff();
  }
  return shell('Monthly Report', monthLabel(r.month), audience, body, logo, generatedAt);
}
