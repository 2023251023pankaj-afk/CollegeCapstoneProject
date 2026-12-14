import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Typography';

import OnboardingHeader from '../../components/OnboardingHeader';
import { Button, Chip, ChipRow, Field, FormSection, Notice } from '../../components/ui';
import { EXAMS, STREAM_ADMISSION_NOTE, STREAM_EXAMS, STREAMS } from '../../config';
import { colors, spacing, typography } from '../../theme';
import { useAuth } from '../../store/useAuth';

const numberOrUndefined = (value) => {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  return Number.isNaN(parsed) ? null : parsed;
};

const examMeta = (key) => EXAMS.find((exam) => exam.key === key);

export default function AcademicsScreen({ navigation, route }) {
  const isEditing = route.name.startsWith('Edit');
  const user = useAuth((state) => state.user);
  const saveProfile = useAuth((state) => state.saveProfile);

  const existing = user?.profile || {};
  const existingStream = user?.preferences?.streams?.[0] || null;

  const [marks10, setMarks10] = useState(existing.marks10?.toString() ?? '');
  const [marks12, setMarks12] = useState(existing.marks12?.toString() ?? '');
  const [stream, setStream] = useState(existingStream);
  // Keyed by exam, holding whichever number that exam is decided by - a rank
  // for JEE/NEET/CET, a merit score for CUET.
  const [ranks, setRanks] = useState(() => {
    const initial = {};
    EXAMS.forEach(({ key, field }) => {
      initial[key] = existing.exams?.[key]?.[field]?.toString() ?? '';
    });
    return initial;
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // Only the exams that admit to the chosen stream are worth asking about.
  // For a merit-admission stream this is empty and the rank step disappears.
  const visibleExams = stream ? STREAM_EXAMS[stream] || [] : [];
  const needsRank = visibleExams.length > 0;

  function buildPayload() {
    const exams = {};
    // Ranks for the other stream are cleared, so switching stream cannot leave
    // a stale rank behind that silently filters the results.
    for (const { key, label, field } of EXAMS) {
      if (!visibleExams.includes(key)) {
        exams[key] = null;
        continue;
      }
      const noun = field === 'score' ? 'score' : 'rank';
      const value = numberOrUndefined(ranks[key]);
      if (value === null) throw new Error(`${label} ${noun} must be a number.`);
      if (value === undefined) {
        exams[key] = null; // cleared by the student
      } else {
        if (value < 0) throw new Error(`${label} ${noun} cannot be negative.`);
        if (field === 'rank' && value < 1) throw new Error(`${label} rank must be 1 or more.`);
        exams[key] = { [field]: value };
      }
    }

    const profile = { exams };
    for (const [field, raw, label] of [
      ['marks10', marks10, 'Class 10'],
      ['marks12', marks12, 'Class 12'],
    ]) {
      const value = numberOrUndefined(raw);
      if (value === null) throw new Error(`${label} marks must be a number.`);
      if (value !== undefined) {
        if (value < 0 || value > 100) throw new Error(`${label} marks must be between 0 and 100.`);
        profile[field] = value;
      }
    }

    return { profile, preferences: { streams: stream ? [stream] : [] } };
  }

  async function handleNext() {
    setError(null);
    if (!stream) {
      setError('Pick a stream so we know how admission works for the courses you want.');
      return;
    }

    let payload;
    try {
      payload = buildPayload();
    } catch (err) {
      setError(err.message);
      return;
    }

    setBusy(true);
    try {
      await saveProfile(payload);
      if (isEditing) navigation.goBack();
      else if (navigation.getState()?.routeNames?.includes('Personal')) {
        navigation.navigate('Personal');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {!isEditing ? (
        <OnboardingHeader
          step={1}
          title="Your marks"
          subtitle="Board marks decide what you are eligible for. If you sat an entrance exam, your rank decides what is within reach."
        />
      ) : null}

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {error ? <Notice tone="danger">{error}</Notice> : null}

        <FormSection icon="book-outline" title="Board results" subtitle="Percentages from your marksheets">
          <View style={styles.row}>
            <View style={styles.half}>
              <Field
                label="Class 10"
                hint="e.g. 88"
                suffix="%"
                value={marks10}
                onChangeText={setMarks10}
                placeholder="Marks"
                keyboardType="numeric"
              />
            </View>
            <View style={styles.half}>
              <Field
                label="Class 12"
                hint="e.g. 91"
                suffix="%"
                value={marks12}
                onChangeText={setMarks12}
                placeholder="Marks"
                keyboardType="numeric"
              />
            </View>
          </View>

          <Notice tone="info" title="Why class 12 marks matter">
            For engineering and medical they set your eligibility - most NITs, IIITs and GFTIs
            need 75% (65% for SC/ST/PwD), and NEET needs 50% in PCB (40% for reserved
            categories). For B.Com, B.Sc, BCA, BA and teaching courses they decide admission
            outright, because those seats come from a class 12 merit list rather than a rank.
          </Notice>
        </FormSection>

        <FormSection icon="school-outline" title="What do you want to study?" subtitle="This decides how admission works for you">
          <ChipRow>
            {STREAMS.map(({ value, label }) => (
              <Chip
                key={value}
                label={label}
                selected={stream === value}
                onPress={() => setStream(value)}
              />
            ))}
          </ChipRow>
          {stream ? <Text style={styles.note}>{STREAM_ADMISSION_NOTE[stream]}</Text> : null}
        </FormSection>

        {stream && !needsRank ? (
          <Notice tone="info" title="No entrance exam needed">
            These courses admit from a class 12 merit list, or directly on a minimum
            percentage. Your board marks above are all we need - there is no rank to enter.
          </Notice>
        ) : null}

        {stream && needsRank ? (
          <FormSection
            icon="ribbon-outline"
            title={
              stream === 'Medical'
                ? 'NEET'
                : visibleExams.length === 1 && visibleExams[0] === 'CUET_UG'
                  ? 'CUET'
                  : 'Entrance exams'
            }
            subtitle="Optional - leave blank if you have not taken it yet"
          >
            {visibleExams.map((key) => {
              const meta = examMeta(key);
              if (!meta) return null;
              return (
                <Field
                  key={key}
                  label={`${meta.label} ${meta.field === 'score' ? 'score' : 'rank'}`}
                  hint={meta.hint}
                  suffix={meta.unit}
                  value={ranks[key]}
                  onChangeText={(value) => setRanks((prev) => ({ ...prev, [key]: value }))}
                  placeholder={meta.field === 'score' ? 'Enter your score' : 'Enter your rank'}
                  keyboardType="numeric"
                />
              );
            })}

            <Text style={styles.note}>
              {visibleExams.includes('CUET_UG')
                ? 'No CUET score? Leave it blank. You will still see the state and private '
                  + 'colleges that admit on class 12 marks - only the central universities '
                  + 'need CUET.'
                : 'No rank yet? Leave it blank and you will see courses that admit on '
                  + 'class 12 marks.'}
            </Text>
          </FormSection>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <Button title={isEditing ? 'Save changes' : 'Continue'} onPress={handleNext} loading={busy} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.xxl },
  row: { flexDirection: 'row', marginHorizontal: -spacing.sm },
  half: { flex: 1, marginHorizontal: spacing.sm },
  note: { ...typography.caption, marginTop: spacing.xs },
  footer: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
});
