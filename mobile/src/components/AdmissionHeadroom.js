import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Typography';

import { colors, formatRank, radius, statusColors, fonts } from '../theme';

const QUOTA_LABELS = {
  HS: 'home-state quota',
  OS: 'other-state quota',
  AI: 'all-India quota',
  GO: 'Goa quota',
  JK: 'J&K quota',
  LA: 'Ladakh quota',
};

const EXAM_LABELS = { CUET_UG: 'CUET' };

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
 * from an older cached response simply leaves the strip out.
 */
export function headroomFor(result) {
  if (!result) return null;
  const channel = result.admissionChannel || 'EXAM_RANK';
  const category = result.categoryUsed;

  if (result.yourRank && result.closingRank) {
    const r = result.closingRank;
    const a = result.yourRank;
    return {
      margin: (r - a) / r,
      you: `Your rank ${formatRank(a)}`,
      cut: `closes at ${formatRank(r)}`,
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
      you: `Your ${exam} ${Math.round(a)}/${Math.round(o)}`,
      cut: `cutoff ${Math.round(r)}`,
      foot: [category, 'allocation score'].filter(Boolean).join(' · '),
    };
  }
  if (result.yourMarks12 != null && result.cutoffPercent12 != null) {
    const r = result.cutoffPercent12;
    const a = result.yourMarks12;
    const open = channel === 'DIRECT' || channel === 'EXAM_OR_MERIT';
    return {
      margin: r >= 100 ? 0 : (r - a) / (r - 100),
      you: `Your class 12 ${Math.round(a)}%`,
      cut: open ? `minimum ${Math.round(r)}%` : `merit cutoff ${Math.round(r)}%`,
      foot: open
        ? 'Admits on class 12 marks · no entrance rank needed'
        : [category, 'merit list'].filter(Boolean).join(' · '),
    };
  }
  return null;
}

export default function AdmissionHeadroom({ result, style }) {
  const h = headroomFor(result);
  if (!h) return null;

  const tone = statusColors[result.rankStatus] || statusColors.Unknown;
  const pct = Math.round(Math.max(0, Math.min(1, h.margin)) * 100);
  const below = h.margin < 0;

  return (
    <View style={[styles.box, style]}>
      <View style={styles.row}>
        <Text style={styles.you}>{h.you}</Text>
        <Text style={styles.cut}>{h.cut}</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: tone.fg }]} />
      </View>
      <View style={styles.row}>
        <Text style={styles.foot} numberOfLines={1}>{h.foot}</Text>
        <Text style={styles.foot}>
          {below ? (
            <Text style={[styles.footStrong, { color: colors.warning }]}>just below</Text>
          ) : (
            <>
              <Text style={styles.footStrong}>{pct}%</Text> clear
            </>
          )}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginTop: 12,
    backgroundColor: colors.surfaceSunken,
    borderWidth: 1,
    borderColor: colors.surfaceMuted,
    borderRadius: radius.sm + 2,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  you: { fontSize: 12, fontFamily: fonts.semibold, color: colors.text, fontVariant: ['tabular-nums'] },
  cut: { fontSize: 12, fontFamily: fonts.semibold, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  track: {
    height: 6,
    borderRadius: 999,
    backgroundColor: colors.border,
    marginTop: 8,
    marginBottom: 8,
    overflow: 'hidden',
  },
  fill: { height: 6, borderRadius: 999 },
  foot: { fontSize: 12.5, color: colors.textLight, flexShrink: 1 },
  footStrong: { fontFamily: fonts.semibold, color: colors.textMuted, fontVariant: ['tabular-nums'] },
});
