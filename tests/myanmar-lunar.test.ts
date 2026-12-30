import assert from 'node:assert/strict';
import {
  formatCompactNetSigned,
  formatMyanmarLunarFull,
  getMyanmarLunarFromIso,
  getMyanmarLunarMonthSpan,
} from '../src/utils/myanmarLunar';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('2026 official Myanmar full moon days match mmcal', () => {
  assert.equal(getMyanmarLunarFromIso('2026-02-01').shortLabelMy, 'ပြည့်');
  assert.equal(getMyanmarLunarFromIso('2026-03-02').shortLabelMy, 'ပြည့်');
  assert.equal(getMyanmarLunarFromIso('2026-04-30').shortLabelMy, 'ပြည့်');
  assert.equal(getMyanmarLunarFromIso('2026-05-30').shortLabelMy, 'ပြည့်');
  assert.equal(getMyanmarLunarFromIso('2026-07-29').shortLabelMy, 'ပြည့်');
  assert.equal(getMyanmarLunarFromIso('2026-10-26').shortLabelMy, 'ပြည့်');
  assert.equal(getMyanmarLunarFromIso('2026-11-24').shortLabelMy, 'ပြည့်');
});

test('2027 official Myanmar full moon days match mmcal', () => {
  assert.equal(getMyanmarLunarFromIso('2027-01-22').shortLabelMy, 'ပြည့်');
  assert.equal(getMyanmarLunarFromIso('2027-02-21').shortLabelMy, 'ပြည့်');
  assert.equal(getMyanmarLunarFromIso('2027-03-22').shortLabelMy, 'ပြည့်');
  assert.equal(getMyanmarLunarFromIso('2027-05-20').shortLabelMy, 'ပြည့်');
  assert.equal(getMyanmarLunarFromIso('2027-07-18').shortLabelMy, 'ပြည့်');
  assert.equal(getMyanmarLunarFromIso('2027-10-15').shortLabelMy, 'ပြည့်');
  assert.equal(getMyanmarLunarFromIso('2027-11-13').shortLabelMy, 'ပြည့်');
});

test('Myanmar New Year boundary keeps ME 1387 on Apr 16 and starts ME 1388 on Apr 17', () => {
  assert.equal(getMyanmarLunarFromIso('2026-04-16').myYear, 1387);
  assert.equal(getMyanmarLunarFromIso('2026-04-17').myYear, 1388);
});

test('December 2026 new moon, full moon, and lunar month span match expected labels', () => {
  assert.equal(getMyanmarLunarFromIso('2026-12-09').shortLabelMy, 'ကွယ်');
  assert.equal(getMyanmarLunarFromIso('2026-12-24').shortLabelMy, 'ပြည့်');
  assert.equal(getMyanmarLunarFromIso('2026-12-27').shortLabelMy, 'ဆုတ် 3');
  assert.equal(formatMyanmarLunarFull(getMyanmarLunarFromIso('2026-12-28'), 'my'), 'နတ်တော် လဆုတ် 4');
  assert.equal(formatMyanmarLunarFull(getMyanmarLunarFromIso('2026-12-24'), 'my'), 'နတ်တော် လပြည့်');
  assert.equal(formatMyanmarLunarFull(getMyanmarLunarFromIso('2026-12-09'), 'my'), 'တန်ဆောင်မုန်း လကွယ်');
  assert.equal(formatMyanmarLunarFull(getMyanmarLunarFromIso('2026-12-28'), 'en'), 'Nadaw Waning 4');
  assert.equal(getMyanmarLunarMonthSpan(2026, 11, 'my'), 'တန်ဆောင်မုန်း · နတ်တော်');
  assert.equal(getMyanmarLunarMonthSpan(2026, 11, 'en'), 'Tazaungmone · Nadaw');
});

test('formatCompactNetSigned outputs compact +/- numeric values with no currency text', () => {
  assert.equal(formatCompactNetSigned(50000), '+50k');
  assert.equal(formatCompactNetSigned(-120000), '-120k');
  assert.equal(formatCompactNetSigned(3500), '+3.5k');
  assert.equal(formatCompactNetSigned(1500000), '+1.5M');
  assert.equal(formatCompactNetSigned(-2000000), '-2M');
  assert.equal(formatCompactNetSigned(-500), '-500');
  assert.equal(formatCompactNetSigned(0), '0');
});

console.log(`ALL ${passed} MYANMAR LUNAR & NET FORMATTER TESTS PASSED`);
