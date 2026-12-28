import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Typography';

import { categoryName } from '../config';
import { colors, formatRank, statusColors, statusOnDeep, fonts } from '../theme';

const QUOTA_LABELS = {
  HS: 'home-state quota',
  OS: 'other-state quota',
  AI: 'all-India quota',
  GO: 'Goa quota',
  JK: 'J&K quota',
  LA: 'Ladakh quota',
};

const EXAM_LABELS = { CUET_UG: 'CUET' };

// 74.6 rounded to 75 would read as "Your class 12 75%, minimum 75%, just below".
const figure = (value) => (Number.isInteger(value) ? value : Number(value).toFixed(1));

/**
 * How far clear of the admission requirement the student is, drawn as a bar.
 *
 * The fill is margin(a, r, o) = (r - a) / (r - o): the student's value a, the
 * cutoff r and the best possible value o. It is the same quantity the ranker
 * turns into the admission-safety score, and one formula covers every route:
 *
 *   rank vs closing rank        (o = 0, lower is better)
 *   CUET score vs cutoff score  (o = the paper total)
 *   class 12 % vs merit cutoff  (o = 100)
 *   class 12 % vs minimum mark  (open admission)
 *
 * Returns null when the result does not carry the numbers needed, so a card
 * from an older cached response simply leaves the strip out. The marigold dot at
 * the end of the fill is the student.
 */
export function headroomFor(result) {
  if (!result) return null;
  const channel = result.admissionChannel || 'EXAM_RANK';
  const category = categoryName(result.categoryUsed);

  if (result.yourRank && result.closingRank) {
    const r = result.closingRank;
    const a = result.yourRank;
    return {
      margin: (r - a) / r,
      you: `Your rank ${formatRank(a)}`,
      cut: `closes at ${formatRank(r)}`,
      // A bigger rank number is a worse rank, so "below" would read backwards.
      missed: 'just past',
      foot: [category, QUOTA_LABELS[result.quota] || result.quota].filter(Boolean).join(' · '),
    };
  }
  if (result.yourScore != null && result.cutoffScore != null && result.scoreMax) {
    const r = result.cutoffScore;
    const a = result.yourScore;
    const o = result.scoreMax;
    const exam = EXAM_LABELS[result.scoreSource] || 'score';
    return {
      margin: r === o ? 0 : (r - a) / (r - o),
      you: `Your ${exam} ${figure(a)}/${figure(o)}`,
      cut: `cutoff ${figure(r)}`,
      foot: [category, 'allocation score'].filter(Boolean).join(' · '),
    };
  }
  if (result.yourMarks12 != null && result.cutoffPercent12 != null) {
    const r = result.cutoffPercent12;
    const a = result.yourMarks12;
    const open = channel === 'DIRECT' || channel === 'EXAM_OR_MERIT';
    return {
      margin: r >= 100 ? 0 : (r - a) / (r - 100),
      you: `Your class 12 ${figure(a)}%`,
      cut: open ? `minimum ${figure(r)}%` : `merit cutoff ${figure(r)}%`,
      foot: open
        ? 'Admits on class 12 marks · no entrance rank needed'
        : [category, 'merit list'].filter(Boolean).join(' · '),
    };
  }
  return null;
}

export default function AdmissionHeadroom({ result, style, onDeep = false }) {
  const h = headroomFor(result);
  if (!h) return null;

  const tones = onDeep ? statusOnDeep : statusColors;
  const tone = tones[result.rankStatus] || tones.Unknown;
  const strong = onDeep && { color: colors.onDeep };
  const quiet = onDeep && { color: colors.onDeepMuted };
  const pct = Math.round(Math.max(0, Math.min(1, h.margin)) * 100);
  const below = h.margin < 0;

  return (
    <View style={[styles.strip, style]}>
      <View style={styles.row}>
        <Text style={[styles.you, strong]}>{h.you}</Text>
        <Text style={[styles.cut, quiet]}>{h.cut}</Text>
      </View>
      <View style={[styles.track, onDeep && { backgroundColor: colors.deepSeat }]}>
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: tone.fg }]} />
        <View
          style={[
            styles.marker,
            // Pulled back by its own width at the far end, so it never leaves the bar.
            { left: `${pct}%`, marginLeft: -0.14 * pct, borderColor: onDeep ? colors.deep : colors.surface },
          ]}
        />
      </View>
      <View style={styles.footRow}>
        <Text style={[styles.foot, styles.footText, quiet]}>{h.foot}</Text>
        <Text style={[styles.foot, quiet]}>
          {below ? (
            <Text style={[styles.footStrong, { color: onDeep ? tone.fg : colors.warning }]}>{h.missed || 'just below'}</Text>
          ) : (
            <>
              <Text style={[styles.footStrong, strong]}>{pct}%</Text> clear
            </>
          )}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { marginTop: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  you: { fontSize: 13, fontFamily: fonts.semibold, color: colors.text, fontVariant: ['tabular-nums'] },
  cut: { fontSize: 13, fontFamily: fonts.semibold, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  track: {
    height: 6,
    borderRadius: 999,
    backgroundColor: colors.border,
    marginTop: 12,
    marginBottom: 12,
  },
  fill: { height: 6, borderRadius: 999 },
  marker: {
    position: 'absolute',
    top: -4,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    backgroundColor: colors.marigold,
  },
  footRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  foot: { fontSize: 13, lineHeight: 18, color: colors.textLight },
  footText: { flex: 1, marginRight: 8 },
  footStrong: { fontFamily: fonts.semibold, color: colors.textMuted, fontVariant: ['tabular-nums'] },
});
