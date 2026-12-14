import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Typography';

import OnboardingHeader from '../../components/OnboardingHeader';
import { Button, Chip, ChipRow, Field, FormSection, Notice } from '../../components/ui';
import { COLLEGE_TYPES } from '../../config';
import { colleges as collegesApi } from '../../api/endpoints';
import { colors, formatInr, spacing, typography } from '../../theme';
import { useAuth } from '../../store/useAuth';

// Used only when the filters endpoint is unreachable. Each entry carries the
// streams it belongs to for the same reason the server's list does - the
// picker filters on them.
const FALLBACK_BRANCHES = [
  { code: 'CSE', name: 'Computer Science and Engineering', streams: ['Engineering'] },
  { code: 'AI-DS', name: 'Artificial Intelligence and Data Science', streams: ['Engineering'] },
  { code: 'IT', name: 'Information Technology', streams: ['Engineering'] },
  { code: 'ECE', name: 'Electronics and Communication Engineering', streams: ['Engineering'] },
  { code: 'EEE', name: 'Electrical and Electronics Engineering', streams: ['Engineering'] },
  { code: 'ME', name: 'Mechanical Engineering', streams: ['Engineering'] },
  { code: 'CE', name: 'Civil Engineering', streams: ['Engineering'] },
  { code: 'CHE', name: 'Chemical Engineering', streams: ['Engineering'] },
  { code: 'MBBS', name: 'Bachelor of Medicine and Bachelor of Surgery', streams: ['Medical'] },
  { code: 'BDS', name: 'Bachelor of Dental Surgery', streams: ['Medical'] },
  { code: 'BCOM_H', name: 'B.Com (Honours)', short: 'B.Com (Hons)', streams: ['Commerce'] },
  { code: 'BBA', name: 'Bachelor of Business Administration', short: 'BBA', streams: ['Commerce'] },
  { code: 'BA_ENG', name: 'B.A. (Honours) English', short: 'English', streams: ['Arts & Humanities'] },
];

// A chip shows the short label when the branch has one, and the code
// otherwise. Engineering and medical codes are already student shorthand;
// "BA_ECO" is not, and the full name does not fit a chip.
const chipLabel = (branch) => branch.short || branch.code;

const BUDGETS = [
  { label: 'Under 1L', value: 100000 },
  { label: 'Under 2L', value: 200000 },
  { label: 'Under 3L', value: 300000 },
  { label: 'Under 5L', value: 500000 },
  { label: 'No limit', value: null },
];

const DISTANCES = [
  { label: 'Within 300 km', value: 300 },
  { label: 'Within 800 km', value: 800 },
  { label: 'Within 1500 km', value: 1500 },
  { label: 'Anywhere', value: null },
];

function toggle(list, value) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export default function PreferencesScreen({ navigation, route }) {
  const isEditing = route.name.startsWith('Edit');
  const user = useAuth((state) => state.user);
  const saveProfile = useAuth((state) => state.saveProfile);
  const existing = user?.preferences || {};

  const [branchOptions, setBranchOptions] = useState(FALLBACK_BRANCHES);
  // Read-only here: the student picked their stream in step 1, and asking
  // again invites the two answers to disagree.
  const streams = existing.streams || [];
  const [branches, setBranches] = useState(existing.branches || []);
  const [collegeTypes, setCollegeTypes] = useState(existing.collegeTypes || []);
  const [budget, setBudget] = useState(
    existing.maxAnnualFeeInr === undefined ? 300000 : existing.maxAnnualFeeInr
  );
  const [maxDistance, setMaxDistance] = useState(
    existing.maxDistanceKm === undefined ? 1500 : existing.maxDistanceKm
  );
  const [hostelRequired, setHostelRequired] = useState(Boolean(existing.hostelRequired));
  const [customBudget, setCustomBudget] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    collegesApi
      .filters()
      .then((data) => {
        if (active && data.branches?.length) setBranchOptions(data.branches);
      })
      .catch(() => {
        // Offline or server down: the built-in list is enough to get through
        // onboarding, and the real list loads next time.
      });
    return () => {
      active = false;
    };
  }, []);

  // Only the branches the chosen stream actually offers. This used to be a
  // hand-written MBBS/BDS special case, which worked while the dataset held
  // nothing but engineering and medicine and silently broke the moment it
  // held commerce, science and arts too - an engineering student was being
  // shown all thirty-three branches, B.El.Ed included.
  const matchingBranches = streams.length
    ? branchOptions.filter((branch) =>
        (branch.streams || []).some((stream) => streams.includes(stream))
      )
    : branchOptions;
  // An older server returns branches with no `streams`, which would filter the
  // list down to nothing. An empty picker is a worse failure than a long one,
  // so fall back to showing everything rather than showing nothing.
  const visibleBranches = matchingBranches.length ? matchingBranches : branchOptions;

  async function handleNext() {
    setError(null);
    let effectiveBudget = budget;
    if (customBudget.trim()) {
      const parsed = Number(customBudget);
      if (Number.isNaN(parsed) || parsed < 0) {
        setError('The custom budget must be a number.');
        return;
      }
      effectiveBudget = parsed;
    }

    setBusy(true);
    try {
      await saveProfile({
        preferences: {
          streams,
          branches,
          collegeTypes,
          hostelRequired,
          ...(effectiveBudget ? { maxAnnualFeeInr: effectiveBudget } : {}),
          ...(maxDistance ? { maxDistanceKm: maxDistance } : {}),
        },
      });
      if (isEditing) navigation.goBack();
      else if (navigation.getState()?.routeNames?.includes('Priorities')) {
        navigation.navigate('Priorities');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.container}>
      {!isEditing ? (
        <OnboardingHeader
          step={3}
          title="What you want"
          subtitle="Anything you leave empty is simply not filtered on - skip whatever you have not decided yet."
        />
      ) : null}

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {error ? <Notice tone="danger">{error}</Notice> : null}

        <FormSection
          icon="list-outline" title="Courses you would take"
          subtitle={
            streams.length
              ? `${streams.join(' and ')} - pick as many branches as you like`
              : 'Pick as many as you like'
          }
        >
          <ChipRow>
            {visibleBranches.map((branch) => (
              <Chip
                key={branch.code}
                label={chipLabel(branch)}
                small
                selected={branches.includes(branch.code)}
                onPress={() => setBranches(toggle(branches, branch.code))}
              />
            ))}
          </ChipRow>
          {branches.length ? (
            <Text style={styles.note}>
              {branches
                .map((code) => branchOptions.find((b) => b.code === code)?.name || code)
                .join(', ')}
            </Text>
          ) : (
            <Text style={styles.note}>Nothing selected - every course will be considered.</Text>
          )}
        </FormSection>

        <FormSection icon="business-outline" title="Type of institute">
          <ChipRow>
            {COLLEGE_TYPES.map((type) => (
              <Chip
                key={type}
                label={type}
                selected={collegeTypes.includes(type)}
                onPress={() => setCollegeTypes(toggle(collegeTypes, type))}
              />
            ))}
          </ChipRow>
        </FormSection>

        <FormSection icon="wallet-outline" title="Yearly fee you can manage">
          <ChipRow style={styles.budgetChips}>
            {BUDGETS.map((option) => (
              <Chip
                key={option.label}
                label={option.label}
                selected={budget === option.value && !customBudget.trim()}
                onPress={() => {
                  setBudget(option.value);
                  setCustomBudget('');
                }}
              />
            ))}
          </ChipRow>
          <Field
            label="Or type an exact figure"
            prefix="Rs"
            value={customBudget}
            onChangeText={setCustomBudget}
            placeholder="Amount per year"
            keyboardType="numeric"
            hint={
              customBudget.trim()
                ? `Budget: ${formatInr(customBudget)} per year`
                : 'Colleges above your budget still appear, marked and pushed down.'
            }
          />
        </FormSection>

        <FormSection icon="navigate-outline" title="How far from home">
          <ChipRow>
            {DISTANCES.map((option) => (
              <Chip
                key={option.label}
                label={option.label}
                selected={maxDistance === option.value}
                onPress={() => setMaxDistance(option.value)}
              />
            ))}
          </ChipRow>
        </FormSection>

        <FormSection icon="bed-outline" title="Hostel">
          <ChipRow>
            <Chip
              label="I need a hostel seat"
              selected={hostelRequired}
              onPress={() => setHostelRequired(!hostelRequired)}
            />
          </ChipRow>
          <Text style={styles.note}>
            With this on, hostel fees are counted in the cost and hostel quality is weighted
            higher in the campus environment score.
          </Text>
        </FormSection>
      </ScrollView>

      <View style={styles.footer}>
        <Button title={isEditing ? 'Save changes' : 'Continue'} onPress={handleNext} loading={busy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.xxl },
  note: { ...typography.caption, marginTop: spacing.md },
  budgetChips: { marginBottom: spacing.lg },
  footer: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
});
