import assert from 'node:assert/strict';
import { getHolidaysByDateMap, getHolidaysForMonth } from '../src/utils/holidays';
import { computeUniformKsAxis } from '../src/utils/format';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('December 2026 returns Myanmar National Day and Christmas Day', () => {
  const dec = getHolidaysForMonth(2026, 11);
  assert.ok(dec.some((h) => h.country === 'MM' && h.date === '2026-12-04'));
  assert.ok(dec.some((h) => h.country === 'MM' && h.date === '2026-12-25'));
});

test('April 2026 includes both Thingyan (MM) and Showa Day (JP)', () => {
  const apr = getHolidaysForMonth(2026, 3);
  assert.ok(apr.some((h) => h.country === 'MM' && h.date === '2026-04-17'));
  assert.ok(apr.some((h) => h.country === 'JP' && h.date === '2026-04-29'));
});

test('September 2026 includes Japan Silver Week bridge day', () => {
  const sep = getHolidaysForMonth(2026, 8);
  assert.ok(sep.some((h) => h.country === 'JP' && h.date === '2026-09-21'));
  assert.ok(sep.some((h) => h.country === 'JP' && h.date === '2026-09-22'));
  assert.ok(sep.some((h) => h.country === 'JP' && h.date === '2026-09-23'));
});

test('January 1 2026 date map groups both MM and JP holidays', () => {
  const byDate = getHolidaysByDateMap(2026, 0);
  const jan1 = byDate['2026-01-01'];
  assert.ok(jan1);
  assert.equal(jan1.length, 2);
  assert.deepEqual(
    jan1.map((h) => h.country).sort(),
    ['JP', 'MM']
  );
});

test('Monthly & Daily & Forecast Y-axis samples never mix သိန်း and သန်း', () => {
  const samples = [
    [0, 400_000, 800_000, 1_200_000, 1_600_000], // monthly bar reported mix
    [0, 350_000, 700_000, 1_100_000, 1_400_000], // daily trend reported mix
    [-500_000, 200_000, 2_500_000], // forecast net worth mix
    [0, 250_000, 850_000], // pure lakh
  ];
  for (const vals of samples) {
    const axis = computeUniformKsAxis(vals, 5);
    const labels = axis.ticks.map((t) => axis.formatTick(t, 'my')).filter((l) => l !== '0');
    const hasMillion = labels.some((l) => l.includes('သန်း'));
    const hasLakh = labels.some((l) => l.includes('သိန်း'));
    assert.equal(hasMillion && hasLakh, false, `mixed units on ${JSON.stringify(labels)}`);
    for (let i = 1; i < axis.ticks.length; i++) {
      assert.ok(axis.ticks[i] > axis.ticks[i - 1], 'ticks must be strictly ascending');
    }
  }
});

console.log(`ALL ${passed} HOLIDAY & AXIS TESTS PASSED`);
