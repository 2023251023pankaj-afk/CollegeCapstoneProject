import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Typography';

import { FACTORS } from '../config';
import { colors, radius, spacing, typography, fonts } from '../theme';

/**
 * The six-factor breakdown behind a match score.
 *
 * This is the bit that turns the recommender from a black box into something a
 * student can argue with: each bar is one dimension of the KNN feature vector,
 * scored 0-1, with the weight the student gave it shown alongside. A low bar on
 * a factor they weighted heavily is exactly what the trade-off line explains.
 *
 * Deliberately plain: fixed factor order (so cards can be compared at a glance),
 * one accent colour, a muted track, and the numbers spelled out rather than left
 * to be estimated from bar length.
 */
export default function FactorBars({ factors, weights, compact = false }) {
  if (!factors) return null;

  return (
    <View style={styles.container}>
      {FACTORS.map(({ key, label }) => {
        const value = Number(factors[key] ?? 0);
        const percent = Math.max(0, Math.min(1, value)) * 100;
        const weight = weights ? weights[key] : undefined;
        const isStrong = value >= 0.7;

        return (
          <View key={key} style={styles.row}>
            <Text style={[styles.label, compact && styles.labelCompact]} numberOfLines={1}>
              {label}
            </Text>

            <View style={styles.track}>
              <View
                style={[
                  styles.fill,
                  { width: `${percent}%`, backgroundColor: isStrong ? colors.primary : colors.primaryBorder },
                ]}
              />
            </View>

            <Text style={styles.value}>{Math.round(percent)}</Text>
            {weight !== undefined ? (
              <Text style={styles.weight} accessibilityLabel={`priority ${weight} of 5`}>
                {weight}/5
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm },
  label: { ...typography.caption, width: 132, marginRight: spacing.sm, color: colors.textMuted },
  labelCompact: { width: 100, fontSize: 12 },
  track: {
    flex: 1,
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  fill: { height: 8, borderRadius: radius.pill },
  value: {
    ...typography.caption,
    width: 26,
    textAlign: 'right',
    color: colors.text,
    fontFamily: fonts.semibold,
    fontVariant: ['tabular-nums'],
  },
  weight: {
    ...typography.caption,
    width: 34,
    textAlign: 'right',
    color: colors.textLight,
    fontVariant: ['tabular-nums'],
  },
});
