import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import AdmissionHeadroom from './AdmissionHeadroom';
import MatchScore from './MatchScore';
import { Card } from './ui';
import { colors, formatInr, formatKm, formatLpa, radius, spacing } from '../theme';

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
 * put it here and what you would be trading off.
 */
export default function CollegeCard({
  result,
  onPress,
  onToggleBookmark,
  bookmarked = false,
  showWhy = true,
  position,
  children,
}) {
  const flags = (result.flags || []).filter((flag) => FLAG_LABELS[flag]);
  const code = result.branchShort || result.branchCode;
  const lead = position === 1;

  return (
    <Card style={[styles.card, lead && styles.cardLead]} onPress={onPress}>
      <View style={styles.top}>
        <View style={styles.idRow}>
          {position ? (
            <View style={styles.rankBox}>
              <Text style={styles.rankText}>{position}</Text>
            </View>
          ) : null}
          <View style={styles.idText}>
            <Text style={styles.name} numberOfLines={2}>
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
        <MatchScore score={result.matchScore} status={result.rankStatus} />
      </View>

      <AdmissionHeadroom result={result} />

      <View style={styles.stats}>
        <Stat label="Fee / year" value={shortInr(result.annualFeeInr)} />
        <Stat label="From home" value={formatKm(result.distanceKm)} />
        <Stat label="Median" value={formatLpa(result.medianPackageLpa)} />
        {result.nirfRank ? (
          <Stat label="NIRF" value={`#${result.nirfRank}`} />
        ) : (
          <Stat label="NAAC" value={result.naacGrade || '--'} />
        )}
      </View>

      {showWhy && (result.why?.length || result.tradeoff) ? (
        <View style={styles.why}>
          {(result.why || []).slice(0, 2).map((reason) => (
            <View key={reason} style={styles.reasonRow}>
              <Ionicons name="checkmark-circle-outline" size={15} color={colors.success} />
              <Text style={styles.whyText}>{reason}</Text>
            </View>
          ))}
          {result.tradeoff ? (
            <View style={styles.reasonRow}>
              <Ionicons name="alert-circle-outline" size={15} color={colors.warning} />
              <Text style={styles.tradeoffText}>{result.tradeoff}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {flags.length ? (
        <View style={styles.flagRow}>
          {flags.map((flag) => (
            <View key={flag} style={[styles.flag, flag === 'above_budget' && styles.flagWarn]}>
              <Text style={[styles.flagText, flag === 'above_budget' && styles.flagTextWarn]}>
                {FLAG_LABELS[flag]}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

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
            size={15}
            color={bookmarked ? colors.success : colors.primary}
          />
          <Text style={[styles.saveText, bookmarked && styles.saveTextActive]}>
            {bookmarked ? 'Saved to shortlist' : 'Save to shortlist'}
          </Text>
        </Pressable>
      ) : null}

      {children}
    </Card>
  );
}

function Stat({ label, value }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 13 },
  cardLead: { borderColor: colors.primaryBorder },

  top: { flexDirection: 'row', alignItems: 'flex-start' },
  idRow: { flex: 1, flexDirection: 'row', paddingRight: spacing.md },
  rankBox: {
    width: 21,
    height: 21,
    borderRadius: 7,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
    marginRight: 10,
  },
  rankText: { fontSize: 11.5, fontWeight: '800', color: colors.primary },
  idText: { flex: 1 },
  name: { fontSize: 16.5, fontWeight: '700', color: colors.text, letterSpacing: -0.3, lineHeight: 21 },
  branchRow: { flexDirection: 'row', alignItems: 'center', marginTop: 5, flexWrap: 'wrap' },
  code: {
    backgroundColor: colors.primaryLight,
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginRight: 6,
  },
  codeText: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.7, color: colors.primary },
  branch: { flex: 1, fontSize: 12.5, fontWeight: '600', color: colors.textMuted, lineHeight: 17 },
  place: { fontSize: 12, color: colors.textMuted, marginTop: 4 },

  stats: {
    flexDirection: 'row',
    marginTop: 13,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceMuted,
  },
  stat: { flex: 1, paddingRight: 4 },
  statLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: colors.textLight,
  },
  statValue: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.text,
    marginTop: 3,
    letterSpacing: -0.2,
    fontVariant: ['tabular-nums'],
  },

  why: {
    marginTop: 12,
    borderLeftWidth: 2.5,
    borderLeftColor: colors.primaryBorder,
    paddingLeft: 11,
  },
  reasonRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 5 },
  whyText: { fontSize: 12.5, color: colors.success, lineHeight: 18, marginLeft: 7, flex: 1 },
  tradeoffText: { fontSize: 12.5, color: colors.warning, lineHeight: 18, marginLeft: 7, flex: 1 },

  flagRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
  flag: {
    backgroundColor: colors.infoBg,
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginRight: 5,
    marginTop: 3,
  },
  flagWarn: { backgroundColor: colors.warningBg },
  flagText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase', color: colors.info },
  flagTextWarn: { color: colors.warning },

  save: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 42,
    marginTop: 12,
    borderRadius: radius.sm + 1,
    backgroundColor: colors.primaryLight,
  },
  saveActive: { backgroundColor: colors.successBg },
  savePressed: { opacity: 0.7 },
  saveText: { fontSize: 13, fontWeight: '700', color: colors.primary, marginLeft: 7 },
  saveTextActive: { color: colors.success },
});
