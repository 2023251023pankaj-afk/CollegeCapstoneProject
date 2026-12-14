import React from 'react';
import { Image, SafeAreaView, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Typography';

import { Button, Notice } from '../components/ui';
import HairlineTray from '../components/HairlineTray';
import { colors, fonts, radius, spacing } from '../theme';

/**
 * The launch screen makes the claim first - colleges you can actually get
 * into - then shows it working: the Hairline tray, where a stronger rank lifts
 * more courses and the rest sink. The three stages follow in the order the
 * system runs them: check, rank, explain. Numbered, because they are a
 * sequence rather than a menu of features.
 */
const STEPS = [
  {
    title: 'Checks whether you can get in',
    body:
      "Your rank is compared against last year's closing rank for your own category and "
      + 'quota, not a generic list. No entrance exam? Courses that admit on class 12 marks '
      + 'still show.',
  },
  {
    title: 'Ranks on what you care about',
    body:
      'Six sliders - admission safety, distance, fees, placements, campus environment and '
      + 'ranking - decide the order.',
  },
  {
    title: 'Explains every suggestion',
    body: 'Each result shows why it matched and what you would be trading off.',
  },
];

export default function WelcomeScreen({ navigation }) {
  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.markRow}>
          <Image
            source={require('../../assets/mark-green.png')}
            style={styles.mark}
            resizeMode="contain"
            accessibilityLabel="FindYourCollege"
          />
          <Text style={styles.wordmark}>FindYourCollege</Text>
        </View>

        <Text style={styles.hero}>Colleges you can actually get into</Text>
        <Text style={styles.sub}>
          Your rank, category, budget and distance from home are checked first. What is left is
          ranked by what you care about, with the reason for each.
        </Text>

        <View style={styles.figure}>
          <HairlineTray
            height={216}
            label="Eight course cards in a tray. A stronger rank lifts more of them out; the ones it cannot reach sink."
          />
          <Text style={styles.figureCaption}>
            Drag along the tray: a stronger rank opens more courses, and the rest sink
          </Text>
        </View>

        <View style={styles.steps}>
          {STEPS.map((step, index) => (
            <View key={step.title} style={[styles.step, index === 0 && styles.stepFirst]}>
              <Text style={styles.stepNum}>{index + 1}</Text>
              <View style={styles.stepText}>
                <Text style={styles.stepTitle}>{step.title}</Text>
                <Text style={styles.stepBody}>{step.body}</Text>
              </View>
            </View>
          ))}
        </View>

        <Notice tone="warning">
          This build uses placeholder cutoffs for development. Always confirm cutoffs, fees and
          dates against the official JoSAA, CSAB, MCC or state counselling sources before making a
          decision.
        </Notice>
      </ScrollView>

      <View style={styles.actions}>
        <Button title="Create an account" onPress={() => navigation.navigate('Signup')} />
        <Button
          title="I already have an account"
          variant="secondary"
          onPress={() => navigation.navigate('Login')}
          style={styles.secondary}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.xl, paddingTop: spacing.xxl, paddingBottom: spacing.lg },

  markRow: { flexDirection: 'row', alignItems: 'center' },
  mark: { width: 28, height: 28 },
  wordmark: { fontSize: 18, fontFamily: fonts.displayMedium, color: colors.text, marginLeft: spacing.sm },

  hero: {
    fontSize: 32,
    fontFamily: fonts.display,
    letterSpacing: -0.6,
    lineHeight: 36,
    color: colors.text,
    marginTop: spacing.xxl,
  },
  sub: { fontSize: 16, lineHeight: 24, color: colors.textMuted, marginTop: spacing.md },

  figure: {
    marginTop: spacing.xl,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  figureCaption: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },

  steps: { marginTop: spacing.lg, marginBottom: spacing.md },
  step: {
    flexDirection: 'row',
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  stepFirst: { borderTopWidth: 0 },
  stepNum: {
    width: 24,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.monoMedium,
    color: colors.primary,
  },
  stepText: { flex: 1 },
  stepTitle: { fontSize: 16, lineHeight: 22, fontFamily: fonts.semibold, color: colors.text },
  stepBody: { fontSize: 14, lineHeight: 20, color: colors.textMuted, marginTop: 2 },

  actions: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  secondary: { marginTop: spacing.sm },
});
