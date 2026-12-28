import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Text } from '../components/Typography';
import { Ionicons } from '@expo/vector-icons';

import CollegeCard from '../components/CollegeCard';
import SeatMap from '../components/SeatMap';
import Slip, { SlipTear } from '../components/Slip';
import { Badge, Button, EmptyState, Notice, SkeletonList } from '../components/ui';
import { STORAGE_KEYS } from '../config';
import { recommendations } from '../api/endpoints';
import { colors, formatRank, radius, spacing, typography, fonts } from '../theme';
import { useAuth } from '../store/useAuth';
import { useShortlist } from '../store/useShortlist';

const FILTER_REASONS = {
  branch: 'not in your course list',
  stream: 'different stream',
  college_type: 'institute type you excluded',
  rank_above_cutoff: 'rank above last year’s cutoff',
  no_rank_for_exam: 'need a rank from another exam',
  needs_exam_rank: 'need an entrance rank you have not given',
  needs_exam_score: 'need a CUET score you have not given',
  below_score_cutoff: 'CUET score below last year’s cutoff',
  below_merit_cutoff: 'class 12 marks below the merit cutoff',
  class_12_marks: 'class 12 marks below the requirement',
  not_eligible: 'below the cutoff on every way in',
  degree: 'not a degree you asked for',
  distance_limit: 'beyond your distance limit',
  no_hostel: 'no hostel',
  women_only_institution: 'women-only institute',
  reach_excluded: 'reach options are hidden',
  state: 'outside your chosen states',
};

// What a student can change to bring a filtered-out group back. Each button
// opens the onboarding step that holds that setting.
const FIXES = {
  distance_limit: { label: 'Allow courses further from home', screen: 'EditPreferences' },
  branch: { label: 'Add more courses to my list', screen: 'EditPreferences' },
  college_type: { label: 'Include more institute types', screen: 'EditPreferences' },
  state: { label: 'Allow other states', screen: 'EditPreferences' },
  no_hostel: { label: 'Change my hostel requirement', screen: 'EditPreferences' },
  needs_exam_rank: { label: 'Add my entrance rank', screen: 'EditAcademics' },
  no_rank_for_exam: { label: 'Add my entrance rank', screen: 'EditAcademics' },
  needs_exam_score: { label: 'Add my CUET score', screen: 'EditAcademics' },
  class_12_marks: { label: 'Check my class 12 marks', screen: 'EditAcademics' },
  below_merit_cutoff: { label: 'Check my class 12 marks', screen: 'EditAcademics' },
  stream: { label: 'Change my stream', screen: 'EditAcademics' },
};

// Rejections that come from marks and ranks rather than from the student's own
// filters. The biggest of these says what is really in the way.
const ADMISSION_REASONS = [
  'needs_exam_rank',
  'no_rank_for_exam',
  'needs_exam_score',
  'rank_above_cutoff',
  'below_score_cutoff',
  'below_merit_cutoff',
  'class_12_marks',
  'not_eligible',
];

async function readSavedResults() {
  try {
    return JSON.parse(await AsyncStorage.getItem(STORAGE_KEYS.lastResults));
  } catch {
    return null;
  }
}

const EXAM_NAMES = { JEE_MAIN: 'JEE Main', JEE_ADVANCED: 'JEE Advanced', NEET_UG: 'NEET', STATE_CET: 'state CET', CUET_UG: 'CUET' };

export default function ResultsScreen({ navigation }) {
  const user = useAuth((state) => state.user);
  const profileVersion = useAuth((state) => state.profileVersion);
  const shortlist = useShortlist();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [offline, setOffline] = useState(false);
  const [includeReach, setIncludeReach] = useState(true);
  const [compareMode, setCompareMode] = useState(false);
  const [selected, setSelected] = useState([]);

  const lastSignature = useRef(null);
  // Only the newest request may fill the screen. Leaving the screen for good
  // (signing out) retires them all, so nothing is saved for the next student.
  const latestRequest = useRef(0);
  useEffect(
    () => () => {
      latestRequest.current += 1;
    },
    []
  );

  // Refetch when the profile that drives the ranking has actually changed,
  // rather than on every screen focus. The trigger is the store's explicit
  // save counter, not a deep comparison of the profile: editing a home city
  // must always reorder the list, and a comparison that silently comes out
  // equal would leave the student looking at matches for where they used to
  // live.
  const signature = useMemo(
    () => `${profileVersion}|${includeReach}`,
    [profileVersion, includeReach]
  );

  const load = useCallback(
    async ({ silent = false } = {}) => {
      latestRequest.current += 1;
      const thisRequest = latestRequest.current;
      const isLatest = () => thisRequest === latestRequest.current;

      if (!silent) setLoading(true);
      setError(null);
      try {
        const response = await recommendations.fetch({ k: 15, includeReach });
        if (!isLatest()) return;
        setData(response);
        setOffline(false);
        lastSignature.current = signature;
        AsyncStorage.setItem(STORAGE_KEYS.lastResults, JSON.stringify(response)).catch(() => {
          /* only the offline copy is lost */
        });
      } catch (err) {
        const saved = err.isNetworkError ? await readSavedResults() : null;
        if (!isLatest()) return;
        if (saved) {
          setData(saved);
          setOffline(true);
        } else {
          setError(err.message);
        }
      }
      setLoading(false);
      setRefreshing(false);
    },
    [includeReach, signature]
  );

  useFocusEffect(
    useCallback(() => {
      shortlist.load();
      if (lastSignature.current !== signature) load();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [signature])
  );

  function toggleSelected(programId) {
    setSelected((prev) => {
      if (prev.includes(programId)) return prev.filter((id) => id !== programId);
      if (prev.length >= 4) return prev;
      return [...prev, programId];
    });
  }

  async function handleBookmark(result) {
    try {
      await shortlist.toggle(result.programId, { matchScore: result.matchScore });
    } catch (err) {
      Alert.alert('Could not update your shortlist', err.message);
    }
  }

  if (loading && !data) {
    return (
      <View style={[styles.container, styles.content]}>
        <Text style={styles.title}>Finding your courses</Text>
        <Text style={styles.subtitle}>Checking every course against your marks, rank and choices</Text>
        <SkeletonList count={3} />
      </View>
    );
  }

  if (error && !data) {
    return (
      <EmptyState
        title="Could not load your matches"
        message={error}
        actionLabel="Try again"
        onAction={() => load()}
      />
    );
  }

  const results = data?.results || [];
  const meta = data?.meta;

  // What stopped most courses is a rank the student has not given. That is not
  // a filter problem, so it gets its own empty state below.
  const filteredOut = meta?.filteredOut || {};
  const mainObstacle = ADMISSION_REASONS.filter((reason) => filteredOut[reason]).sort(
    (a, b) => filteredOut[b] - filteredOut[a]
  )[0];
  const needsRank =
    !results.length && (mainObstacle === 'needs_exam_rank' || mainObstacle === 'no_rank_for_exam');

  const sortedReasons = Object.entries(meta?.filteredOut || {}).sort((a, b) => b[1] - a[1]);
  // Courses that take a rank from an exam this student gave no rank for, such as
  // an IIT for someone with only JEE Main. The recommender's notes cover having no
  // rank or CUET score at all but not this, so it is always named here, and named
  // last, where the advice about it can follow.
  const otherExam = filteredOut.no_rank_for_exam;
  const topReasons = sortedReasons
    .filter(([reason]) => reason !== 'no_rank_for_exam')
    .slice(0, 3)
    .concat(otherExam ? [['no_rank_for_exam', otherExam]] : [])
    .map(([reason, count]) => `${count} ${FILTER_REASONS[reason] || reason}`);
  const mainReasons = sortedReasons.slice(0, 2);
  const fixes = [];
  sortedReasons.forEach(([reason]) => {
    const fix = FIXES[reason];
    if (fix && !fixes.some((f) => f.label === fix.label) && fixes.length < 2) fixes.push(fix);
  });
  const hasMarks = user?.profile?.marks12 != null;
  const eligible = meta?.eligiblePrograms ?? results.length;
  const total = meta?.totalPrograms;
  const examName = meta?.examUsed ? EXAM_NAMES[meta.examUsed] || meta.examUsed.replace('_', ' ') : null;

  const own = user?.profile?.exams?.[meta?.examUsed];
  const isScore = meta?.examUsed === 'CUET_UG';
  const figure = isScore ? own?.score : own?.rank;
  const city = user?.profile?.home?.city;

  return (
    <View style={styles.container}>
      <FlatList
        contentContainerStyle={styles.content}
        data={results}
        keyExtractor={(item) => item.programId}
        refreshControl={
          <RefreshControl
            refreshing={refreshing || loading}
            onRefresh={() => {
              setRefreshing(true);
              load({ silent: true });
            }}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <View>
            {meta && total ? (
              <Slip>
                <View style={styles.slipTop}>
                  <View style={styles.slipCell}>
                    <Text style={styles.slipLabel}>
                      {examName ? `Your ${examName} ${isScore ? 'score' : 'rank'}` : 'Your class 12 marks'}
                    </Text>
                    <Text style={styles.slipFigure}>
                      {examName
                        ? figure ? (isScore ? figure : formatRank(figure)) : 'Not given'
                        : hasMarks ? `${user.profile.marks12}%` : 'Not given'}
                    </Text>
                  </View>
                  {city ? (
                    <View style={[styles.slipCell, styles.slipCellEnd]}>
                      <Text style={styles.slipLabel}>From</Text>
                      <Text style={styles.slipPlace} numberOfLines={1}>{city}</Text>
                    </View>
                  ) : null}
                </View>
                <SlipTear />
                <View style={styles.slipCount} accessible accessibilityRole="header">
                  <Text style={styles.slipNumber}>{eligible}</Text>
                  <Text style={styles.slipWords}>
                    {`${eligible === 1 ? 'course' : 'courses'} you\ncan enter`}
                  </Text>
                </View>
                <SeatMap total={total} open={eligible} />
                <Text style={styles.slipNote}>
                  {`One seat for each of the ${total} courses checked against your `
                    + `${[examName && (isScore ? 'score' : 'rank'), hasMarks && 'marks'].filter(Boolean).concat('choices').join(', ').replace(/, ([^,]*)$/, ' and $1')}.`
                    + (results.length ? ` The ${results.length} closest matches are below.` : '')}
                </Text>
              </Slip>
            ) : (
              <Text style={styles.title}>Your matches</Text>
            )}

            {offline ? (
              <Notice tone="warning" title="Showing saved results">
                The app could not reach the server, so these are the matches from last time.
              </Notice>
            ) : null}

            {error ? (
              <Notice tone="danger" title="Could not refresh your matches">
                {`${error} These are the earlier ones. Pull down to try again.`}
              </Notice>
            ) : null}

            {(meta?.notes || []).map((note) => (
              <Notice key={note} tone="info">
                {note}
              </Notice>
            ))}

            <View style={styles.controls}>
              <Pressable
                onPress={() => setIncludeReach((value) => !value)}
                accessibilityRole="switch"
                accessibilityState={{ checked: includeReach }}
                style={[styles.control, includeReach && styles.controlActive]}
              >
                <View style={[styles.dot, includeReach && styles.dotActive]} />
                <Text style={[styles.controlText, includeReach && styles.controlTextActive]}>
                  {includeReach ? 'Reach shown' : 'Reach hidden'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  setCompareMode((value) => !value);
                  setSelected([]);
                }}
                accessibilityRole="button"
                style={[styles.control, compareMode && styles.controlActive]}
              >
                <Text style={[styles.controlText, compareMode && styles.controlTextActive]}>
                  {compareMode ? 'Cancel compare' : 'Compare'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => navigation.navigate('EditPriorities')}
                accessibilityRole="button"
                accessibilityLabel="Priorities"
                style={styles.control}
              >
                <Ionicons name="options-outline" size={15} color={colors.textMuted} />
                <Text style={[styles.controlText, styles.controlTextIcon]}>Priorities</Text>
              </Pressable>
            </View>

            {compareMode ? (
              <Notice tone="info">
                {`Pick 2 to 4 courses to compare side by side. Selected: ${selected.length}.`}
              </Notice>
            ) : null}

            {results.length && topReasons.length ? (
              <Text style={styles.missing}>
                <Text style={styles.missingTitle}>Why some courses are missing{'\n'}</Text>
                {`${topReasons.join(', ')}.`
                  + (otherExam ? ' If you have one, add it in your profile to check those too.' : '')}
              </Text>
            ) : null}
          </View>
        }
        renderItem={({ item, index }) => (
          <View>
            {compareMode ? (
              <Pressable
                onPress={() => toggleSelected(item.programId)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected.includes(item.programId) }}
              >
                <View
                  style={[
                    styles.selectWrap,
                    selected.includes(item.programId) && styles.selectWrapActive,
                  ]}
                >
                  <CollegeCard result={item} showWhy={false} style={styles.selectCard} />
                  {selected.includes(item.programId) ? (
                    <Badge
                      label={`Selected ${selected.indexOf(item.programId) + 1}`}
                      fg={colors.white}
                      bg={colors.primary}
                      style={styles.selectBadge}
                    />
                  ) : null}
                </View>
              </Pressable>
            ) : (
              <CollegeCard
                result={item}
                position={index + 1}
                bookmarked={shortlist.savedIds.includes(item.programId)}
                onToggleBookmark={() => handleBookmark(item)}
                onPress={() =>
                  navigation.navigate('CollegeDetail', {
                    collegeId: item.collegeId,
                    programId: item.programId,
                    result: item,
                  })
                }
              />
            )}
          </View>
        )}
        ListEmptyComponent={
          needsRank ? (
            // The one empty state with a real fix behind it: these courses are
            // rank-allocated and the student has no rank, so widening filters
            // will never help. Send them to the step that can.
            <EmptyState
              title="These courses need an entrance rank"
              message={
                'Engineering and medical seats are allotted on a JEE, NEET or state CET rank. '
                + 'Add yours, or pick a stream like Commerce, Science, BCA or Arts where admission '
                + 'is on your class 12 marks.'
              }
              actionLabel="Add my rank or change stream"
              onAction={() => navigation.navigate('EditAcademics')}
            />
          ) : (
            // The recommender counts every rejection by reason, so the empty
            // state can name the filters that did the damage and open the step
            // that loosens each one.
            <View style={styles.empty}>
              <View style={styles.emptyArt}>
                <View style={[styles.emptyBar, { width: 68 }]} />
                <View style={[styles.emptyBar, { width: 50 }]} />
                <View style={[styles.emptyBar, styles.emptyBarLast, { width: 28 }]} />
              </View>
              <Text style={styles.emptyTitle}>Nothing made it through</Text>
              <Text style={styles.emptyMessage}>
                {total && mainReasons.length
                  ? `${total} courses went in. The main reasons they were left out: `
                    + mainReasons
                      .map(([reason, count]) => `${FILTER_REASONS[reason] || reason} (${count})`)
                      .join(', ')
                    // A rank below the cutoff is not something to loosen, so say
                    // this only when the student can change what is in the way.
                    + (mainReasons.every(([reason]) => FIXES[reason]) ? '. Changing these usually helps.' : '.')
                  : 'Try a longer course list or a wider distance.'}
              </Text>
              <View style={styles.emptyActions}>
                {fixes.map((fix) => (
                  <Button
                    key={fix.label}
                    title={fix.label}
                    variant="secondary"
                    onPress={() => navigation.navigate(fix.screen)}
                    style={styles.emptyButton}
                  />
                ))}
                <Button
                  title="Change everything"
                  variant="ghost"
                  onPress={() => navigation.navigate('EditPreferences')}
                  style={styles.emptyButton}
                />
              </View>
            </View>
          )
        }
        ListFooterComponent={
          results.length ? (
            <Text style={styles.footerNote}>
              Ranked by weighted nearest-neighbor distance to your six priorities. Cutoffs in this
              build are placeholder data and some fees and ratings come from student reviews -
              confirm on the official counselling site.
            </Text>
          ) : null
        }
      />
      {compareMode ? (
        <View style={styles.compareBar}>
          <Button
            title={selected.length < 2 ? 'Pick at least 2 courses' : `Compare ${selected.length} courses`}
            disabled={selected.length < 2}
            onPress={() => {
              navigation.navigate('Compare', { programIds: selected });
              setCompareMode(false);
              setSelected([]);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.xxl },
  compareBar: {
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  title: { ...typography.title, marginTop: spacing.sm },
  subtitle: { fontSize: 14, lineHeight: 20, color: colors.textMuted, marginTop: spacing.sm },

  slipTop: { flexDirection: 'row', alignItems: 'flex-start' },
  slipCell: { flex: 1 },
  slipCellEnd: { alignItems: 'flex-end', paddingLeft: spacing.md },
  slipLabel: { fontSize: 13, lineHeight: 18, color: colors.onDeepMuted },
  slipFigure: { fontSize: 20, lineHeight: 26, fontFamily: fonts.monoMedium, color: colors.onDeep, marginTop: 2 },
  slipPlace: { fontSize: 16, lineHeight: 26, fontFamily: fonts.medium, color: colors.onDeep, marginTop: 2 },
  slipCount: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.lg },
  slipNumber: {
    fontSize: 64,
    lineHeight: 68,
    letterSpacing: -2,
    fontFamily: fonts.display,
    color: colors.marigold,
    marginRight: spacing.md,
  },
  slipWords: { fontSize: 20, lineHeight: 24, fontFamily: fonts.displayMedium, color: colors.onDeep },
  slipNote: { fontSize: 13, lineHeight: 18, color: colors.onDeepMuted, marginTop: spacing.lg },

  missing: { fontSize: 13, lineHeight: 19, color: colors.textMuted, marginBottom: spacing.lg },
  missingTitle: { fontFamily: fonts.semibold, color: colors.text },

  controls: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: spacing.sm },
  control: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginRight: spacing.sm,
    marginBottom: spacing.sm,
  },
  controlActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  controlText: { fontSize: 13, fontFamily: fonts.semibold, color: colors.textMuted },
  controlTextActive: { color: colors.primaryDark },
  controlTextIcon: { marginLeft: 4 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.textMuted, opacity: 0.55, marginRight: 8 },
  dotActive: { backgroundColor: colors.primary, opacity: 1 },

  empty: { alignItems: 'center', paddingHorizontal: spacing.xl, paddingVertical: spacing.xxl },
  emptyArt: { alignItems: 'center', marginBottom: spacing.md },
  emptyBar: {
    height: 13,
    borderRadius: 6.5,
    backgroundColor: colors.primaryLight,
    borderWidth: 1.5,
    borderColor: colors.primaryBorder,
    marginBottom: 8,
  },
  emptyBarLast: { backgroundColor: colors.surfaceSunken, borderColor: colors.border, borderStyle: 'dashed' },
  emptyTitle: { fontSize: 18, fontFamily: fonts.semibold, color: colors.text, textAlign: 'center' },
  emptyMessage: { fontSize: 13, lineHeight: 19.5, color: colors.textMuted, textAlign: 'center', marginTop: spacing.sm },
  emptyActions: { alignSelf: 'stretch', marginTop: spacing.lg },
  emptyButton: { minHeight: 44, marginBottom: spacing.sm },


  selectWrap: { borderRadius: radius.xl + 2, marginBottom: spacing.lg, borderWidth: 2, borderColor: 'transparent' },
  selectCard: { marginBottom: 0 },
  selectWrapActive: { borderColor: colors.primary },
  selectBadge: { position: 'absolute', top: -11, left: spacing.xl },

  footerNote: { ...typography.caption, lineHeight: 18, marginTop: spacing.sm },
});
