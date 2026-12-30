/**
 * Offline Myanmar Lunisolar Calendar calculation utility
 * Based on Dr. Yan Naing Aye's `mmcal` Julian Day Number (JDN) -> Myanmar Era (ME) algorithm.
 * Returns accurate Myanmar year, month, moon phase, and compact cell labels (Western numerals 0-9).
 */

export interface MyanmarLunarDate {
  myYear: number;
  monthIndex: number; // 0 = First Waso, 1 = Tagu, ..., 4 = Waso, ..., 12 = Tabaung
  monthType: number; // 0 = common/first, 1 = late/second
  monthNameMy: string;
  monthNameEn: string;
  moonPhase: 0 | 1 | 2 | 3; // 0 = waxing, 1 = full moon, 2 = waning, 3 = new moon
  fortnightDay: number; // 1..15
  shortLabelMy: string; // e.g., "ဆန်း 5", "ပြည့်", "ဆုတ် 3", "ကွယ်"
  shortLabelEn: string; // e.g., "Wx 5", "FM", "Wn 3", "NM"
  isFullOrNewMoon: boolean;
}

const MM_MONTHS_MY = [
  'ပဝါဆို', // 0: First Waso
  'တန်ခူး', // 1: Tagu
  'ကဆုန်', // 2: Kason
  'နယုန်', // 3: Nayon
  'ဝါဆို', // 4: Waso (or 2nd Waso in watat year)
  'ဝါခေါင်', // 5: Wagaung
  'တော်သလင်း', // 6: Tawthalin
  'သီတင်းကျွတ်', // 7: Thadingyut
  'တန်ဆောင်မုန်း', // 8: Tazaungmon
  'နတ်တော်', // 9: Nadaw
  'ပြာသို', // 10: Pyatho
  'တပို့တွဲ', // 11: Tabodwe
  'တပေါင်း', // 12: Tabaung
];

const MM_MONTHS_EN = [
  '1st Waso',
  'Tagu',
  'Kason',
  'Nayon',
  'Waso',
  'Wagaung',
  'Tawthalin',
  'Thadingyut',
  'Tazaungmone',
  'Nadaw',
  'Pyatho',
  'Tabodwe',
  'Tabaung',
];

const SY = 1577917828 / 4320000; // Solar year (365.2587565)
const LM = 1577917828 / 53433336; // Lunar month (29.53058795)
const MO = 1954168.050623; // Beginning of 0 ME

function getMyConst(my: number): { EI: number; WO: number; NM: number; EW: number } {
  let EI: number;
  let WO: number;
  let NM: number;
  let EW = 0;
  const fme: Array<[number, number]> = [];
  const wte: number[] = [];

  if (my >= 1312) {
    // 3rd era
    EI = 3;
    WO = -0.5;
    NM = 8;
    fme.push([1377, 1]);
    wte.push(1344, 1345);
  } else if (my >= 1217) {
    // 2nd era
    EI = 2;
    WO = -1;
    NM = 4;
    fme.push([1234, 1], [1261, -1]);
    wte.push(1263, 1264);
  } else if (my >= 1100) {
    EI = 1.3;
    WO = -0.85;
    NM = -1;
    fme.push(
      [1120, 1],
      [1126, -1],
      [1150, 1],
      [1172, -1],
      [1207, 1]
    );
    wte.push(1201, 1202);
  } else if (my >= 798) {
    EI = 1.2;
    WO = -1.1;
    NM = -1;
    fme.push(
      [813, -1],
      [849, -1],
      [851, -1],
      [854, -1],
      [927, -1],
      [933, -1],
      [936, -1],
      [938, -1],
      [949, -1],
      [952, -1],
      [963, -1],
      [968, -1],
      [1039, -1]
    );
  } else {
    EI = 1.1;
    WO = -1.1;
    NM = -1;
    fme.push(
      [205, 1],
      [246, 1],
      [471, 1],
      [572, -1],
      [651, 1],
      [653, 2],
      [656, 1],
      [672, 1],
      [729, 1],
      [767, -1]
    );
  }

  for (let i = 0; i < fme.length; i++) {
    if (fme[i][0] === my) {
      WO += fme[i][1];
      break;
    }
  }
  for (let i = 0; i < wte.length; i++) {
    if (wte[i] === my) {
      EW = 1;
      break;
    }
  }
  return { EI, WO, NM, EW };
}

function chkWatat(my: number): { fm: number; watat: number } {
  const { EI, WO, NM, EW } = getMyConst(my);
  const TA = (SY / 12 - LM) * (12 - NM);
  let ed = (SY * (my + 3739)) % LM;
  if (ed < TA) ed += LM;
  const fm = Math.round(SY * my + MO - ed + 4.5 * LM + WO);
  let watat = 0;

  if (EI >= 2) {
    const TW = LM - (SY / 12 - LM) * NM;
    if (ed >= TW) watat = 1;
  } else {
    watat = (my * 7 + 2) % 19;
    if (watat < 0) watat += 19;
    watat = Math.floor(watat / 12);
  }
  watat ^= EW;
  return { fm, watat };
}

function chkMy(my: number): { myt: number; tg1: number; fm: number; werr: number } {
  let yd = 0;
  let y1: { fm: number; watat: number };
  let nd = 0;
  let werr = 0;
  let fm = 0;

  const y2 = chkWatat(my);
  let myt = y2.watat;

  do {
    yd++;
    y1 = chkWatat(my - yd);
  } while (y1.watat === 0 && yd < 3);

  if (myt) {
    nd = (y2.fm - y1.fm) % 354;
    myt = Math.floor(nd / 31) + 1;
    fm = y2.fm;
    if (nd !== 30 && nd !== 31) werr = 1;
  } else {
    fm = y1.fm + 354 * yd;
  }
  const tg1 = y1.fm + 354 * yd - 102;
  return { myt, tg1, fm, werr };
}

/** Convert Gregorian date (year, month 1..12, day 1..31) to Julian Day Number (integer at noon). */
export function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

/** Convert Julian Day Number to Myanmar lunar date. */
export function jdnToMyanmarLunar(jdnInput: number): MyanmarLunarDate {
  const jdn = Math.round(jdnInput);
  let my = Math.floor((jdn - 0.5 - MO) / SY);
  let yo = chkMy(my);
  let dd = jdn - yo.tg1 + 1;
  const b = Math.floor(yo.myt / 2);
  const c = Math.floor(1 / (yo.myt + 1));
  const myl = 354 + (1 - c) * 30 + b;
  const mmt = Math.floor((dd - 1) / myl);
  dd -= mmt * myl;
  const a = Math.floor((dd + 423) / 512);
  let mm = Math.floor((dd - b * a + c * a * 30 + 29.26) / 29.544);
  const e = Math.floor((mm + 12) / 16);
  const f = Math.floor((mm + 11) / 16);
  const md = dd - Math.floor(29.544 * mm - 29.26) - b * e + c * f * 30;
  mm += f * 3 - e * 4;

  // Keep Myanmar year aligned with official mmcal (New Year's Eve stays in previous ME year)
  if (jdn < yo.tg1) {
    my = my - 1;
  }

  let mml = 30 - (mm % 2);
  if (mm === 3) mml += b; // Nayon in big watat year has 30 days
  const mp = (Math.floor((md + 1) / 16) + Math.floor(md / 16) + Math.floor(md / mml)) as 0 | 1 | 2 | 3;
  const fd = md - 15 * Math.floor(md / 16);

  const monthIndex = mm === 0 ? 0 : Math.min(12, Math.max(1, mm));
  let monthNameMy = MM_MONTHS_MY[monthIndex] || MM_MONTHS_MY[1];
  let monthNameEn = MM_MONTHS_EN[monthIndex] || MM_MONTHS_EN[1];
  if (mmt === 1) {
    monthNameMy = `နှောင်း${monthNameMy}`;
    monthNameEn = `Late ${monthNameEn}`;
  } else if (yo.myt > 0 && mm === 4) {
    monthNameMy = 'ဒုဝါဆို';
    monthNameEn = '2nd Waso';
  }

  let shortLabelMy = '';
  let shortLabelEn = '';
  if (mp === 0) {
    shortLabelMy = `ဆန်း ${fd}`;
    shortLabelEn = `Wx ${fd}`;
  } else if (mp === 1) {
    shortLabelMy = 'ပြည့်';
    shortLabelEn = 'FM';
  } else if (mp === 2) {
    shortLabelMy = `ဆုတ် ${fd}`;
    shortLabelEn = `Wn ${fd}`;
  } else {
    shortLabelMy = 'ကွယ်';
    shortLabelEn = 'NM';
  }

  return {
    myYear: my,
    monthIndex,
    monthType: mmt,
    monthNameMy,
    monthNameEn,
    moonPhase: mp,
    fortnightDay: fd,
    shortLabelMy,
    shortLabelEn,
    isFullOrNewMoon: mp === 1 || mp === 3,
  };
}

/** Get Myanmar lunar date for a Gregorian date (`year`, 0-indexed `monthZeroIndexed`, `day` 1..31). */
export function getMyanmarLunarDate(year: number, monthZeroIndexed: number, day: number): MyanmarLunarDate {
  return jdnToMyanmarLunar(gregorianToJdn(year, monthZeroIndexed + 1, day));
}

/** Get Myanmar lunar date from ISO date string `YYYY-MM-DD`. */
export function getMyanmarLunarFromIso(dateStr: string): MyanmarLunarDate {
  const [y, m, d] = dateStr.split('-').map(Number);
  return getMyanmarLunarDate(y, (m || 1) - 1, d || 1);
}

/** Format full readable Myanmar lunar date (e.g., "နတ်တော် လဆုတ် 4" / "Nadaw Waning 4"). */
export function formatMyanmarLunarFull(lunar: MyanmarLunarDate, lang: 'my' | 'en' = 'my'): string {
  if (lang === 'en') {
    if (lunar.moonPhase === 0) return `${lunar.monthNameEn} Waxing ${lunar.fortnightDay}`;
    if (lunar.moonPhase === 1) return `${lunar.monthNameEn} Full Moon`;
    if (lunar.moonPhase === 2) return `${lunar.monthNameEn} Waning ${lunar.fortnightDay}`;
    return `${lunar.monthNameEn} New Moon`;
  }
  if (lunar.moonPhase === 0) return `${lunar.monthNameMy} လဆန်း ${lunar.fortnightDay}`;
  if (lunar.moonPhase === 1) return `${lunar.monthNameMy} လပြည့်`;
  if (lunar.moonPhase === 2) return `${lunar.monthNameMy} လဆုတ် ${lunar.fortnightDay}`;
  return `${lunar.monthNameMy} လကွယ်`;
}

/** Get unique Myanmar lunar month name(s) spanning a Gregorian month (e.g., "နတ်တော် · ပြာသို"). */
export function getMyanmarLunarMonthSpan(
  year: number,
  monthZeroIndexed: number,
  lang: 'my' | 'en' = 'my'
): string {
  const daysInMonth = new Date(year, monthZeroIndexed + 1, 0).getDate();
  const seen: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const info = getMyanmarLunarDate(year, monthZeroIndexed, d);
    const label = lang === 'en' ? info.monthNameEn : info.monthNameMy;
    if (!seen.includes(label)) {
      seen.push(label);
    }
  }
  return seen.join(' · ');
}

/**
 * Compact signed numeric formatter for 390px mobile calendar cells.
 * Shows `+`/`-` prefix and digits with optional `k`/`M` suffix only — NO currency words (`ကျပ်`/`သိန်း`).
 * Examples: 50000 -> "+50k", -120000 -> "-120k", 1500000 -> "+1.5M", -500 -> "-500", 0 -> "0".
 */
export function formatCompactNetSigned(amount: number): string {
  const rounded = Math.round(amount);
  if (rounded === 0) return '0';
  const sign = rounded > 0 ? '+' : '-';
  const abs = Math.abs(rounded);

  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    const text = m >= 10 ? String(Math.round(m)) : m.toFixed(1).replace(/\.0$/, '');
    return `${sign}${text}M`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    const text = k >= 10 ? String(Math.round(k)) : k.toFixed(1).replace(/\.0$/, '');
    return `${sign}${text}k`;
  }
  return `${sign}${abs}`;
}
