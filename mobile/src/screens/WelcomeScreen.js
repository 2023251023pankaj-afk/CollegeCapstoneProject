import React from 'react';
import { Image, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, Notice } from '../components/ui';
import { colors, spacing } from '../theme';

/**
 * The launch screen makes the claim first - colleges you can actually get
 * into - and then lists the three stages in the order the system runs them:
 * check, rank, explain. Numbered, because they are a sequence rather than a
 * menu of features.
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
            source={require('../../assets/mark-indigo.png')}
            style={styles.mark}
            resizeMode="contain"
            accessibilityLabel="FindYourCollege"
          />
          <Text style={styles.wordmark}>FindYourCollege</Text>
        </View>

        <Text style={styles.hero}>
          Colleges you can <Text style={styles.heroAccent}>actually get into</Text>, ranked by what
          you care about.
        </Text>
        <Text style={styles.sub}>
          Not a ranking table. Your rank, your category, your budget and your distance from home -
          checked first, then ordered.
        </Text>

        <View style={styles.steps}>
          {STEPS.map((step, index) => (
            <View key={step.title} style={[styles.step, index === 0 && styles.stepFirst]}>
              <View style={styles.stepNum}>
                <Text style={styles.stepNumText}>{index + 1}</Text>
              </View>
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
          variant="ghost"
          onPress={() => navigation.navigate('Login')}
          style={styles.secondary}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.xl + 2, paddingTop: spacing.xxl, paddingBottom: spacing.lg },

  markRow: { flexDirection: 'row', alignItems: 'center' },
  mark: { width: 34, height: 34, borderRadius: 10 },
  wordmark: { fontSize: 17, fontWeight: '800', letterSpacing: -0.5, color: colors.text, marginLeft: 9 },

  hero: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -1,
    lineHeight: 34,
    color: colors.text,
    marginTop: 24,
  },
  heroAccent: { color: colors.primary },
  sub: { fontSize: 14, lineHeight: 21.5, color: colors.textMuted, marginTop: 11 },

  steps: { marginTop: spacing.xl, marginBottom: spacing.lg },
  step: {
    flexDirection: 'row',
    paddingVertical: 13,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceMuted,
  },
  stepFirst: { borderTopWidth: 0 },
  stepNum: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  stepNumText: { fontSize: 11, fontWeight: '800', color: colors.primary },
  stepText: { flex: 1 },
  stepTitle: { fontSize: 13.5, fontWeight: '700', letterSpacing: -0.1, color: colors.text },
  stepBody: { fontSize: 12, lineHeight: 17.5, color: colors.textMuted, marginTop: 3 },

  actions: {
    paddingHorizontal: spacing.lg + 2,
    paddingTop: 11,
    paddingBottom: spacing.lg,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  secondary: { marginTop: 7, minHeight: 44 },
});
