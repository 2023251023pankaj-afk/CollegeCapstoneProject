import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Typography';
import { Ionicons } from '@expo/vector-icons';

import { EmptyState, Loading, Notice, useBottomPadding } from '../components/ui';
import { colleges as collegesApi } from '../api/endpoints';
import { colors, formatInr, formatKm, radius, spacing, typography, fonts } from '../theme';

/*
 * Compare, laid out for a phone.
 *
 * Every value is printed next to its college's name and colour dot, so there
 * is never a column to count across to. A row whose value is the same for all
 * colleges is shown once, and the best value in each row gets a green tick.
 */

const SECTIONS = [
  { key: 'Admission', title: 'Admission', icon: 'school-outline' },
  { key: 'Cost', title: 'Cost per year', icon: 'wallet-outline' },
  { key: 'Placements', title: 'Placements', icon: 'briefcase-outline' },
  { key: 'Campus', title: 'Campus and distance', icon: 'business-outline' },
  { key: 'Cutoffs', title: 'Last closing ranks', icon: 'trending-down-outline' },
  { key: 'Other', title: 'Other', icon: 'ellipsis-horizontal' },
];

// Shown in the summary at the top, so not repeated as a row.
const HIDDEN_ROWS = new Set(['location']);

// One colour per college, used for its dot in the summary and in every row.
const COLUMN_COLORS = [colors.primary, colors.warning, colors.open, colors.textMuted];

function formatValue(value, format, compact) {
  if (value === null || value === undefined || value === '') return '--';
  const n = Number(value);
  switch (format) {
    case 'inr':
      if (compact && n >= 100000) return `Rs ${(n / 100000).toFixed(2)}L`;
      return formatInr(value);
    case 'lpa':
      return `${n.toFixed(1)} LPA`;
    case 'percent':
      return `${Number.isInteger(n) ? n : n.toFixed(1)}%`;
    case 'rating':
      return `${n.toFixed(1)} / 5`;
    case 'km':
      return formatKm(n);
    case 'rank':
      return formatInr(value).replace('Rs ', '');
    default:
      return String(value);
  }
}

const shownValues = (row) => row.values.map((value) => formatValue(value, row.format, false));

/** Judged on what is printed: 12.01 and 12.04 LPA read the same, so nobody wins. */
const isSameForAll = (row) => new Set(shownValues(row)).size === 1;

/** Server rows carry bestIndexes; fall back for an older API. */
function winnersOf(row) {
  if (Array.isArray(row.bestIndexes)) return row.bestIndexes;
  return row.bestIndex === null || row.bestIndex === undefined ? [] : [row.bestIndex];
}

export default function CompareScreen({ route }) {
  const { programIds = [] } = route.params || {};
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const bottomPadding = useBottomPadding();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    collegesApi
      .compare(programIds)
      .then((response) => active && setData(response))
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [programIds, attempt]);

  const prepared = useMemo(() => {
    if (!data) return null;
    const rows = (data.rows || []).filter(
      (row) => !HIDDEN_ROWS.has(row.key) && row.values.some((v) => v !== null && v !== undefined && v !== '')
    );
    const scored = rows.filter((row) => row.betterWhen && !isSameForAll(row));
    const wins = (data.columns || []).map((_, index) =>
      scored.filter((row) => winnersOf(row).includes(index)).length
    );
    const sections = SECTIONS.map((section) => ({
      ...section,
      rows: rows.filter((row) => (row.group || 'Other') === section.key),
    })).filter((section) => section.rows.length);
    return { rows, wins, scoredCount: scored.length, sections };
  }, [data]);

  if (loading) return <Loading label="Building the comparison..." />;
  if (error || !data || !prepared) {
    return (
      <EmptyState
        title="Could not compare these"
        message={error || 'No data returned.'}
        actionLabel="Try again"
        onAction={() => setAttempt((count) => count + 1)}
      />
    );
  }

  const { columns, missing, cutoffYear, quotaNote } = data;
  const { wins, scoredCount, sections } = prepared;
  const topWins = Math.max(...wins);
  const leaders = wins.filter((w) => w === topWins).length;
  const showsRanks = sections.some((section) => section.key === 'Cutoffs');
  // Two courses at one college need the course to tell them apart.
  const names = columns.map((column) =>
    columns.filter((other) => other.shortName === column.shortName).length > 1
      ? `${column.shortName} ${column.branchShort || column.branchCode}`
      : column.shortName
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, bottomPadding]}>
      <Text style={styles.title}>Side by side</Text>
      <Text style={styles.subtitle}>
        Each row lists every college by name. A green tick marks the best one.
        {showsRanks ? ` Closing ranks are from ${cutoffYear || 'the latest year'}.` : ''}
      </Text>
      {missing?.length ? (
        <Notice tone="warning">
          {`${missing.length} selected course${missing.length === 1 ? '' : 's'} could not be found and ${missing.length === 1 ? 'was' : 'were'} left out.`}
        </Notice>
      ) : null}

      {/* Summary: one line per college, with its colour and how often it wins. */}
      <View style={styles.summary}>
        {columns.map((column, index) => {
          const leading = wins[index] === topWins && topWins > 0 && leaders === 1;
          return (
            <View
              key={column.programId}
              style={[styles.summaryRow, index < columns.length - 1 && styles.summaryDivider]}
            >
              <View style={[styles.dot, { backgroundColor: COLUMN_COLORS[index % COLUMN_COLORS.length] }]} />
              <View style={styles.summaryText}>
                <Text style={styles.summaryName} numberOfLines={1}>{column.shortName}</Text>
                <Text style={styles.summaryMeta} numberOfLines={1}>
                  {column.branchShort || column.branchCode} · {column.city}
                </Text>
              </View>
              {scoredCount ? (
                <View style={[styles.winPill, leading && styles.winPillLead]}>
                  {leading ? <Ionicons name="checkmark" size={14} color={colors.success} /> : null}
                  <Text style={[styles.winText, leading && styles.winTextLead]}>
                    {`Best in ${wins[index]} of ${scoredCount}`}
                  </Text>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      {sections.map((section) => (
        <View key={section.key} style={styles.section}>
          <View style={styles.sectionHead}>
            <Ionicons name={section.icon} size={18} color={colors.primary} />
            <Text style={styles.sectionTitle}>{section.title}</Text>
          </View>

          <View style={styles.sectionCard}>
            {section.rows.map((row, rowIndex) => {
              const winners = winnersOf(row);
              const shown = shownValues(row);
              const allSame = isSameForAll(row);
              return (
                <View
                  key={row.key}
                  style={[styles.row, rowIndex < section.rows.length - 1 && styles.rowDivider]}
                >
                  <View style={styles.rowLabelLine}>
                    <Text style={styles.rowLabel}>{row.label}</Text>
                    {row.betterWhen && !allSame ? (
                      <Text style={styles.rowHint}>
                        {row.betterWhen === 'lower' ? 'lower is better' : 'higher is better'}
                      </Text>
                    ) : null}
                  </View>

                  {allSame ? (
                    // The same for every college: say it once instead of three times.
                    <View style={styles.sameLine}>
                      <Text style={styles.sameValue}>{shown[0]}</Text>
                      <Text style={styles.sameNote}>same for all</Text>
                    </View>
                  ) : (
                    row.values.map((value, index) => {
                      const best = winners.includes(index);
                      return (
                        <View
                          key={`${row.key}-${columns[index]?.programId || index}`}
                          style={[styles.valueLine, best && styles.valueLineBest]}
                        >
                          <View style={[styles.dot, { backgroundColor: COLUMN_COLORS[index % COLUMN_COLORS.length] }]} />
                          <Text style={[styles.valueName, best && styles.valueNameBest]} numberOfLines={2}>
                            {names[index]}
                          </Text>
                          <Text style={[styles.value, best && styles.valueBest]}>{shown[index]}</Text>
                          <View style={styles.tickSlot}>
                            {best ? <Ionicons name="checkmark-circle" size={16} color={colors.success} /> : null}
                          </View>
                        </View>
                      );
                    })
                  )}
                </View>
              );
            })}
          </View>
        </View>
      ))}

      {quotaNote ? <Text style={styles.footnote}>{quotaNote}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.xxl },

  title: { ...typography.title },
  subtitle: { ...typography.bodyMuted, marginTop: spacing.xs, marginBottom: spacing.lg, lineHeight: 21 },

  summary: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
  },
  summaryRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md },
  summaryDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  summaryText: { flex: 1, minWidth: 0, marginLeft: spacing.sm, marginRight: spacing.sm },
  summaryName: { fontSize: 16, fontFamily: fonts.semibold, color: colors.text },
  summaryMeta: { ...typography.caption, marginTop: 1 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  winPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: 6, backgroundColor: colors.surfaceMuted,
  },
  winPillLead: { backgroundColor: colors.successBg },
  winText: { fontSize: 12, fontFamily: fonts.semibold, color: colors.textMuted },
  winTextLead: { color: colors.success },

  section: { marginTop: spacing.xxl },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: spacing.sm },
  sectionTitle: { ...typography.heading },
  sectionCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
  },

  row: { paddingVertical: spacing.md },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rowLabelLine: {
    flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 8,
  },
  rowLabel: { fontSize: 14, fontFamily: fonts.semibold, color: colors.text },
  rowHint: { fontSize: 12, color: colors.textLight },

  valueLine: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
  },
  valueLineBest: { backgroundColor: colors.successBg },
  valueName: { flex: 1, minWidth: 0, marginLeft: spacing.sm, fontSize: 14, color: colors.textMuted },
  valueNameBest: { color: colors.text, fontFamily: fonts.semibold },
  // A long answer ("JEE Main or class 12 marks") wraps, so it cannot squeeze the name.
  value: {
    maxWidth: '42%',
    marginLeft: spacing.sm,
    textAlign: 'right',
    fontSize: 14,
    fontFamily: fonts.semibold,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  valueBest: { color: colors.success, fontFamily: fonts.semibold },
  tickSlot: { width: 22, alignItems: 'flex-end' },

  sameLine: { flexDirection: 'row', alignItems: 'baseline', paddingHorizontal: spacing.sm, paddingVertical: 4 },
  sameValue: { fontSize: 14, fontFamily: fonts.semibold, color: colors.text },
  sameNote: { ...typography.caption, marginLeft: spacing.sm },

  footnote: { ...typography.caption, marginTop: spacing.lg, lineHeight: 18 },
});
