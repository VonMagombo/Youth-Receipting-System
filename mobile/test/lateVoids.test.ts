/**
 * Late voids: a receipt paid in one period and voided in a later one.
 *
 * The earlier report already counted that money as received and may be signed off. If the later
 * report did not show the void, money could leave the books with nobody seeing it. These tests
 * pin that every report shows a void made during its period, whenever the receipt was paid.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { monthlyReport, voidedOn, weeklyReport } from '../src/core/reports';
import { createDeviceKey, signClaim } from '../src/core/signing';
import { monthlyReportHtml, weeklyReportHtml } from '../src/core/templates/reportHtml';
import { Repo, Signer } from '../src/db/repo';
import { nodeDb } from './nodeDb';

/** Local wall-clock time, so the tests mean the same thing in any time zone. */
const local = (y: number, m: number, d: number, h = 10, min = 0) => new Date(y, m - 1, d, h, min);

async function setup(start: Date) {
  let now = start;
  const repo = new Repo({ db: nodeDb(), uuid: randomUUID, now: () => now });
  await repo.init();
  const key = createDeviceKey('T', () => new Uint8Array(randomBytes(32)));
  const signer: Signer = { prefix: 'T', keyId: key.keyId, collectorName: 'Treasurer', sign: (c) => signClaim(c, key.privateKeyHex) };
  const member = await repo.addMember({ fullName: 'Tendai Moyo', phone: null, startMonth: '2026-01' }, 'T');
  return { repo, signer, member, setNow: (d: Date) => (now = d) };
}

const LOGO = 'data:image/png;base64,';

describe('a receipt voided in a later week', () => {
  it('appears in the week it was voided, marked as counted earlier, without changing that week’s totals', async () => {
    const t = await setup(local(2026, 3, 6)); // Friday of week 2–8 March
    const p = await t.repo.recordPayment({ memberId: t.member.id, amountUsd: 3, method: 'mobile', mobileRef: 'MP1', months: ['2026-01', '2026-02', '2026-03'] }, t.signer);
    t.setNow(local(2026, 3, 11)); // Wednesday of the next week
    await t.repo.voidPayment(p.id, 'Money never received', 'Treasurer');

    const d = await t.repo.reportData('2026-03-09', '2026-03-15');
    const w = weeklyReport('2026-03-09', '2026-03-15', d.payments);
    expect(w.voided).toEqual([
      { receiptNo: 'T-2026-00001', amountUsd: 3, reason: 'Money never received', by: 'Treasurer', paidOn: '2026-03-06', fromEarlierPeriod: true },
    ]);
    expect(w.totals).toEqual({ receipts: 0, total: 0, cash: 0, mobile: 0 });
    expect(w.ranges).toEqual([]);
    expect(w.mobilePayments).toEqual([]);

    const h = weeklyReportHtml(w, 'leadership', LOGO, 'now');
    expect(h).toContain('ATTENTION: 1 RECEIPT VOIDED ($3.00)');
    expect(h).toContain('1 of these was paid before this period ($3.00).');
    expect(h).toContain('Paid 6 Mar 2026, may be counted in an earlier report');
  });

  it('does not call a receipt dated after the period "earlier"', async () => {
    const t = await setup(local(2026, 3, 11));
    // Dated the following week (a back-dated void of a forward-dated receipt): not counted by any earlier report.
    const p = await t.repo.recordPayment({ memberId: t.member.id, amountUsd: 1, method: 'cash', mobileRef: null, months: ['2026-01'], paidOn: '2026-03-20' }, t.signer);
    await t.repo.voidPayment(p.id, 'Wrong date entered', 'Treasurer');
    const d = await t.repo.reportData('2026-03-09', '2026-03-15');
    const w = weeklyReport('2026-03-09', '2026-03-15', d.payments);
    expect(w.voided).toMatchObject([{ receiptNo: 'T-2026-00001', paidOn: '2026-03-20', fromEarlierPeriod: false }]);
    expect(weeklyReportHtml(w, 'leadership', LOGO, 'now')).not.toContain('earlier report');
    const mr = monthlyReport('2026-03', d.members, d.payments, d.exempt);
    expect(mr.voided).toMatchObject([{ fromEarlierPeriod: false }]);
  });

  it('still shows in the week it was paid when that report is printed again', async () => {
    const t = await setup(local(2026, 3, 6));
    const p = await t.repo.recordPayment({ memberId: t.member.id, amountUsd: 1, method: 'cash', mobileRef: null, months: ['2026-01'] }, t.signer);
    t.setNow(local(2026, 3, 11));
    await t.repo.voidPayment(p.id, 'Wrong member', 'Treasurer');
    const d = await t.repo.reportData('2026-03-02', '2026-03-08');
    const w = weeklyReport('2026-03-02', '2026-03-08', d.payments);
    expect(w.voided).toMatchObject([{ receiptNo: 'T-2026-00001', fromEarlierPeriod: false }]);
    expect(weeklyReportHtml(w, 'leadership', LOGO, 'now')).not.toContain('counted in an earlier report');
  });

  it('does not reach back: a week with neither the payment nor the void shows nothing', async () => {
    const t = await setup(local(2026, 3, 6));
    const p = await t.repo.recordPayment({ memberId: t.member.id, amountUsd: 1, method: 'cash', mobileRef: null, months: ['2026-01'] }, t.signer);
    t.setNow(local(2026, 3, 11));
    await t.repo.voidPayment(p.id, 'Wrong member', 'Treasurer');
    const d = await t.repo.reportData('2026-03-16', '2026-03-22');
    expect(weeklyReport('2026-03-16', '2026-03-22', d.payments).voided).toEqual([]);
  });
});

describe('a receipt voided after the month end', () => {
  it('appears in the next month’s report as counted earlier, and February keeps its own record', async () => {
    const t = await setup(local(2026, 2, 27));
    const p = await t.repo.recordPayment({ memberId: t.member.id, amountUsd: 2, method: 'cash', mobileRef: null, months: ['2026-01', '2026-02'] }, t.signer);
    t.setNow(local(2026, 3, 2));
    await t.repo.voidPayment(p.id, 'Duplicate of a paper receipt', 'Treasurer');

    const march = await t.repo.reportData('2026-01-01', '2026-03-31');
    const mr = monthlyReport('2026-03', march.members, march.payments, march.exempt);
    expect(mr.voided).toMatchObject([{ receiptNo: 'T-2026-00001', paidOn: '2026-02-27', fromEarlierPeriod: true }]);
    expect(mr.received.total).toBe(0);
    expect(monthlyReportHtml(mr, 'leadership', LOGO, 'now')).toContain('Paid 27 Feb 2026, may be counted in an earlier report');

    const feb = await t.repo.reportData('2026-01-01', '2026-02-31');
    expect(monthlyReport('2026-02', feb.members, feb.payments, feb.exempt).voided).toMatchObject([{ fromEarlierPeriod: false }]);
  });

  it('reaches a receipt paid in the previous year', async () => {
    const t = await setup(local(2025, 12, 30));
    const m = await t.repo.addMember({ fullName: 'Rudo Banda', phone: null, startMonth: '2025-01' }, 'T');
    const p = await t.repo.recordPayment({ memberId: m.id, amountUsd: 1, method: 'cash', mobileRef: null, months: ['2025-01'] }, t.signer);
    t.setNow(local(2026, 1, 3));
    await t.repo.voidPayment(p.id, 'Paid twice', 'Treasurer');
    const jan = await t.repo.reportData('2026-01-01', '2026-01-31');
    const mr = monthlyReport('2026-01', jan.members, jan.payments, jan.exempt);
    expect(mr.voided).toMatchObject([{ paidOn: '2025-12-30', fromEarlierPeriod: true }]);
    expect(mr.yearToDate.total).toBe(0);
  });
});

describe('void dates are local days, not UTC days', () => {
  it('runs off UTC, otherwise the cases below cannot tell local days from UTC days', () => {
    // `npm test` pins TZ=Africa/Harare; CI also runs this file in UTC+14 and UTC-8.
    expect(new Date(2026, 2, 9).getTimezoneOffset()).not.toBe(0);
  });

  it('counts a void made just after local midnight on the local day', async () => {
    const t = await setup(local(2026, 3, 6));
    const p = await t.repo.recordPayment({ memberId: t.member.id, amountUsd: 1, method: 'cash', mobileRef: null, months: ['2026-01'] }, t.signer);
    const justAfterMidnight = local(2026, 3, 9, 0, 30); // Monday 00:30 local; in Harare (UTC+2) that is Sunday in UTC
    t.setNow(justAfterMidnight);
    await t.repo.voidPayment(p.id, 'Wrong amount', 'Treasurer');
    expect(voidedOn(justAfterMidnight.toISOString())).toBe('2026-03-09');

    const thisWeek = await t.repo.reportData('2026-03-09', '2026-03-15');
    expect(weeklyReport('2026-03-09', '2026-03-15', thisWeek.payments).voided).toMatchObject([{ fromEarlierPeriod: true }]);
    const lastWeek = await t.repo.reportData('2026-03-02', '2026-03-08');
    expect(weeklyReport('2026-03-02', '2026-03-08', lastWeek.payments).voided).toMatchObject([{ fromEarlierPeriod: false }]);
  });

  it('counts a void made just before local midnight on the local day', async () => {
    const t = await setup(local(2026, 3, 6));
    const p = await t.repo.recordPayment({ memberId: t.member.id, amountUsd: 1, method: 'cash', mobileRef: null, months: ['2026-01'] }, t.signer);
    t.setNow(local(2026, 3, 15, 23, 45)); // Sunday night; in a UTC-minus zone that is Monday in UTC
    await t.repo.voidPayment(p.id, 'Wrong amount', 'Treasurer');
    const d = await t.repo.reportData('2026-03-09', '2026-03-15');
    expect(weeklyReport('2026-03-09', '2026-03-15', d.payments).voided).toMatchObject([{ fromEarlierPeriod: true }]);
    const next = await t.repo.reportData('2026-03-16', '2026-03-22');
    expect(weeklyReport('2026-03-16', '2026-03-22', next.payments).voided).toEqual([]);
  });
});
