import React, { useCallback, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import CollegeCard from '../components/CollegeCard';
import { Badge, Button, EmptyState, Notice, SkeletonList } from '../components/ui';
import { STORAGE_KEYS } from '../config';
import { recommendations } from '../api/endpoints';
import { colors, radius, spacing, typography } from '../theme';
import { useAuth } from '../store/useAuth';
import { useShortlist } from '../store/useShortlist';

const FILTER_REASONS = {
  branch: 'course not in your list',
  stream: 'different stream',
  college_type: 'institute type you excluded',
  rank_above_cutoff: 'rank above last year’s cutoff',
  no_rank_for_exam: 'you have no rank for that exam',
  needs_exam_rank: 'need an entrance rank you have not given',
  below_merit_cutoff: 'class 12 marks below the merit cutoff',
  class_12_marks: 'class 12 marks below the requirement',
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
  class_12_marks: { label: 'Check my class 12 marks', screen: 'EditAcademics' },
  below_merit_cutoff: { label: 'Check my class 12 marks', screen: 'EditAcademics' },
  stream: { label: 'Change my stream', screen: 'EditAcademics' },
};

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
      if (!silent) setLoading(true);
      setError(null);
      try {
        const response = await recommendations.fetch({ k: 15, includeReach });
        setData(response);
        setOffline(false);
        lastSignature.current = signature;
        await AsyncStorage.setItem(STORAGE_KEYS.lastResults, JSON.stringify(response));
      } catch (err) {
        if (err.isNetworkError) {
          const cached = await AsyncStorage.getItem(STORAGE_KEYS.lastResults);
          if (cached) {
            setData(JSON.parse(cached));
            setOffline(true);
          } else {
            setError(err.message);
          }
        } else {
          setError(err.message);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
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
    } catch {
      /* the store rolls the icon back and records the error */
    }
  }

  if (loading && !data) {
    return (
      <View style={[styles.container, styles.content]}>
        <Text style={styles.eyebrow}>For you</Text>
        <Text style={styles.title}>Finding your courses</Text>
        <Text style={styles.subtitle}>Checking every course against your marks, rank and choices...</Text>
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

  // Every course was dropped for wanting a rank the student has not given.
  // That is not a filter problem, so it gets its own empty state below.
  const filteredOut = meta?.filteredOut || {};
  const needsRank =
    !results.length && (filteredOut.needs_exam_rank || 0) > 0;

  const sortedReasons = Object.entries(meta?.filteredOut || {}).sort((a, b) => b[1] - a[1]);
  const topReasons = sortedReasons
    .slice(0, 3)
    .map(([reason, count]) => `${count} ${FILTER_REASONS[reason] || reason}`);
  const fixes = [];
  sortedReasons.forEach(([reason]) => {
    const fix = FIXES[reason];
    if (fix && !fixes.some((f) => f.label === fix.label) && fixes.length < 2) fixes.push(fix);
  });
  const eligible = meta?.eligiblePrograms ?? results.length;
  const total = meta?.totalPrograms;
  const examName = meta?.examUsed ? EXAM_NAMES[meta.examUsed] || meta.examUsed.replace('_', ' ') : null;

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      data={results}
      keyExtractor={(item) => item.programId}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            load({ silent: true });
          }}
          tintColor={colors.primary}
        />
      }
      ListHeaderComponent={
        <View>
          <Text style={styles.eyebrow}>For you</Text>
          <Text style={styles.title}>
            {meta
              ? `${eligible} ${eligible === 1 ? 'course' : 'courses'} you can enter`
              : 'Your matches'}
          </Text>
          {meta ? (
            <Text style={styles.subtitle}>
              Checked all <Text style={styles.strong}>{total}</Text>
              {examName ? (
                <>
                  {' against your '}
                  <Text style={styles.strong}>{examName}</Text>
                  {' rank, class 12 marks'}
                </>
              ) : (
                ' against your class 12 marks'
              )}
              {' and what you asked for'}
              {user?.profile?.home?.city ? `, from ${user.profile.home.city}` : ''}. Showing the{' '}
              {results.length} closest.
            </Text>
          ) : null}
          {meta && total ? (
            <View style={styles.funnel}>
              <View style={styles.funnelBar}>
                <View
                  style={[
                    styles.funnelFill,
                    { width: `${Math.max(2, Math.min(100, (eligible / total) * 100))}%` },
                  ]}
                />
              </View>
              <Text style={styles.funnelText}>
                {eligible} of {total}
              </Text>
            </View>
          ) : null}

          {offline ? (
            <Notice tone="warning" title="Showing saved results">
              The app could not reach the server, so these are the matches from last time.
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
              style={[styles.control, compareMode && styles.controlActive]}
            >
              <Text style={[styles.controlText, compareMode && styles.controlTextActive]}>
                {compareMode ? 'Cancel compare' : 'Compare'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => navigation.navigate('EditPriorities')}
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
            <Notice tone="info" title="Why some courses are missing">
              {`Filtered out: ${topReasons.join(', ')}.`
                + ((filteredOut.needs_exam_rank || filteredOut.no_rank_for_exam)
                  ? ' Add a rank in your profile and those courses will appear here too.'
                  : '')}
            </Notice>
          ) : null}
        </View>
      }
      renderItem={({ item, index }) => (
        <View>
          {compareMode ? (
            <Pressable onPress={() => toggleSelected(item.programId)}>
              <View
                style={[
                  styles.selectWrap,
                  selected.includes(item.programId) && styles.selectWrapActive,
                ]}
              >
                <CollegeCard result={item} showWhy={false} />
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
              {total && sortedReasons.length
                ? `${total} courses went in. `
                  + sortedReasons
                    .slice(0, 2)
                    .map(([reason, count], i) => `${i === 0 ? 'Most were removed for' : 'then'} ${FILTER_REASONS[reason] || reason} (${count})`)
                    .join(', ')
                  + '. Loosening either usually fixes it.'
                : 'Try widening your course list, fee limit or distance.'}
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
        compareMode && selected.length >= 2 ? (
          <Button
            title={`Compare ${selected.length} courses`}
            onPress={() => {
              navigation.navigate('Compare', { programIds: selected });
              setCompareMode(false);
              setSelected([]);
            }}
          />
        ) : results.length ? (
          <Text style={styles.footerNote}>
            Ranked by weighted nearest-neighbor distance to your six priorities. Cutoffs in this
            build are placeholder data and some fees and ratings come from student reviews -
            confirm on the official counselling site.
          </Text>
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    color: colors.primary,
    marginTop: spacing.xs,
  },
  title: { ...typography.title, fontSize: 27, lineHeight: 31, marginTop: 3 },
  subtitle: { fontSize: 13.5, lineHeight: 20, color: colors.textMuted, marginTop: 7 },
  strong: { fontWeight: '700', color: colors.text },
  funnel: { flexDirection: 'row', alignItems: 'center', marginTop: 13, marginBottom: spacing.lg },
  funnelBar: {
    flex: 1,
    height: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  funnelFill: { height: 7, backgroundColor: colors.primary, borderRadius: radius.pill },
  funnelText: { fontSize: 11.5, fontWeight: '700', color: colors.textMuted, marginLeft: spacing.sm },

  controls: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: spacing.md },
  control: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 36,
    paddingHorizontal: 13,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginRight: spacing.sm,
    marginBottom: spacing.sm,
  },
  controlActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  controlText: { fontSize: 12.5, fontWeight: '600', color: colors.textMuted },
  controlTextActive: { color: colors.white },
  controlTextIcon: { marginLeft: 5 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.textMuted, opacity: 0.55, marginRight: 6 },
  dotActive: { backgroundColor: colors.white, opacity: 1 },

  empty: { alignItems: 'center', paddingHorizontal: spacing.xl, paddingVertical: spacing.xxl },
  emptyArt: { alignItems: 'center', marginBottom: spacing.md },
  emptyBar: {
    height: 13,
    borderRadius: 6.5,
    backgroundColor: colors.primaryLight,
    borderWidth: 1.5,
    borderColor: colors.primaryBorder,
    marginBottom: 9,
  },
  emptyBarLast: { backgroundColor: colors.surfaceSunken, borderColor: colors.border, borderStyle: 'dashed' },
  emptyTitle: { fontSize: 17, fontWeight: '700', letterSpacing: -0.3, color: colors.text, textAlign: 'center' },
  emptyMessage: { fontSize: 13, lineHeight: 19.5, color: colors.textMuted, textAlign: 'center', marginTop: spacing.sm },
  emptyActions: { alignSelf: 'stretch', marginTop: spacing.lg },
  emptyButton: { minHeight: 44, marginBottom: spacing.sm },


  selectWrap: { borderRadius: radius.lg, borderWidth: 2, borderColor: 'transparent' },
  selectWrapActive: { borderColor: colors.primary },
  selectBadge: { position: 'absolute', top: spacing.sm, right: spacing.sm },

  footerNote: { ...typography.caption, lineHeight: 18, marginTop: spacing.sm },
});
