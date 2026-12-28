/**
 * Theme: "Dose", dealt by Hallmark for this app (2026-12-14).
 * Warm paper, green-black ink and one green that does every signal: the
 * primary action, the current selection and "you can get in". Everything
 * else is a neutral step, so the content (ranks, fees, the match score)
 * carries the colour.
 *
 * Each main screen has one deep green slip (components/Slip.js) holding the
 * fact it is about. Marigold means "yours" and nothing else: the seats open to
 * you, and where you stand against a cutoff.
 *
 * Key names are unchanged from the earlier indigo theme so every screen keeps
 * working; only the values moved.
 */
export const colors = {
  primary: '#007948', // the one green: primary action, selection, focus
  primaryDark: '#005F3A',
  primaryDeep: '#0C1C16',
  primaryLight: '#E9F5EE', // selected surface
  primarySoft: '#D4F0E0',
  primaryBorder: '#9CCDB1',

  background: '#FAF7EF', // warm paper
  surface: '#FEFDFA',
  surfaceMuted: '#F1EEE5',
  surfaceSunken: '#F6F3EB',

  text: '#0C1C16', // green-black ink
  textMuted: '#4F5F58',
  textLight: '#5F6D66',
  border: '#E2E0D6', // hairline
  borderStrong: '#C9CEC3',

  success: '#00663D',
  successBg: '#E9F5EE',
  warning: '#7B5117',
  warningBg: '#F8EBD6',
  danger: '#A12F2F',
  dangerBg: '#FCEBE8',
  info: '#26342F', // notes are neutral, not tinted
  infoBg: '#F1EEE5',

  // Direct / open admission: positive, but distinct from Safe.
  open: '#255C75',
  openBg: '#E3EFF5',

  // The slip, and what sits on it.
  deep: '#0B3B2B',
  deepLine: 'rgba(247, 243, 230, 0.18)',
  deepSeat: '#2A5E4A',
  onDeep: '#F7F3E6',
  onDeepMuted: '#B4CDBF',
  marigold: '#F5B83D',

  white: '#FFFFFF',
  scrim: 'rgba(12, 28, 22, 0.42)',
};

/**
 * Safe / Match / Reach share one palette across every screen.
 *
 * "Open" is the direct-admission equivalent: there is no competitive cutoff to
 * clear, so it is neither safe-relative-to-a-cutoff nor a reach. It reads as
 * positive but distinct, because "guaranteed a seat" and "comfortably above
 * last year's closing rank" are different promises.
 */
export const statusColors = {
  Safe: { fg: colors.success, bg: colors.successBg },
  Match: { fg: colors.info, bg: '#E7E8DF' },
  Reach: { fg: colors.warning, bg: colors.warningBg },
  Open: { fg: colors.open, bg: colors.openBg },
  Unknown: { fg: colors.textMuted, bg: colors.surfaceMuted },
};

/** The same statuses, light enough to read on the slip. */
export const statusOnDeep = {
  Safe: { fg: '#8ADBAF', bg: 'rgba(138, 219, 175, 0.16)' },
  Match: { fg: '#E4E6D8', bg: 'rgba(228, 230, 216, 0.14)' },
  Reach: { fg: '#F2BE8A', bg: 'rgba(242, 190, 138, 0.16)' },
  Open: { fg: '#A5D2E8', bg: 'rgba(165, 210, 232, 0.16)' },
  Unknown: { fg: colors.onDeepMuted, bg: 'rgba(180, 205, 191, 0.14)' },
};

/** A 4px grid. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 32,
};

/** Controls 10, cards 14, sheets 20; pills only on small tags. */
export const radius = {
  sm: 8,
  md: 10,
  lg: 14,
  xl: 20,
  pill: 999,
};

/**
 * Three faces, loaded in App.js: Schibsted Grotesk for titles, Instrument Sans
 * for everything you read and tap, DM Mono for figures (ranks, fees, dates) so
 * numbers line up like a printed seat list. React Native picks a weight by
 * family name, so each weight is its own family here.
 */
export const fonts = {
  regular: 'InstrumentSans_400Regular',
  medium: 'InstrumentSans_500Medium',
  semibold: 'InstrumentSans_600SemiBold',
  display: 'SchibstedGrotesk_700Bold',
  displayMedium: 'SchibstedGrotesk_600SemiBold',
  mono: 'DMMono_400Regular',
  monoMedium: 'DMMono_500Medium',
};

/**
 * Labels are sentence case at normal tracking: hierarchy comes from size and
 * colour, not from capitals. Only large titles are tightened.
 */
export const typography = {
  display: { fontSize: 32, lineHeight: 36, fontFamily: fonts.display, letterSpacing: -0.6, color: colors.text },
  title: { fontSize: 28, lineHeight: 32, fontFamily: fonts.display, letterSpacing: -0.5, color: colors.text },
  heading: { fontSize: 18, lineHeight: 24, fontFamily: fonts.displayMedium, color: colors.text },
  body: { fontSize: 16, lineHeight: 24, fontFamily: fonts.regular, color: colors.text },
  bodyMuted: { fontSize: 16, lineHeight: 24, fontFamily: fonts.regular, color: colors.textMuted },
  label: { fontSize: 13, lineHeight: 18, fontFamily: fonts.medium, color: colors.textMuted },
  caption: { fontSize: 13, lineHeight: 18, fontFamily: fonts.regular, color: colors.textMuted },
  figure: { fontFamily: fonts.mono, fontVariant: ['tabular-nums'], color: colors.text },
};

/** Neutral and small. Nothing is tinted with the accent. */
export const shadow = {
  card: {
    shadowColor: '#0C1C16',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  raised: {
    shadowColor: '#0C1C16',
    shadowOpacity: 0.1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  accent: {},
};

/** Indian digit grouping: 1,75,000 rather than 175,000. */
export function formatInr(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '--';
  const number = Math.round(Number(value));
  const negative = number < 0;
  const digits = String(Math.abs(number));
  let formatted = digits;
  if (digits.length > 3) {
    const tail = digits.slice(-3);
    let head = digits.slice(0, -3);
    const parts = [];
    while (head.length > 2) {
      parts.unshift(head.slice(-2));
      head = head.slice(0, -2);
    }
    if (head) parts.unshift(head);
    formatted = `${parts.join(',')},${tail}`;
  }
  return `${negative ? '-' : ''}Rs ${formatted}`;
}

/**
 * A number typed by the student, with or without Indian grouping ("1,50,000").
 * Blank gives undefined, anything that is not a number gives null.
 */
export function parseNumber(text) {
  const digits = String(text ?? '').replace(/[,\s]/g, '');
  if (!digits) return undefined;
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatLpa(value) {
  if (value === null || value === undefined) return '--';
  return `${Number(value).toFixed(1)} LPA`;
}

export function formatKm(value) {
  if (value === null || value === undefined) return '--';
  const km = Number(value);
  if (km < 1) return '< 1 km';
  return km >= 100 ? `${formatRank(km)} km` : `${km.toFixed(1)} km`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 2026-09-07 as 7 Sep 2026, spelled out here rather than left to Intl (see formatRank). */
export function formatDate(iso) {
  const [year, month, day] = String(iso ?? '').split('-').map(Number);
  return MONTHS[month - 1] && day ? `${day} ${MONTHS[month - 1]} ${year}` : iso || '--';
}

/**
 * Indian grouping without relying on Intl - Hermes builds ship with varying
 * levels of Intl support, and a rank silently rendering as "12000" on one
 * device and "12,000" on another is the kind of thing that shows up in a demo.
 */
export function formatRank(value) {
  if (value === null || value === undefined) return '--';
  return formatInr(value).replace('Rs ', '');
}
