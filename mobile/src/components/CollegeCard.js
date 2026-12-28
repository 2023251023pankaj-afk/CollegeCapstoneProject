import React from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from './Typography';
import { Ionicons } from '@expo/vector-icons';

import AdmissionHeadroom from './AdmissionHeadroom';
import MatchScore from './MatchScore';
import { Card } from './ui';
import { colors, formatInr, formatKm, formatLpa, radius, spacing, fonts } from '../theme';

const FLAG_LABELS = {
  above_budget: 'Above your budget',
  preferred_state: 'In a state you picked',
  female_supernumerary_seats: 'Extra seats for women',
  reach: 'Reach option',
};

/** Card stats only: a full rupee figure wraps in a quarter-width column. */
function shortInr(value) {
  if (value === null || value === undefined) return '--';
  const n = Number(value);
  return n >= 100000 ? `Rs ${(n / 100000).toFixed(1)}L` : formatInr(n);
}

/**
 * One recommendation, shared by the results list and the shortlist.
 *
 * Reading order: the match ring and its status, the headroom strip (how far
 * clear of the admission requirement you are), four facts, then why the app
 * put it here and what you would be trading off. `action` takes the place of the
 * flags beside Save.
 */
export default function CollegeCard({
  result,
  onPress,
  onToggleBookmark,
  bookmarked = false,
  showWhy = true,
  position,
  action,
  style,
}) {
  const flags = (result.flags || []).filter((flag) => FLAG_LABELS[flag]);
  const code = result.branchShort || result.branchCode;

  // Four facts side by side need about 345 points. On a narrower phone, or with
  // the text size turned up, they go two by two rather than being cut off.
  const { width, fontScale } = useWindowDimensions();
  const narrow = width / (fontScale || 1) < 345;
  const cell = (share) => (narrow ? styles.statHalf : { flex: share });

  return (
    <Card style={[styles.card, style]} onPress={onPress}>
      <View style={styles.top}>
        <View style={styles.idRow}>
          <View style={styles.idText}>
            <Text style={styles.name} numberOfLines={2}>
              {position ? <Text style={styles.position}>{`${position} `}</Text> : null}
              {result.shortName || result.name}
            </Text>
            <View style={styles.branchRow}>
              {code ? (
                <View style={styles.code}>
                  <Text style={styles.codeText}>{code}</Text>
                </View>
              ) : null}
              <Text style={styles.branch} numberOfLines={2}>
                {result.branch}
              </Text>
            </View>
            <Text style={styles.place}>
              {result.city}, {result.state} {'·'} {result.type}
            </Text>
          </View>
        </View>
        {result.matchScore != null ? (
          <MatchScore score={result.matchScore} status={result.rankStatus} />
        ) : null}
      </View>

      <AdmissionHeadroom result={result} />

      <View style={[styles.stats, narrow && styles.statsNarrow]}>
        <Stat label="Fee / year" value={shortInr(result.annualFeeInr)} style={cell(1.2)} />
        <Stat label="From home" value={formatKm(result.distanceKm)} style={cell(1.1)} />
        <Stat label="Median" value={formatLpa(result.medianPackageLpa)} style={cell(1)} />
        {result.nirfRank ? (
          <Stat label="NIRF" value={`#${result.nirfRank}`} style={cell(0.7)} />
        ) : (
          <Stat label="NAAC" value={result.naacGrade || '--'} style={cell(0.7)} />
        )}
      </View>

      {showWhy && (result.why?.length || result.tradeoff) ? (
        <View style={styles.why}>
          {(result.why || []).slice(0, 2).map((reason) => (
            <View key={reason} style={styles.reasonRow}>
              <Ionicons name="checkmark" size={16} color={colors.success} />
              <Text style={styles.whyText}>{reason}</Text>
            </View>
          ))}
          {result.tradeoff ? (
            <View style={styles.reasonRow}>
              <Ionicons name="remove" size={16} color={colors.warning} />
              <Text style={styles.whyText}>{result.tradeoff}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {action || flags.length || onToggleBookmark ? (
        <View style={styles.foot}>
          <View style={styles.flagRow}>
            {action || flags.map((flag) => (
              <View key={flag} style={[styles.flag, flag === 'above_budget' && styles.flagWarn]}>
                <Text style={[styles.flagText, flag === 'above_budget' && styles.flagTextWarn]}>
                  {FLAG_LABELS[flag]}
                </Text>
              </View>
            ))}
          </View>

          {onToggleBookmark ? (
            <Pressable
              onPress={onToggleBookmark}
              accessibilityRole="button"
              accessibilityLabel={bookmarked ? 'Remove from shortlist' : 'Save to shortlist'}
              style={({ pressed }) => [
                styles.save,
                bookmarked && styles.saveActive,
                pressed && styles.savePressed,
              ]}
            >
              <Ionicons
                name={bookmarked ? 'bookmark' : 'bookmark-outline'}
                size={16}
                color={bookmarked ? colors.success : colors.primary}
              />
              <Text style={[styles.saveText, bookmarked && styles.saveTextActive]}>
                {bookmarked ? 'Saved' : 'Save'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

function Stat({ label, value, style }) {
  return (
    <View style={[styles.stat, style]}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 16, padding: 20, paddingBottom: 16, borderRadius: radius.xl },

  top: { flexDirection: 'row', alignItems: 'flex-start' },
  idRow: { flex: 1, flexDirection: 'row', paddingRight: spacing.md },
  idText: { flex: 1 },
  position: { fontFamily: fonts.displayMedium, color: colors.primaryBorder },
  name: { fontSize: 20, fontFamily: fonts.displayMedium, color: colors.text, lineHeight: 24 },
  branchRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  code: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginRight: 8,
  },
  codeText: { fontSize: 12, fontFamily: fonts.monoMedium, color: colors.textMuted },
  branch: { flex: 1, fontSize: 14, fontFamily: fonts.medium, color: colors.textMuted, lineHeight: 18 },
  place: { fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 8 },

  stats: {
    flexDirection: 'row',
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  statsNarrow: { flexWrap: 'wrap', rowGap: 12 },
  stat: { paddingRight: 4 },
  statHalf: { width: '50%' },
  statLabel: {
    fontSize: 12,
    fontFamily: fonts.regular,
    color: colors.textLight,
  },
  statValue: {
    fontSize: 15,
    fontFamily: fonts.semibold,
    color: colors.text,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },

  why: { marginTop: 16 },
  reasonRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 4 },
  whyText: { fontSize: 14, color: colors.text, lineHeight: 20, marginLeft: 8, flex: 1 },

  foot: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  flagRow: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', marginRight: 8 },
  flag: {
    backgroundColor: colors.infoBg,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginRight: 4,
    marginVertical: 2,
  },
  flagWarn: { backgroundColor: colors.warningBg },
  flagText: { fontSize: 12, fontFamily: fonts.semibold, color: colors.info },
  flagTextWarn: { color: colors.warning },

  save: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  saveActive: { backgroundColor: colors.successBg, borderColor: 'transparent' },
  savePressed: { opacity: 0.7 },
  saveText: { fontSize: 14, fontFamily: fonts.semibold, color: colors.primary, marginLeft: 8 },
  saveTextActive: { color: colors.success },
});
