import React from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../components/Typography';

import { Button, Footer, Notice } from '../components/ui';
import HairlineTray from '../components/HairlineTray';
import { colors, fonts, spacing } from '../theme';
import { useAuth } from '../store/useAuth';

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
  // Set when the app signed the student out, not when they asked to.
  const signedOutReason = useAuth((state) => state.error);

  const { top } = useSafeAreaInsets();
  // The top of this screen is dark, so the clock has to be light, but only here.
  const isFocused = useIsFocused();

  return (
    <View style={styles.container}>
      {isFocused ? <StatusBar style="light" /> : null}
      <ScrollView bounces={false} overScrollMode="never">
        <View style={[styles.top, { paddingTop: top + spacing.xl }]}>
          <View style={styles.markRow}>
            <Image
              source={require('../../assets/mark-white.png')}
              style={styles.mark}
              resizeMode="contain"
              accessibilityLabel="FindYourCollege"
            />
            <Text style={styles.wordmark}>FindYourCollege</Text>
          </View>

          {signedOutReason ? (
            <View style={styles.reason}>
              <Notice tone="warning">{signedOutReason}</Notice>
            </View>
          ) : null}

          <Text style={styles.hero}>Colleges you can actually get into</Text>
          <Text style={styles.sub}>
            Your rank, category, budget and distance from home are checked first. What is left is
            ranked by what you care about, with the reason for each.
          </Text>

          <View style={styles.figure}>
            <HairlineTray
              height={232}
              label="Eight course cards in a tray. A stronger rank lifts more of them out; the ones it cannot reach sink."
            />
            <Text style={styles.figureCaption}>
              Drag along the tray: a stronger rank opens more courses, and the rest sink
            </Text>
          </View>
        </View>

        <View style={styles.content}>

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
        </View>
      </ScrollView>

      <Footer>
        <Button title="Create an account" onPress={() => navigation.navigate('Signup')} />
        <Button
          title="I already have an account"
          variant="secondary"
          onPress={() => navigation.navigate('Login')}
          style={styles.secondary}
        />
      </Footer>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  top: { backgroundColor: colors.deep, paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
  content: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.lg },

  markRow: { flexDirection: 'row', alignItems: 'center' },
  mark: { width: 28, height: 28, marginLeft: -5 },
  wordmark: { fontSize: 18, fontFamily: fonts.displayMedium, color: colors.onDeep, marginLeft: spacing.sm },

  reason: { marginTop: spacing.lg },

  hero: {
    fontSize: 40,
    fontFamily: fonts.display,
    letterSpacing: -1,
    lineHeight: 44,
    color: colors.onDeep,
    marginTop: spacing.xxl,
  },
  sub: { fontSize: 16, lineHeight: 24, color: colors.onDeepMuted, marginTop: spacing.md },

  figure: {
    marginTop: spacing.lg,
  },
  figureCaption: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.onDeepMuted,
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

  secondary: { marginTop: spacing.sm },
});
