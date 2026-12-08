import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, shadow, spacing, typography } from '../theme';

const LEVELS = ["doesn't matter", 'slightly', 'somewhat', 'quite a lot', 'a lot', 'most of all'];
const STEPS = [0, 1, 2, 3, 4, 5];

/**
 * One priority slider, built as a 6-stop segmented control rather than a
 * dragging slider.
 *
 * The value only ever takes one of 6 integer steps, so a row of tappable
 * stops is not a compromise - it is arguably the more honest control for a
 * discrete value, and it needs no native slider dependency. Each stop is a
 * full touch target (not a thin drag handle), which also makes it easier to
 * hit precisely on a phone.
 *
 * The value goes straight into the KNN weight vector, so tapping a stop
 * genuinely changes the ranking rather than re-sorting a fixed list.
 */
export default function PrioritySlider({ label, hint, value, onChange }) {
  const current = Math.max(0, Math.min(5, Math.round(value)));

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.label}>{label}</Text>
          {hint ? <Text style={styles.hint}>{hint}</Text> : null}
        </View>
        <View style={[styles.levelPill, current === 0 && styles.levelPillMuted]}>
          <Text style={[styles.level, current === 0 && styles.levelMuted]}>{LEVELS[current]}</Text>
        </View>
      </View>

      <View style={styles.track}>
        <View style={styles.rail} />
        <View style={[styles.fill, { width: `${(current / 5) * 100}%` }]} />
        <View style={styles.stops}>
          {STEPS.map((step) => (
            <Pressable
              key={step}
              onPress={() => onChange(step)}
              accessibilityRole="adjustable"
              accessibilityLabel={`${label}, ${LEVELS[step]}`}
              accessibilityState={{ selected: step === current }}
              hitSlop={12}
              style={styles.stopHit}
            >
              {step === current ? <View style={styles.halo} /> : null}
              <View
                style={[
                  styles.stop,
                  step <= current && styles.stopActive,
                  step === current && styles.stopCurrent,
                ]}
              />
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: spacing.xl + spacing.xs },
  header: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: spacing.lg },
  headerText: { flex: 1, paddingRight: spacing.md },
  label: { fontSize: 15.5, fontWeight: '700', color: colors.text, letterSpacing: -0.2 },
  hint: { ...typography.caption, marginTop: 2 },

  levelPill: {
    backgroundColor: colors.primaryLight,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  levelPillMuted: { backgroundColor: colors.surfaceMuted },
  level: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: colors.primary,
  },
  levelMuted: { color: colors.textLight },

  track: { height: 24, justifyContent: 'center' },
  rail: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  fill: {
    position: 'absolute',
    left: 0,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  stops: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stopHit: { padding: spacing.sm, marginHorizontal: -spacing.sm, alignItems: 'center', justifyContent: 'center' },
  // A tinted halo behind the selected stop, so all six current values read
  // down the column in one pass.
  halo: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primaryLight,
  },
  stop: {
    width: 14,
    height: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.border,
  },
  stopActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  stopCurrent: {
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    backgroundColor: colors.white,
    borderWidth: 6,
    borderColor: colors.primary,
    ...shadow.accent,
  },
});
