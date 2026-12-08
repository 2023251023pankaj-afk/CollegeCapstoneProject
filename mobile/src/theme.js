/**
 * One place for colour, spacing and type. Every screen imports from here so the
 * app stays visually consistent - and so a change of accent colour is one edit,
 * not thirty.
 *
 * The palette is deliberately single-accent: one indigo, used confidently for
 * anything interactive, against cool neutral greys. Status colours (safe /
 * match / reach) are the only other hues, so they read as information rather
 * than decoration.
 */

export const colors = {
  primary: '#4338CA',
  primaryDark: '#372DA8',
  primaryDeep: '#1E1B4B',
  primaryLight: '#EEEDFB',
  primarySoft: '#E4E1FA',
  primaryBorder: '#CFCBF4',

  background: '#F5F5F9',
  surface: '#FFFFFF',
  surfaceMuted: '#EFEFF6',
  surfaceSunken: '#FAFAFD',

  text: '#14162A',
  textMuted: '#5A5E75',
  textLight: '#8D91A6',
  border: '#E5E5EF',
  borderStrong: '#CFD0DD',

  success: '#0E7A57',
  successBg: '#E9F7F1',
  warning: '#A2560F',
  warningBg: '#FDF3E7',
  danger: '#BE123C',
  dangerBg: '#FFF1F2',
  info: '#4338CA',
  infoBg: '#EEEDFB',

  // Direct / open admission: positive, but distinct from Safe.
  open: '#1D6A8C',
  openBg: '#E8F4F9',

  white: '#FFFFFF',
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
  Match: { fg: colors.info, bg: colors.infoBg },
  Reach: { fg: colors.warning, bg: colors.warningBg },
  Open: { fg: colors.open, bg: colors.openBg },
  Unknown: { fg: colors.textMuted, bg: colors.surfaceMuted },
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 32,
};

export const radius = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
};

/**
 * Micro-labels are uppercase with wide tracking: it costs nothing and is the
 * single biggest difference between a form that looks built and one that looks
 * designed. Headings get slightly negative tracking so they read as tight.
 */
export const typography = {
  display: { fontSize: 30, fontWeight: '800', letterSpacing: -0.6, color: colors.text },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5, lineHeight: 32, color: colors.text },
  heading: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2, color: colors.text },
  body: { fontSize: 15, fontWeight: '400', lineHeight: 22, color: colors.text },
  bodyMuted: { fontSize: 15, fontWeight: '400', lineHeight: 22, color: colors.textMuted },
  label: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  caption: { fontSize: 12.5, fontWeight: '400', lineHeight: 18, color: colors.textMuted },
};

export const shadow = {
  /** Cards: barely there, just enough to lift white off the grey. */
  card: {
    shadowColor: '#0F172A',
    shadowOpacity: 0.05,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  /** Anything raised and interactive - a selected chip, the sheet. */
  raised: {
    shadowColor: '#0F172A',
    shadowOpacity: 0.09,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  /** Primary buttons, tinted with the accent rather than plain black. */
  accent: {
    shadowColor: '#4338CA',
    shadowOpacity: 0.28,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  },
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

export function formatLpa(value) {
  if (value === null || value === undefined) return '--';
  return `${Number(value).toFixed(1)} LPA`;
}

export function formatKm(value) {
  if (value === null || value === undefined) return '--';
  const km = Number(value);
  return km >= 100 ? `${Math.round(km)} km` : `${km.toFixed(1)} km`;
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
