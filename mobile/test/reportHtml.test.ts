/**
 * Governance content of the report PDFs.
 *
 * Two audiences read these reports. "group" goes to the youth WhatsApp group and must carry
 * totals only. "leadership" is the audit copy: it must show every mobile money reference,
 * every void with its reason, and the sign-off block. These tests pin both sides of that line.
 */
import { describe, expect, it } from 'vitest';
import { monthlyReport, ReportMember, ReportPayment, weeklyReport } from '../src/core/reports';
import { usd } from '../src/core/templates/html';
import { monthlyReportHtml, weeklyReportHtml } from '../src/core/templates/reportHtml';

const LOGO = 'data:image/png;base64,';
const AT = '9 Mar 2026 10:00';

function payment(p: Partial<ReportPayment> & Pick<ReportPayment, 'receiptNo' | 'memberName' | 'amountUsd'>): ReportPayment {
  return {
    id: p.receiptNo,
    memberId: `m-${p.memberName}`,
    method: 'cash',
    mobileRef: null,
    paidOn: '2026-03-10',
    collectedBy: 'Tatenda Chikomo',
    months: ['2026-03'],
    imported: false,
    voided: null,
    ...p,
  };
}

const MOBILE_REF = 'MP260310.1015.A12345';
const PAYMENTS: ReportPayment[] = [
  payment({ receiptNo: 'T-2026-00001', memberName: 'Tendai Moyo', amountUsd: 2, method: 'mobile', mobileRef: MOBILE_REF }),
  payment({ receiptNo: 'T-2026-00002', memberName: 'Rudo <Banda>', amountUsd: 3 }),
  payment({
    receiptNo: 'T-2026-00003',
    memberName: 'Nyasha Dube',
    amountUsd: 1,
    method: 'mobile',
    mobileRef: 'VOIDED-REF-999',
    voided: { reason: 'Wrong member selected', by: 'Tatenda Chikomo', at: '2026-03-10T11:00:00Z' },
  }),
  payment({ receiptNo: 'T-2026-00004', memberName: 'Farai Ncube', amountUsd: 4, voided: { reason: 'Duplicate entry', by: 'Tatenda Chikomo', at: '2026-03-11T09:00:00Z' } }),
];

const MEMBERS: ReportMember[] = PAYMENTS.map((p) => ({
  id: p.memberId,
  memberNo: p.memberId,
  fullName: p.memberName,
  startMonth: '2026-01',
  status: 'active',
  covered: new Set(p.voided ? [] : p.months),
}));

const weekly = weeklyReport('2026-03-09', '2026-03-15', PAYMENTS);
const monthly = monthlyReport('2026-03', MEMBERS, PAYMENTS, new Map());

describe('report data for governance', () => {
  it('lists live mobile money receipts with their references and drops voided ones', () => {
    for (const r of [weekly, monthly]) {
      expect(r.mobilePayments).toEqual([
        { receiptNo: 'T-2026-00001', paidOn: '2026-03-10', memberName: 'Tendai Moyo', amountUsd: 2, mobileRef: MOBILE_REF, collectedBy: 'Tatenda Chikomo' },
      ]);
    }
  });

  it('lists every void with its reason, in both reports', () => {
    const expected = [
      { receiptNo: 'T-2026-00003', amountUsd: 1, reason: 'Wrong member selected', by: 'Tatenda Chikomo', paidOn: '2026-03-10', fromEarlierPeriod: false },
      { receiptNo: 'T-2026-00004', amountUsd: 4, reason: 'Duplicate entry', by: 'Tatenda Chikomo', paidOn: '2026-03-10', fromEarlierPeriod: false },
    ];
    expect(weekly.voided).toEqual(expected);
    expect(monthly.voided).toEqual(expected);
  });

  it('keeps voided money out of the mobile total that the reconciliation table foots to', () => {
    expect(weekly.totals.mobile).toBe(2);
    expect(monthly.received.mobile).toBe(2);
  });
});

describe('leadership report HTML', () => {
  const html = { weekly: weeklyReportHtml(weekly, 'leadership', LOGO, AT), monthly: monthlyReportHtml(monthly, 'leadership', LOGO, AT) };

  it('opens with a void alert that states the count and the money involved', () => {
    for (const h of Object.values(html)) {
      expect(h).toContain(`ATTENTION: 2 RECEIPTS VOIDED (${usd(5)})`);
      expect(h.indexOf('void-alert')).toBeLessThan(h.indexOf('class="kpis"'));
    }
  });

  it('uses the singular when one receipt is voided', () => {
    const one = weeklyReport('2026-03-09', '2026-03-15', PAYMENTS.slice(0, 3));
    expect(weeklyReportHtml(one, 'leadership', LOGO, AT)).toContain(`ATTENTION: 1 RECEIPT VOIDED (${usd(1)})`);
  });

  it('shows the mobile money reconciliation table with the reference and a total that foots', () => {
    for (const h of Object.values(html)) {
      expect(h).toContain('Mobile Money (EcoCash) Reconciliation');
      expect(h).toContain(`<code>${MOBILE_REF}</code>`);
      expect(h).toContain(`<b>Total Mobile Collections</b></td><td class="num"><b>${usd(2)}</b>`);
      expect(h).not.toContain('VOIDED-REF-999');
    }
  });

  it('lists voided receipts with reasons, and the alert points at that section', () => {
    for (const h of Object.values(html)) {
      expect(h).toContain('<h1>Voided receipts</h1>');
      expect(h).toContain('Wrong member selected');
      expect(h).toContain('Duplicate entry');
      expect(h).toContain('"Voided receipts" section');
    }
  });

  it('ends with the three-signature sign-off block', () => {
    for (const h of Object.values(html)) {
      expect(h).toContain('GOVERNANCE &amp; AUDIT SIGN-OFF');
      expect(h).toContain('Name and date');
      expect(h).toMatch(/\.signoff-box {[^}]*break-inside: avoid/);
      for (const label of ['Prepared by (collector)', 'Checked by (the other collector)', 'Approved by (youth leader or pastor)']) expect(h).toContain(label);
      expect(h.lastIndexOf('signoff-box')).toBeGreaterThan(h.lastIndexOf('<h1>'));
    }
  });

  it('escapes member names, references and void reasons in the new tables', () => {
    const hostile = weeklyReport('2026-03-09', '2026-03-15', [
      payment({ receiptNo: 'T-2026-00001', memberName: 'Rudo <Banda>', amountUsd: 2, method: 'mobile', mobileRef: '<b>REF</b>' }),
      payment({ receiptNo: 'T-2026-00002', memberName: 'X', amountUsd: 1, voided: { reason: '<script>alert(1)</script>', by: 'Who & Co', at: '2026-03-10T11:00:00Z' } }),
    ]);
    const h = weeklyReportHtml(hostile, 'leadership', LOGO, AT);
    expect(h).toContain('Rudo &lt;Banda&gt;');
    expect(h).toContain('<code>&lt;b&gt;REF&lt;/b&gt;</code>');
    expect(h).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(h).toContain('Who &amp; Co');
    expect(h).not.toContain('<script>');
  });

  it('omits the alert when nothing was voided, but still prints the empty sections', () => {
    const clean = weeklyReport('2026-03-09', '2026-03-15', PAYMENTS.slice(0, 2));
    const h = weeklyReportHtml(clean, 'leadership', LOGO, AT);
    expect(h).not.toContain('class="void-alert"');
    expect(h).not.toContain('ATTENTION:');
    expect(h).toContain('<h1>Voided receipts</h1><p class="muted">None.</p>');
    const noMobile = weeklyReport('2026-03-09', '2026-03-15', [PAYMENTS[1]]);
    expect(weeklyReportHtml(noMobile, 'leadership', LOGO, AT)).toContain('No mobile money receipts in this period.');
  });
});

describe('reconciliation with several mobile receipts', () => {
  const many: ReportPayment[] = [
    payment({ receiptNo: 'T-2026-00010', memberName: 'A', amountUsd: 2, method: 'mobile', mobileRef: 'REF-A' }),
    payment({ receiptNo: 'T-2026-00011', memberName: 'B', amountUsd: 3.5, method: 'mobile', mobileRef: 'REF-B', paidOn: '2026-03-12' }),
    payment({ receiptNo: 'T-2026-00012', memberName: 'C', amountUsd: 7, method: 'mobile', mobileRef: 'REF-C', voided: { reason: 'Typo', by: 'T', at: '2026-03-12T10:00:00Z' } }),
    payment({ receiptNo: 'T-2026-00013', memberName: 'D', amountUsd: 1, method: 'mobile', mobileRef: null, paidOn: '2026-03-14' }),
    payment({ receiptNo: 'T-2026-00014', memberName: 'E', amountUsd: 9 }),
  ];
  const w = weeklyReport('2026-03-09', '2026-03-15', many);
  const m = monthlyReport('2026-03', [], many, new Map());

  it('rows add up to the report mobile total, with voided and cash receipts left out', () => {
    for (const [lines, total] of [
      [w.mobilePayments, w.totals.mobile],
      [m.mobilePayments, m.received.mobile],
    ] as const) {
      expect(lines.map((l) => l.receiptNo)).toEqual(['T-2026-00010', 'T-2026-00011', 'T-2026-00013']);
      expect(lines.reduce((a, l) => a + l.amountUsd, 0)).toBe(total);
      expect(total).toBe(6.5);
    }
  });

  it('prints the footed total in both reports', () => {
    for (const h of [weeklyReportHtml(w, 'leadership', LOGO, AT), monthlyReportHtml(m, 'leadership', LOGO, AT)]) {
      expect(h).toContain(`<b>Total Mobile Collections</b></td><td class="num"><b>${usd(6.5)}</b>`);
      expect(h).not.toContain('REF-C');
    }
  });

  it('flags a live mobile receipt with no reference instead of hiding it', () => {
    expect(w.mobilePayments.find((l) => l.receiptNo === 'T-2026-00013')!.mobileRef).toBeNull();
    const h = weeklyReportHtml(w, 'leadership', LOGO, AT);
    expect(h).toContain('<td><span class="warn">NO REFERENCE</span></td>');
  });
});

describe('group report HTML stays a summary', () => {
  const html = [weeklyReportHtml(weekly, 'group', LOGO, AT), monthlyReportHtml(monthly, 'group', LOGO, AT)];

  it('carries no references, names, void reasons or sign-off block', () => {
    for (const h of html) {
      expect(h).toContain('GROUP SUMMARY');
      for (const leak of [MOBILE_REF, 'Reconciliation', 'void-alert', 'signoff', 'ATTENTION:', 'Voided receipts', 'Wrong member selected', 'SIGN-OFF', 'Tendai Moyo', 'Tatenda Chikomo']) {
        expect(h, `group report leaks "${leak}"`).not.toContain(leak);
      }
    }
  });

  it('still shows the mobile money total as a number', () => {
    expect(html[0]).toContain(`<td class="num">${usd(2)}</td>`);
  });
});
