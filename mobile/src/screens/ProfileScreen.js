import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Typography';

import FactorBars from '../components/FactorBars';
import Slip from '../components/Slip';
import { Badge, Button, Card, KeyValue, Notice, SectionHeader } from '../components/ui';
import { CATEGORIES, EXAMS, FACTORS, STREAM_EXAMS } from '../config';
import { getBaseUrl } from '../api/client';
import { colleges as collegesApi, system } from '../api/endpoints';
import { colors, formatInr, formatRank, spacing, typography, fonts } from '../theme';
import { useAuth } from '../store/useAuth';

/** One numbered step in the "how this works" explanation. */
function Step({ number, title, body, last }) {
  return (
    <View style={[styles.step, last && styles.stepLast]}>
      <View style={styles.stepBadge}>
        <Text style={styles.stepNumber}>{number}</Text>
      </View>
      <View style={styles.stepText}>
        <Text style={styles.stepTitle}>{title}</Text>
        <Text style={styles.stepBody}>{body}</Text>
      </View>
    </View>
  );
}

/** Label on the left, value on the right, wrapping rather than truncating. */
function MetaRow({ label, value, first }) {
  return (
    <View style={[styles.metaRow, first && styles.metaRowFirst]}>
      <Text style={styles.metaLabel}>{label}</Text>
      <Text style={styles.metaValue}>{value}</Text>
    </View>
  );
}

export default function ProfileScreen({ navigation }) {
  const user = useAuth((state) => state.user);
  const signOut = useAuth((state) => state.signOut);
  const [health, setHealth] = useState(null);

  // The profile stores course codes. The names a student knows them by come
  // with the filters; until those load, or offline, the code is shown.
  const [courseNames, setCourseNames] = useState({});
  useEffect(() => {
    let active = true;
    collegesApi
      .filters()
      .then(({ branches = [] }) => {
        if (!active) return;
        setCourseNames(Object.fromEntries(branches.map(({ code, short }) => [code, short || code])));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const profile = user?.profile || {};
  const preferences = user?.preferences || {};
  const weights = user?.weights || {};

  // The sliders live on a 0-5 scale; showing them as a share of the total is
  // what actually explains the ranking ("placements is a quarter of my score").
  const weightTotal = FACTORS.reduce((sum, { key }) => sum + (weights[key] ?? 3), 0) || 1;
  const weightShares = FACTORS.reduce((acc, { key }) => {
    acc[key] = (weights[key] ?? 3) / weightTotal;
    return acc;
  }, {});

  // Exams that matter for the streams this student picked. One with nothing
  // saved says "not taken" rather than disappearing.
  const streams = preferences.streams || [];
  const relevant = new Set(
    streams.length
      ? streams.flatMap((stream) => STREAM_EXAMS[stream] || [])
      : EXAMS.map(({ key }) => key)
  );
  const examRows = EXAMS.filter(
    ({ key }) => relevant.has(key) || profile.exams?.[key]?.rank || profile.exams?.[key]?.score
  );
  const [showDev, setShowDev] = useState(false);
  const initials = (user?.name || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('');
  const categoryLabel =
    CATEGORIES.find((option) => option.value === profile.category)?.label || profile.category;

  async function checkServer() {
    setHealth('checking');
    try {
      const data = await system.health();
      setHealth(
        `API ok · database ${data.database} · recommender ${data.mlService?.status}` +
          (data.mlService?.programs ? ` (${data.mlService.programs} courses)` : '')
      );
    } catch (error) {
      setHealth(error.message);
    }
  }

  function confirmSignOut() {
    Alert.alert('Sign out', 'You will need to sign in again to see your shortlist.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: () => signOut(),
      },
    ]);
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Slip style={styles.header}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{user?.name}</Text>
          <Text style={styles.email} numberOfLines={1}>{user?.email}</Text>
        </View>
      </Slip>

      <SectionHeader
        title="Marks and ranks"
        action={<Button title="Edit" variant="ghost" onPress={() => navigation.navigate('EditAcademics')} />}
      />
      <Card>
        <View style={styles.grid}>
          <KeyValue label="Class 10" value={profile.marks10 ? `${profile.marks10}%` : '--'} />
          <KeyValue label="Class 12" value={profile.marks12 ? `${profile.marks12}%` : '--'} />
        </View>
        {examRows.map(({ key, label, field }) => {
          const saved = profile.exams?.[key]?.[field || 'rank'];
          return (
            <View key={key} style={styles.rankRow}>
              <Text style={styles.rankLabel}>{label}</Text>
              {saved ? (
                <Text style={styles.rankValue}>
                  {field === 'score' ? `${saved} marks` : formatRank(saved)}
                </Text>
              ) : (
                <Text style={styles.rankMissing}>not taken</Text>
              )}
            </View>
          );
        })}
      </Card>

      <SectionHeader
        title="About you"
        action={<Button title="Edit" variant="ghost" onPress={() => navigation.navigate('EditPersonal')} />}
      />
      <Card>
        <View style={styles.grid}>
          <KeyValue label="Category" value={categoryLabel} />
          <KeyValue label="PwD" value={profile.pwd ? 'Yes' : 'No'} />
          <KeyValue label="Home state" value={profile.domicileState || '--'} />
          <KeyValue label="Home city" value={profile.home?.city || '--'} />
        </View>
      </Card>

      <SectionHeader
        title="What you want"
        action={<Button title="Edit" variant="ghost" onPress={() => navigation.navigate('EditPreferences')} />}
      />
      <Card>
        <View style={styles.grid}>
          <KeyValue
            label="Budget"
            value={preferences.maxAnnualFeeInr ? `${formatInr(preferences.maxAnnualFeeInr)}/yr` : 'No limit'}
          />
          <KeyValue
            label="Max distance"
            value={preferences.maxDistanceKm ? `${preferences.maxDistanceKm} km` : 'Anywhere'}
          />
          <KeyValue label="Hostel" value={preferences.hostelRequired ? 'Needed' : 'Not needed'} />
          <KeyValue
            label="Streams"
            value={preferences.streams?.length ? preferences.streams.join(', ') : 'Any'}
          />
        </View>
        {preferences.branches?.length ? (
          <View style={styles.chipRow}>
            {preferences.branches.map((code) => (
              <Badge key={code} label={courseNames[code] || code} fg={colors.primary} bg={colors.primaryLight} style={styles.chip} />
            ))}
          </View>
        ) : null}
      </Card>

      <SectionHeader
        title="Your priorities"
        subtitle="The share each factor has in your match score"
        action={<Button title="Edit" variant="ghost" onPress={() => navigation.navigate('EditPriorities')} />}
      />
      <Card>
        <FactorBars factors={weightShares} weights={weights} />
      </Card>

      <SectionHeader title="Counselling" />
      <Button
        title="Counselling dates and reminders"
        variant="secondary"
        onPress={() => navigation.navigate('Reminders')}
      />

      <SectionHeader
        title="How your matches are made"
        subtitle="Two steps, in this order"
      />
      <Card>
        <Step
          number="1"
          title="Courses you cannot get are removed"
          body={
            'Every course is checked against the closing rank or class 12 cutoff for your '
            + 'category and quota. Anything you are not eligible for never reaches the list, '
            + 'rather than being shown and withdrawn later.'
          }
        />
        <Step
          number="2"
          title="What is left is ranked by your priorities"
          body={
            'Your six sliders become the measurement itself, so the match percentage is how '
            + 'close a course sits to the ideal you described - not a general quality score.'
          }
          last
        />
        <Text style={styles.methodNote}>
          That is why every card can tell you the reason it was chosen, and what it costs you
          in return.
        </Text>
      </Card>

      <SectionHeader title="About this project" />
      <Card>
        <MetaRow label="Method" value="Weighted nearest-neighbor ranking" first />
        <MetaRow label="Built by" value="Pankaj Kumar, Rishika, Pratyush Thakur" />
        <MetaRow label="Guide" value="Dr. Javed Ahmad" />
        <MetaRow label="Co-guide" value="Durgesh Kumar" />
      </Card>
      <Notice tone="info" title="Check before you fill choices" style={styles.afterCard}>
        Institution names and locations are real. Cutoffs and placement figures are
        placeholders, and fees and campus ratings for many colleges come from student reviews -
        confirm everything on JoSAA, CSAB, MCC or your state counselling site.
      </Notice>

      {__DEV__ ? (
        <Pressable onPress={() => setShowDev((value) => !value)} style={styles.devToggle}>
          <Text style={styles.devToggleText}>
            {showDev ? 'Hide developer tools' : 'Developer tools'}
          </Text>
        </Pressable>
      ) : null}
      {__DEV__ && showDev ? (
        <Card>
          <Text style={styles.muted}>Server: {getBaseUrl()}</Text>
          <Button
            title="Check server connection"
            variant="ghost"
            onPress={checkServer}
            style={styles.checkButton}
          />
          {health ? (
            <Text style={styles.muted}>{health === 'checking' ? 'Checking...' : health}</Text>
          ) : null}
        </Card>
      ) : null}

      <Button title="Sign out" variant="danger" onPress={confirmSignOut} style={styles.signOut} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.xxl },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 0 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.marigold,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
  },
  avatarText: { fontSize: 18, fontFamily: fonts.display, color: colors.deep },
  name: { fontSize: 20, lineHeight: 26, fontFamily: fonts.displayMedium, color: colors.onDeep },
  email: { fontSize: 13, lineHeight: 18, color: colors.onDeepMuted },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  rankRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rankLabel: { ...typography.body },
  rankValue: { ...typography.body, fontFamily: fonts.semibold, fontVariant: ['tabular-nums'] },
  rankMissing: { ...typography.body, color: colors.textLight },
  devToggle: { alignSelf: 'center', paddingVertical: spacing.sm, marginBottom: spacing.sm },
  devToggleText: { fontSize: 12, fontFamily: fonts.semibold, color: colors.textLight },
  muted: { ...typography.caption, lineHeight: 18 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.sm },
  chip: { marginRight: spacing.xs, marginBottom: spacing.xs },
  afterCard: { marginTop: spacing.md },
  checkButton: { alignSelf: 'flex-start', paddingHorizontal: 0, marginVertical: spacing.xs },

  step: { flexDirection: 'row', paddingBottom: spacing.lg },
  stepLast: { paddingBottom: spacing.sm },
  stepBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
    marginTop: 1,
  },
  stepNumber: { ...typography.label, fontSize: 12, color: colors.primary },
  stepText: { flex: 1 },
  stepTitle: { ...typography.body, fontFamily: fonts.semibold, marginBottom: 4 },
  stepBody: { ...typography.bodyMuted, lineHeight: 20 },
  methodNote: {
    ...typography.caption,
    lineHeight: 18,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },

  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  metaRowFirst: { borderTopWidth: 0, paddingTop: 0 },
  metaLabel: { ...typography.bodyMuted, marginRight: spacing.md },
  metaValue: { ...typography.body, fontFamily: fonts.semibold, flex: 1, textAlign: 'right' },
  signOut: { marginTop: spacing.xl },
});
