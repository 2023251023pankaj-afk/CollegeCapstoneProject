import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Typography';

import OnboardingHeader from '../../components/OnboardingHeader';
import PrioritySlider from '../../components/PrioritySlider';
import { Button, Chip, ChipRow, FormSection, Notice } from '../../components/ui';
import { FACTORS } from '../../config';
import { colors, spacing, typography } from '../../theme';
import { useAuth } from '../../store/useAuth';

const PRESETS = {
  'Best I can get in to': { cutoffSafety: 1, distance: 1, fees: 1, placement: 5, environment: 3, reputation: 5 },
  'Close to home': { cutoffSafety: 3, distance: 5, fees: 3, placement: 3, environment: 3, reputation: 2 },
  'Cheap, places well': { cutoffSafety: 4, distance: 2, fees: 5, placement: 4, environment: 2, reputation: 2 },
  'Play it safe': { cutoffSafety: 5, distance: 3, fees: 3, placement: 3, environment: 3, reputation: 3 },
};

/** Two weight sets are equal when every factor matches - used to light up a preset chip. */
function matchesPreset(weights, preset) {
  return Object.entries(preset).every(([key, value]) => weights[key] === value);
}

/**
 * Which required answers are still missing, and where to go and give them.
 *
 * This screen does not navigate anywhere itself: it saves the weights and the
 * root navigator swaps to the main app once the server reports the profile as
 * complete. That is fine when it is complete - and a button that appears
 * completely dead when it is not. So if the server still says no, work out
 * what is missing and say so, rather than leaving the student tapping.
 */
function describeMissing(profile = {}) {
  const missing = [];
  if (!(profile.home?.lat && profile.home?.lon)) {
    missing.push({ what: 'your home city', screen: 'Personal', step: 'Step 2' });
  }
  if (!profile.category) {
    missing.push({ what: 'your category', screen: 'Personal', step: 'Step 2' });
  }
  return missing;
}

export default function PrioritiesScreen({ navigation, route }) {
  const isEditing = route.name.startsWith('Edit');
  const user = useAuth((state) => state.user);
  const saveProfile = useAuth((state) => state.saveProfile);

  const [weights, setWeights] = useState(() => {
    const existing = user?.weights || {};
    const initial = {};
    FACTORS.forEach(({ key }) => {
      initial[key] = existing[key] ?? 3;
    });
    return initial;
  });
  const [error, setError] = useState(null);
  const [missing, setMissing] = useState([]);
  const [busy, setBusy] = useState(false);

  const total = Object.values(weights).reduce((sum, value) => sum + value, 0);

  async function handleFinish() {
    setError(null);
    setMissing([]);
    setBusy(true);
    try {
      // `completeOnboarding` tells the server the student has reached the end
      // of the flow. Without it the profile can satisfy the recommender's
      // minimum at step 2 and the root navigator swaps away mid-flow.
      const updated = await saveProfile({ weights, completeOnboarding: !isEditing });

      if (isEditing) {
        navigation.goBack();
        return;
      }

      if (!updated?.onboardingComplete) {
        // Saved fine, but the profile still is not enough to recommend from.
        const gaps = describeMissing(updated?.profile);
        setMissing(
          gaps.length
            ? gaps
            : [{ what: 'something in an earlier step', screen: 'Academics', step: 'Step 1' }]
        );
        return;
      }
      // Complete: the root navigator swaps to the main app by itself.
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const missingScreens = missing.reduce((acc, item) => {
    if (!acc.some((entry) => entry.screen === item.screen)) acc.push(item);
    return acc;
  }, []);

  return (
    <View style={styles.container}>
      {!isEditing ? (
        <OnboardingHeader
          step={4}
          title="What matters most?"
          subtitle="These are the weights in the matching algorithm. Move one and your results genuinely reorder - nothing here is decoration."
        />
      ) : null}

      <ScrollView contentContainerStyle={styles.content}>
        <FormSection icon="albums-outline" title="Quick starts" subtitle="A starting point you can then fine-tune">
          <ChipRow>
            {Object.entries(PRESETS).map(([label, preset]) => (
              <Chip
                key={label}
                label={label}
                small
                selected={matchesPreset(weights, preset)}
                onPress={() => setWeights(preset)}
              />
            ))}
          </ChipRow>
        </FormSection>

        <FormSection icon="options-outline" title="Fine-tune" subtitle="Tap a dot to set how much each factor counts">
          {FACTORS.map(({ key, label, hint }) => (
            <PrioritySlider
              key={key}
              label={label}
              hint={hint}
              value={weights[key]}
              onChange={(value) => setWeights((prev) => ({ ...prev, [key]: value }))}
            />
          ))}

          {total === 0 ? (
            <Notice tone="warning">
              Every factor is at zero, so nothing can be prioritised - the app will treat all six
              equally.
            </Notice>
          ) : null}
        </FormSection>

        <Notice tone="info" title="How this works">
          Each college is scored 0 to 1 on all six factors. Your settings become weights, and the
          app ranks by weighted distance from the perfect college - a nearest-neighbor ranking
          where the target is "everything you want, at once".
        </Notice>
      </ScrollView>

      {/*
        Errors live down here beside the button, not at the top of the scroll
        view: by the time you press "See my colleges" you are scrolled to the
        bottom, and a message up there would never be seen.
      */}
      <View style={styles.footer}>
        {error ? <Notice tone="danger">{error}</Notice> : null}

        {missing.length ? (
          <Notice tone="warning" title="Almost there">
            <Text style={styles.missingText}>
              Your priorities are saved. Before recommendations can be worked out, we still need{' '}
              {missing.map((item) => item.what).join(' and ')}.
            </Text>
            <View style={styles.missingActions}>
              {missingScreens.map((item) => (
                <Button
                  key={item.screen}
                  title={`Go back to ${item.step}`}
                  variant="secondary"
                  icon="arrow-back"
                  onPress={() => navigation.navigate(item.screen)}
                  style={styles.missingButton}
                />
              ))}
            </View>
          </Notice>
        ) : null}

        <Button
          title={isEditing ? 'Save changes' : 'See my colleges'}
          onPress={handleFinish}
          loading={busy}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.xxl },
  missingText: { ...typography.caption, color: colors.warning, fontSize: 14, lineHeight: 20 },
  missingActions: { marginTop: spacing.md },
  missingButton: { minHeight: 44 },
  footer: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
});
