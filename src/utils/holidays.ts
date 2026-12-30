export type HolidayCountry = 'MM' | 'JP';

export interface PublicHoliday {
  date: string; // YYYY-MM-DD
  country: HolidayCountry;
  nameMy: string;
  nameEn: string;
}

/**
 * Official public holidays for Myanmar (MOIP/MOFA/DICA) and Japan (Cabinet Office)
 * for 2026 and 2027. Works 100% offline.
 */
export const PUBLIC_HOLIDAYS: readonly PublicHoliday[] = [
  // --- Myanmar 2026 ---
  { date: '2026-01-01', country: 'MM', nameMy: 'နှစ်သစ်ကူးနေ့', nameEn: "New Year's Day" },
  { date: '2026-01-02', country: 'MM', nameMy: 'နှစ်သစ်ကူး ရုံးပိတ်ရက်', nameEn: "New Year's Holiday" },
  { date: '2026-01-04', country: 'MM', nameMy: 'လွတ်လပ်ရေးနေ့', nameEn: 'Independence Day' },
  { date: '2026-02-12', country: 'MM', nameMy: 'ပြည်ထောင်စုနေ့', nameEn: 'Union Day' },
  { date: '2026-02-13', country: 'MM', nameMy: 'ပြည်ထောင်စုနေ့ အပိုပိတ်ရက်', nameEn: 'Union Day Holiday' },
  { date: '2026-02-16', country: 'MM', nameMy: 'တရုတ်နှစ်သစ်ကူး ရုံးပိတ်ရက်', nameEn: 'Chinese New Year Holiday' },
  { date: '2026-02-17', country: 'MM', nameMy: 'တရုတ်နှစ်သစ်ကူးနေ့', nameEn: 'Chinese New Year' },
  { date: '2026-03-02', country: 'MM', nameMy: 'တောင်သူလယ်သမားနေ့ / တပေါင်းလပြည့်', nameEn: "Peasants' Day / Full Moon of Tabaung" },
  { date: '2026-03-27', country: 'MM', nameMy: 'တပ်မတော်နေ့', nameEn: 'Armed Forces Day' },
  { date: '2026-04-11', country: 'MM', nameMy: 'မဟာသင်္ကြန် ရုံးပိတ်ရက်', nameEn: 'Thingyan Holiday' },
  { date: '2026-04-12', country: 'MM', nameMy: 'မဟာသင်္ကြန် ရုံးပိတ်ရက်', nameEn: 'Thingyan Holiday' },
  { date: '2026-04-13', country: 'MM', nameMy: 'သင်္ကြန်အကြိုနေ့', nameEn: 'Thingyan Eve' },
  { date: '2026-04-14', country: 'MM', nameMy: 'သင်္ကြန်အကျနေ့', nameEn: 'Thingyan Day 1' },
  { date: '2026-04-15', country: 'MM', nameMy: 'သင်္ကြန်အကြတ်နေ့', nameEn: 'Thingyan Day 2' },
  { date: '2026-04-16', country: 'MM', nameMy: 'သင်္ကြန်အတက်နေ့', nameEn: 'Thingyan Day 3' },
  { date: '2026-04-17', country: 'MM', nameMy: 'မြန်မာနှစ်ဆန်း ၁ ရက်နေ့', nameEn: "Myanmar New Year's Day" },
  { date: '2026-04-18', country: 'MM', nameMy: 'မဟာသင်္ကြန် ရုံးပိတ်ရက်', nameEn: 'Thingyan Holiday' },
  { date: '2026-04-19', country: 'MM', nameMy: 'မဟာသင်္ကြန် ရုံးပိတ်ရက်', nameEn: 'Thingyan Holiday' },
  { date: '2026-04-30', country: 'MM', nameMy: 'ကဆုန်လပြည့်နေ့', nameEn: 'Full Moon Day of Kasong' },
  { date: '2026-05-01', country: 'MM', nameMy: 'အလုပ်သမားနေ့', nameEn: 'Labour Day' },
  { date: '2026-07-19', country: 'MM', nameMy: 'အာဇာနည်နေ့', nameEn: "Martyrs' Day" },
  { date: '2026-07-29', country: 'MM', nameMy: 'ဝါဆိုလပြည့်နေ့', nameEn: 'Full Moon Day of Waso' },
  { date: '2026-10-25', country: 'MM', nameMy: 'သီတင်းကျွတ်လပြည့် အဖိတ်နေ့', nameEn: 'Thadingyut Holiday' },
  { date: '2026-10-26', country: 'MM', nameMy: 'သီတင်းကျွတ်လပြည့်နေ့', nameEn: 'Full Moon Day of Thadingyut' },
  { date: '2026-10-27', country: 'MM', nameMy: 'သီတင်းကျွတ် ရုံးပိတ်ရက်', nameEn: 'Thadingyut Holiday' },
  { date: '2026-11-23', country: 'MM', nameMy: 'တန်ဆောင်မုန်းလပြည့် အဖိတ်နေ့', nameEn: 'Tazaungmone Holiday' },
  { date: '2026-11-24', country: 'MM', nameMy: 'တန်ဆောင်မုန်းလပြည့်နေ့', nameEn: 'Full Moon Day of Tazaungmone' },
  { date: '2026-12-04', country: 'MM', nameMy: 'အမျိုးသားနေ့', nameEn: 'National Day' },
  { date: '2026-12-25', country: 'MM', nameMy: 'ခရစ္စမတ်နေ့', nameEn: 'Christmas Day' },

  // --- Japan 2026 ---
  { date: '2026-01-01', country: 'JP', nameMy: 'နှစ်သစ်ကူးနေ့ (ဂျပန်)', nameEn: "New Year's Day (JP)" },
  { date: '2026-01-12', country: 'JP', nameMy: 'အရွယ်ရောက်သူများနေ့', nameEn: 'Coming of Age Day' },
  { date: '2026-02-11', country: 'JP', nameMy: 'အမျိုးသားတည်ထောင်ခြင်းနေ့', nameEn: 'National Foundation Day' },
  { date: '2026-02-23', country: 'JP', nameMy: 'ဧကရာဇ် မွေးနေ့', nameEn: "Emperor's Birthday" },
  { date: '2026-03-20', country: 'JP', nameMy: 'နွေဦး နေ့ညညီမျှနေ့', nameEn: 'Vernal Equinox Day' },
  { date: '2026-04-29', country: 'JP', nameMy: 'ရှိုးဝါနေ့', nameEn: 'Showa Day' },
  { date: '2026-05-03', country: 'JP', nameMy: 'ဖွဲ့စည်းပုံအခြေခံဥပဒေနေ့', nameEn: 'Constitution Memorial Day' },
  { date: '2026-05-04', country: 'JP', nameMy: 'စိမ်းလန်းစိုပြည်ရေးနေ့', nameEn: 'Greenery Day' },
  { date: '2026-05-05', country: 'JP', nameMy: 'ကလေးများနေ့', nameEn: "Children's Day" },
  { date: '2026-05-06', country: 'JP', nameMy: 'အစားထိုး ရုံးပိတ်ရက်', nameEn: 'Substitute Holiday' },
  { date: '2026-07-20', country: 'JP', nameMy: 'ပင်လယ်ပြင်နေ့', nameEn: 'Marine Day' },
  { date: '2026-08-11', country: 'JP', nameMy: 'တောင်တန်းနေ့', nameEn: 'Mountain Day' },
  { date: '2026-09-21', country: 'JP', nameMy: 'သက်ကြီးရွယ်အို ဂါရဝပြုနေ့', nameEn: 'Respect for the Aged Day' },
  { date: '2026-09-22', country: 'JP', nameMy: 'Silver Week အထူးပိတ်ရက်', nameEn: "Citizens' Holiday (Silver Week)" },
  { date: '2026-09-23', country: 'JP', nameMy: 'ဆောင်းဦး နေ့ညညီမျှနေ့', nameEn: 'Autumnal Equinox Day' },
  { date: '2026-10-12', country: 'JP', nameMy: 'အားကစားနေ့', nameEn: 'Sports Day' },
  { date: '2026-11-03', country: 'JP', nameMy: 'ယဉ်ကျေးမှုနေ့', nameEn: 'Culture Day' },
  { date: '2026-11-23', country: 'JP', nameMy: 'အလုပ်သမား ကျေးဇူးတင်နေ့', nameEn: 'Labor Thanksgiving Day' },

  // --- Myanmar 2027 ---
  { date: '2027-01-01', country: 'MM', nameMy: 'နှစ်သစ်ကူးနေ့', nameEn: "New Year's Day" },
  { date: '2027-01-04', country: 'MM', nameMy: 'လွတ်လပ်ရေးနေ့', nameEn: 'Independence Day' },
  { date: '2027-01-08', country: 'MM', nameMy: 'ကရင်နှစ်သစ်ကူးနေ့', nameEn: 'Kayin New Year Day' },
  { date: '2027-02-12', country: 'MM', nameMy: 'ပြည်ထောင်စုနေ့', nameEn: 'Union Day' },
  { date: '2027-03-02', country: 'MM', nameMy: 'တောင်သူလယ်သမားနေ့', nameEn: "Peasants' Day" },
  { date: '2027-03-22', country: 'MM', nameMy: 'တပေါင်းလပြည့်နေ့', nameEn: 'Full Moon Day of Tabaung' },
  { date: '2027-03-27', country: 'MM', nameMy: 'တပ်မတော်နေ့', nameEn: 'Armed Forces Day' },
  { date: '2027-04-13', country: 'MM', nameMy: 'သင်္ကြန်အကြိုနေ့', nameEn: 'Thingyan Eve' },
  { date: '2027-04-14', country: 'MM', nameMy: 'သင်္ကြန်အကျနေ့', nameEn: 'Thingyan Day 1' },
  { date: '2027-04-15', country: 'MM', nameMy: 'သင်္ကြန်အကြတ်နေ့', nameEn: 'Thingyan Day 2' },
  { date: '2027-04-16', country: 'MM', nameMy: 'သင်္ကြန်အတက်နေ့', nameEn: 'Thingyan Day 3' },
  { date: '2027-04-17', country: 'MM', nameMy: 'မြန်မာနှစ်ဆန်း ၁ ရက်နေ့', nameEn: "Myanmar New Year's Day" },
  { date: '2027-05-01', country: 'MM', nameMy: 'အလုပ်သမားနေ့', nameEn: 'Labour Day' },
  { date: '2027-05-20', country: 'MM', nameMy: 'ကဆုန်လပြည့်နေ့', nameEn: 'Full Moon Day of Kasong' },
  { date: '2027-07-18', country: 'MM', nameMy: 'ဝါဆိုလပြည့်နေ့', nameEn: 'Full Moon Day of Waso' },
  { date: '2027-07-19', country: 'MM', nameMy: 'အာဇာနည်နေ့', nameEn: "Martyrs' Day" },
  { date: '2027-10-14', country: 'MM', nameMy: 'သီတင်းကျွတ်လပြည့် အဖိတ်နေ့', nameEn: 'Thadingyut Holiday' },
  { date: '2027-10-15', country: 'MM', nameMy: 'သီတင်းကျွတ်လပြည့်နေ့', nameEn: 'Full Moon Day of Thadingyut' },
  { date: '2027-10-16', country: 'MM', nameMy: 'သီတင်းကျွတ် ရုံးပိတ်ရက်', nameEn: 'Thadingyut Holiday' },
  { date: '2027-11-12', country: 'MM', nameMy: 'တန်ဆောင်မုန်းလပြည့် အဖိတ်နေ့', nameEn: 'Tazaungmone Holiday' },
  { date: '2027-11-13', country: 'MM', nameMy: 'တန်ဆောင်မုန်းလပြည့်နေ့', nameEn: 'Full Moon Day of Tazaungmone' },
  { date: '2027-11-25', country: 'MM', nameMy: 'အမျိုးသားနေ့', nameEn: 'National Day' },
  { date: '2027-12-25', country: 'MM', nameMy: 'ခရစ္စမတ်နေ့', nameEn: 'Christmas Day' },
  { date: '2027-12-28', country: 'MM', nameMy: 'ကရင်နှစ်သစ်ကူးနေ့', nameEn: 'Kayin New Year Day' },

  // --- Japan 2027 ---
  { date: '2027-01-01', country: 'JP', nameMy: 'နှစ်သစ်ကူးနေ့ (ဂျပန်)', nameEn: "New Year's Day (JP)" },
  { date: '2027-01-11', country: 'JP', nameMy: 'အရွယ်ရောက်သူများနေ့', nameEn: 'Coming of Age Day' },
  { date: '2027-02-11', country: 'JP', nameMy: 'အမျိုးသားတည်ထောင်ခြင်းနေ့', nameEn: 'National Foundation Day' },
  { date: '2027-02-23', country: 'JP', nameMy: 'ဧကရာဇ် မွေးနေ့', nameEn: "Emperor's Birthday" },
  { date: '2027-03-21', country: 'JP', nameMy: 'နွေဦး နေ့ညညီမျှနေ့', nameEn: 'Vernal Equinox Day' },
  { date: '2027-03-22', country: 'JP', nameMy: 'အစားထိုး ရုံးပိတ်ရက်', nameEn: 'Substitute Holiday' },
  { date: '2027-04-29', country: 'JP', nameMy: 'ရှိုးဝါနေ့', nameEn: 'Showa Day' },
  { date: '2027-05-03', country: 'JP', nameMy: 'ဖွဲ့စည်းပုံအခြေခံဥပဒေနေ့', nameEn: 'Constitution Memorial Day' },
  { date: '2027-05-04', country: 'JP', nameMy: 'စိမ်းလန်းစိုပြည်ရေးနေ့', nameEn: 'Greenery Day' },
  { date: '2027-05-05', country: 'JP', nameMy: 'ကလေးများနေ့', nameEn: "Children's Day" },
  { date: '2027-07-19', country: 'JP', nameMy: 'ပင်လယ်ပြင်နေ့', nameEn: 'Marine Day' },
  { date: '2027-08-11', country: 'JP', nameMy: 'တောင်တန်းနေ့', nameEn: 'Mountain Day' },
  { date: '2027-09-20', country: 'JP', nameMy: 'သက်ကြီးရွယ်အို ဂါရဝပြုနေ့', nameEn: 'Respect for the Aged Day' },
  { date: '2027-09-23', country: 'JP', nameMy: 'ဆောင်းဦး နေ့ညညီမျှနေ့', nameEn: 'Autumnal Equinox Day' },
  { date: '2027-10-11', country: 'JP', nameMy: 'အားကစားနေ့', nameEn: 'Sports Day' },
  { date: '2027-11-03', country: 'JP', nameMy: 'ယဉ်ကျေးမှုနေ့', nameEn: 'Culture Day' },
  { date: '2027-11-23', country: 'JP', nameMy: 'အလုပ်သမား ကျေးဇူးတင်နေ့', nameEn: 'Labor Thanksgiving Day' },
];

export function getHolidaysForMonth(year: number, monthZeroIndexed: number): PublicHoliday[] {
  const prefix = `${year}-${String(monthZeroIndexed + 1).padStart(2, '0')}-`;
  return PUBLIC_HOLIDAYS.filter((h) => h.date.startsWith(prefix)).sort((a, b) =>
    a.date === b.date ? a.country.localeCompare(b.country) : a.date.localeCompare(b.date)
  );
}

export function getHolidaysByDateMap(
  year: number,
  monthZeroIndexed: number
): Record<string, PublicHoliday[]> {
  const list = getHolidaysForMonth(year, monthZeroIndexed);
  const map: Record<string, PublicHoliday[]> = {};
  for (const h of list) {
    if (!map[h.date]) map[h.date] = [];
    map[h.date].push(h);
  }
  return map;
}
