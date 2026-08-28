export interface PracticeArea {
  readonly folio: string;
  readonly title: string;
  readonly scope: string;
  /** src/assets/icons altındaki Phosphor glifi. Elle SVG çizilmiyor. */
  readonly icon: string;
}

export const PRACTICE_AREAS: readonly PracticeArea[] = [
  {
    folio: '01',
    title: 'Ceza Hukuku',
    scope: 'Soruşturma ve kovuşturma aşamalarında şüpheli, sanık ve mağdur vekilliği.',
    icon: 'gavel',
  },
  {
    folio: '02',
    title: 'Ticaret Hukuku',
    scope: 'Şirketler hukuku, ticari sözleşmeler ve ticari uyuşmazlıkların çözümü.',
    icon: 'briefcase',
  },
  {
    folio: '03',
    title: 'İş Hukuku',
    scope: 'İşçi ve işveren uyuşmazlıkları, fesih, kıdem ve işçilik alacakları.',
    icon: 'handshake',
  },
  {
    folio: '04',
    title: 'Aile Hukuku',
    scope: 'Boşanma, velayet, nafaka ve mal rejiminden kaynaklanan uyuşmazlıklar.',
    icon: 'users-three',
  },
  {
    folio: '05',
    title: 'Gayrimenkul Hukuku',
    scope: 'Tapu iptali ve tescil, kamulaştırma, kira ve ortaklığın giderilmesi.',
    icon: 'house-line',
  },
  {
    folio: '06',
    title: 'İcra ve İflas Hukuku',
    scope: 'Alacak takibi, haciz süreçleri, itirazın iptali ve iflas davaları.',
    icon: 'file-text',
  },
];
