import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius, spacing, typography } from '../theme';

const STEP_NAMES = ['Marks', 'You', 'Wants', 'Priorities'];

/**
 * The title block every onboarding step shares: a labelled four-part progress
 * bar (so a student can see what is still ahead - marks, you, wants,
 * priorities), a title and a one-line subtitle.
 *
 * It owns the top safe-area inset itself (the onboarding stack renders with
 * no native header) and sits outside the screen's ScrollView so the step stays
 * visible while the form below it scrolls.
 */
export default function OnboardingHeader({ step, total = 4, title, subtitle }) {
  const insets = useSafeAreaInsets();
  const names = total === STEP_NAMES.length ? STEP_NAMES : null;

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      {step ? (
        <View style={styles.steps} accessibilityLabel={`Step ${step} of ${total}`}>
          {Array.from({ length: total }).map((_, index) => {
            const state = index + 1 < step ? 'done' : index + 1 === step ? 'now' : 'todo';
            return (
              <View key={index} style={[styles.step, index > 0 && styles.stepGap]}>
                <View style={[styles.bar, state !== 'todo' && styles.barActive]} />
                <Text
                  style={[
                    styles.name,
                    state === 'now' && styles.nameNow,
                    state === 'done' && styles.nameDone,
                  ]}
                  numberOfLines={1}
                >
                  {names ? names[index] : `Step ${index + 1}`}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg + 2,
    paddingBottom: spacing.lg,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  steps: { flexDirection: 'row', marginBottom: spacing.lg },
  step: { flex: 1 },
  stepGap: { marginLeft: 6 },
  bar: { height: 4, borderRadius: radius.pill, backgroundColor: colors.border },
  barActive: { backgroundColor: colors.primary },
  name: {
    marginTop: 5,
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.textLight,
  },
  nameNow: { color: colors.primary },
  nameDone: { color: colors.textMuted },
  title: { ...typography.title, fontSize: 23, lineHeight: 28 },
  subtitle: { fontSize: 13, lineHeight: 19.5, color: colors.textMuted, marginTop: 6 },
});
