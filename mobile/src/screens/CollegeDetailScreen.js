import React, { useEffect, useMemo, useState } from 'react';
import Constants from 'expo-constants';
import { Alert, Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Typography';

import AdmissionHeadroom, { headroomFor } from '../components/AdmissionHeadroom';
import FactorBars from '../components/FactorBars';
import { Ionicons } from '@expo/vector-icons';
import MatchScore from '../components/MatchScore';
import Slip, { SlipTear } from '../components/Slip';
import {
  Badge,
  Button,
  Card,
  Chip,
  ChipRow,
  EmptyState,
  KeyValue,
  Loading,
  Notice,
  SectionHeader,
  useBottomPadding,
} from '../components/ui';
import { colleges as collegesApi, recommendations } from '../api/endpoints';
import { categoryName } from '../config';
import {
  colors,
  fonts,
  formatInr,
  formatKm,
  formatLpa,
  formatRank,
  radius,
  spacing,
  typography,
} from '../theme';
import { useAuth } from '../store/useAuth';
import { useShortlist } from '../store/useShortlist';

const ENVIRONMENT_LABELS = {
  infrastructure: 'Infrastructure and labs',
  hostelMess: 'Hostel and mess',
  facultyStudentRatio: 'Faculty to student ratio',
  safety: 'Safety and security',
  extracurricular: 'Clubs, sports, festivals',
  studentRating: 'Overall student rating',
};

// Google's map on Android needs an API key, and an installed build without one
// closes the app as soon as a map is drawn. Expo Go brings its own key; for any
// other build, add the key to app.json and set `extra.androidMaps` to true.
const MAP_AVAILABLE =
  Platform.OS !== 'android' ||
  Constants.executionEnvironment === 'storeClient' ||
  Constants.expoConfig?.extra?.androidMaps === true;

/**
 * The map is loaded defensively: react-native-maps needs native code, and if a
 * build does not have it the rest of this screen should still work rather than
 * taking the whole app down with a red screen.
 */
function CampusMap({ location, title }) {
  const [Maps, setMaps] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!MAP_AVAILABLE) return;
    try {
      // eslint-disable-next-line global-require
      setMaps(require('react-native-maps'));
    } catch {
      setFailed(true);
    }
  }, []);

  if (!location?.lat) return null;

  if (!MAP_AVAILABLE || failed) {
    return (
      <Card style={styles.mapFallback}>
        <Text style={styles.mapFallbackText}>
          {title} is at {location.lat.toFixed(4)}, {location.lon.toFixed(4)}
        </Text>
        <Button
          title="Open in a maps app"
          variant="ghost"
          onPress={() =>
            Linking.openURL(
              `https://www.google.com/maps/search/?api=1&query=${location.lat},${location.lon}`
            ).catch(() => {})
          }
        />
      </Card>
    );
  }

  if (!Maps) return <View style={styles.mapWrap} />;

  const MapView = Maps.default;
  const { Marker } = Maps;

  return (
    <View style={styles.mapWrap}>
      <MapView
        style={styles.map}
        initialRegion={{
          latitude: location.lat,
          longitude: location.lon,
          latitudeDelta: 0.4,
          longitudeDelta: 0.4,
        }}
        pointerEvents="none"
      >
        <Marker coordinate={{ latitude: location.lat, longitude: location.lon }} title={title} />
      </MapView>
    </View>
  );
}

/**
 * Closing-rank history. Ranks are drawn as bars where a *shorter* bar is a
 * tighter cutoff, with the direction spelled out - the one chart where a naive
 * "bigger is better" reading would be exactly backwards.
 */
const QUOTA_NAMES = {
  HS: 'home-state',
  OS: 'other-state',
  AI: 'all-India',
  GO: 'Goa',
  JK: 'J&K',
  LA: 'Ladakh',
};

function CutoffHistory({ closingRanks, category: wantedCategory, quota: wantedQuota, yourRank }) {
  // One list for the whole chart, and the heading names that list. Falling back
  // year by year would mix quotas or categories in bars meant to be compared.
  const { rows, quota, category } = useMemo(() => {
    const years = Object.keys(closingRanks || {}).sort().reverse();
    const newest = closingRanks?.[years[0]] || {};
    const listedQuota = [wantedQuota, 'AI', ...Object.keys(newest)].find((q) => newest[q]);
    const listedCategory = newest[listedQuota]?.[wantedCategory] ? wantedCategory : 'GENERAL';
    return {
      quota: listedQuota,
      category: listedCategory,
      rows: years
        .map((year) => ({ year, rank: closingRanks[year]?.[listedQuota]?.[listedCategory] }))
        .filter((row) => row.rank),
    };
  }, [closingRanks, wantedCategory, wantedQuota]);

  if (rows.length === 0) return null;
  // The student's own rank is marked on every bar: inside the bar is cleared.
  const max = Math.max(...rows.map((row) => row.rank), yourRank || 0);

  return (
    <View>
      <SectionHeader
        title="Closing rank history"
        subtitle={`${categoryName(category)} category${quota ? ` · ${QUOTA_NAMES[quota] || quota} quota` : ''} · a shorter bar is a tougher cutoff`}
      />
      <Card>
        {rows.map((row, index) => (
          <View key={row.year} style={styles.cutoffRow}>
            <Text style={styles.cutoffYear}>{row.year}</Text>
            <View style={styles.cutoffTrack}>
              <View
                style={[
                  styles.cutoffFill,
                  index > 0 && styles.cutoffFillOld,
                  { width: `${(row.rank / max) * 100}%` },
                ]}
              />
              {yourRank ? (
                <View style={[styles.cutoffYou, { left: `${(yourRank / max) * 100}%` }]} />
              ) : null}
            </View>
            <Text style={styles.cutoffValue}>{formatRank(row.rank)}</Text>
          </View>
        ))}
        {yourRank ? (
          <View style={styles.cutoffKey}>
            <View style={styles.cutoffKeyDot} />
            <Text style={styles.cutoffNote}>
              {(() => {
                const cleared = rows.filter((row) => yourRank <= row.rank).length;
                if (cleared === rows.length) {
                  return `Your rank ${formatRank(yourRank)} would have cleared ${rows.length === 1 ? 'that year' : `all ${rows.length === 3 ? 'three' : rows.length} years`}.`;
                }
                if (cleared === 0) return `Your rank ${formatRank(yourRank)} would not have cleared any of these years.`;
                return `Your rank ${formatRank(yourRank)} would have cleared ${cleared} of these ${rows.length} years.`;
              })()}
            </Text>
          </View>
        ) : null}
      </Card>
    </View>
  );
}

function Reason({ icon, color, text }) {
  return (
    <View style={styles.reason}>
      <Ionicons name={icon} size={16} color={color} style={styles.reasonIcon} />
      <Text style={styles.reasonText}>{text}</Text>
    </View>
  );
}

/** What a course without closing ranks admits on, from its latest cutoff. */
function admissionLine(admission, category) {
  if (!admission) return null;
  const latest = (table) => {
    const bucket = table?.[Object.keys(table).sort().pop()];
    if (!bucket) return null;
    const listed = bucket[category] ? category : 'GENERAL';
    return bucket[listed] ? { value: bucket[listed], listed } : null;
  };
  const score = latest(admission.cutoffScore);
  if (admission.channel === 'EXAM_SCORE') {
    return score
      ? `Admits on your CUET score: the last list closed at ${score.value} of ${admission.scoreMax} (${categoryName(score.listed)}). `
      : 'Admits on your CUET score. ';
  }
  const merit = latest(admission.cutoffPercent12);
  if (admission.channel === 'MERIT_12') {
    return merit
      ? `Admits on a class 12 merit list: the last one closed at ${merit.value}% (${categoryName(merit.listed)}). `
      : 'Admits on a class 12 merit list. ';
  }
  return admission.channel === 'DIRECT' ? 'Direct admission on class 12 marks. ' : null;
}

export default function CollegeDetailScreen({ route, navigation }) {
  const { collegeId, programId, result: matchedResult } = route.params || {};
  const bottomPadding = useBottomPadding();
  const user = useAuth((state) => state.user);
  const shortlist = useShortlist();

  const [college, setCollege] = useState(null);
  const [similar, setSimilar] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [chosenId, setChosenId] = useState(programId);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    collegesApi
      .detail(collegeId)
      .then((data) => active && setCollege(data))
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [collegeId, attempt]);

  // Opened from Explore there is no course yet, so start on the first one.
  const program =
    college?.programs?.find((item) => item.programId === chosenId) || college?.programs?.[0];
  const shownId = program?.programId;

  useEffect(() => {
    if (!shownId) return undefined;
    let active = true;
    setSimilar([]);
    recommendations
      .similar(shownId, 5)
      .then((data) => active && setSimilar(data.neighbours || []))
      .catch(() => {
        /* similar colleges are a nice-to-have, not worth an error banner */
      });
    return () => {
      active = false;
    };
  }, [shownId]);

  if (loading) return <Loading label="Loading college..." />;
  if (error || !college) {
    return (
      <EmptyState
        title="Could not load this college"
        message={error || 'Not found.'}
        actionLabel="Try again"
        onAction={() => setAttempt((count) => count + 1)}
      />
    );
  }

  // The match belongs to one course. Another course here was not scored.
  const result = matchedResult?.programId === shownId ? matchedResult : null;
  const saved = shortlist.savedIds.includes(shownId);
  const { category: ownCategory, pwd, domicileState } = user?.profile || {};
  const category = result?.categoryUsed || (pwd ? 'PWD' : ownCategory) || 'GENERAL';
  const homeQuota = domicileState && domicileState === college.state ? 'HS' : 'OS';
  const admission = admissionLine(program?.admission, category);
  const min12 = program?.admission?.min12Percent || college.min12Percent;
  const isPlaceholder = college.dataSource === 'synthetic-placeholder';
  // Fields that come from real student reviews (Kaggle dataset) for this college.
  const realFields = college.realFields || [];
  const hasReviews = realFields.includes('environment');
  const hasRealFee = realFields.includes('annual_fee_inr');
  const reviewRatings = college.reviews?.ratingsOutOf10;
  // A fee checked against a published 2025-26 document (data/official_fees.json).
  const feePublished = Boolean(program?.feeSource && program.feeSource.endsWith('-published'));
  const feeLine = feePublished
    ? `The fee is the published ${program.feeYear || ''} figure: ${program.feeBasis || 'see source'}. `
    : '';
  const reviewLine = hasReviews
    ? `${hasRealFee && !feePublished ? 'The fee and campus ratings' : 'Campus ratings'} come from student reviews (Kaggle college dataset). `
    : '';

  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, bottomPadding]}>
      <Slip>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.name}>{college.name}</Text>
            {program ? <Text style={styles.branch}>{program.branch}</Text> : null}
            <Text style={styles.place}>
              {college.city}, {college.state} {'·'} {college.type}
              {college.established ? ` · est.\u00A0${college.established}` : ''}
            </Text>
          </View>
          {result ? <MatchScore score={result.matchScore} status={result.rankStatus} size="lg" onDeep /> : null}
        </View>
        {result && headroomFor(result) ? (
          <>
            <SlipTear />
            <AdmissionHeadroom result={result} onDeep style={styles.headroom} />
          </>
        ) : null}
      </Slip>

      {college.programs?.length > 1 ? (
        <ChipRow style={styles.courses}>
          {college.programs.map((item) => (
            <Chip
              key={item.programId}
              label={item.branchShort || item.branchCode}
              small
              selected={item.programId === shownId}
              onPress={() => setChosenId(item.programId)}
            />
          ))}
        </ChipRow>
      ) : null}

      <Card style={styles.facts}>
        <KeyValue label="Fee per year" value={formatInr(program?.annualFeeInr)} />
        <KeyValue label="Hostel per year" value={formatInr(program?.hostelFeeInr)} />
        <KeyValue label="From home" value={formatKm(result?.distanceKm ?? college.distanceKm)} />
        <KeyValue label="Seats" value={program?.seats ?? '--'} />
        <KeyValue label="NIRF" value={college.accreditation?.nirfRank ? `#${college.accreditation.nirfRank}` : '--'} />
        <KeyValue label="NAAC" value={college.accreditation?.naacGrade || '--'} />
      </Card>

      {isPlaceholder && (hasReviews || feePublished) ? (
        <Notice tone="info" title="Partly real data">
          {`${feeLine}${reviewLine}Cutoffs, seats and placement figures are still generated `
            + 'for development, so verify them on the official counselling and institute websites.'}
        </Notice>
      ) : null}
      {isPlaceholder && !hasReviews && !feePublished ? (
        <Notice tone="warning" title="Placeholder data">
          The numbers on this page are generated for development. Verify cutoffs, fees and
          placement figures on the official counselling and institute websites.
        </Notice>
      ) : null}

      {result ? (
        <View>
          <SectionHeader
            title="Why this ranked here"
            subtitle="Each bar is one factor in the match, 0 to 100, with the weight you gave it"
          />
          <Card>
            <FactorBars factors={result.factors} weights={user?.weights} />
            {result.why?.map((reason) => (
              <Reason key={reason} icon="checkmark" color={colors.success} text={reason} />
            ))}
            {result.tradeoff ? (
              <Reason icon="remove" color={colors.warning} text={result.tradeoff} />
            ) : null}
          </Card>
        </View>
      ) : null}

      <CutoffHistory
        closingRanks={program?.closingRanks}
        category={category}
        quota={result?.quota || homeQuota}
        yourRank={result?.yourRank}
      />

      <SectionHeader title="Placements" subtitle={college.placement?.metricsContext} />
      <Card>
        <View style={styles.statGrid}>
          <KeyValue label="Placed" value={college.placement?.placementPercent ? `${college.placement.placementPercent}%` : '--'} />
          <KeyValue label="Median" value={formatLpa(college.placement?.medianPackageLpa)} />
          <KeyValue label="Average" value={formatLpa(college.placement?.avgPackageLpa)} />
          <KeyValue label="Highest" value={formatLpa(college.placement?.highestPackageLpa)} />
        </View>
        {college.placement?.topRecruiters?.length ? (
          <Text style={styles.recruiters}>
            Recruiters: {college.placement.topRecruiters.join(', ')}
          </Text>
        ) : null}
      </Card>

      <SectionHeader
        title="Campus environment"
        subtitle={hasReviews ? 'From student reviews, out of 5' : 'Generated estimate, out of 5'}
      />
      <Card>
        {Object.entries(ENVIRONMENT_LABELS).map(([key, label]) => {
          const value = college.environment?.[key];
          if (value === undefined || value === null) return null;
          return (
            <View key={key} style={styles.envRow}>
              <Text style={styles.envLabel}>{label}</Text>
              <View style={styles.envTrack}>
                <View
                  style={[
                    styles.envFill,
                    { width: `${(value / 5) * 100}%` },
                    value < 4 && styles.envFillSoft,
                  ]}
                />
              </View>
              <Text style={styles.envValue}>{value.toFixed(1)}</Text>
            </View>
          );
        })}
        {reviewRatings?.overall != null ? (
          <Text style={styles.recruiters}>
            {`Student review ratings out of 10: overall ${reviewRatings.overall}`}
            {reviewRatings.academic != null ? ` · academic ${reviewRatings.academic}` : ''}
            {reviewRatings.placement != null ? ` · placement ${reviewRatings.placement}` : ''}
          </Text>
        ) : null}
      </Card>

      {admission || min12?.general ? (
        <Notice tone="info" title="How admission works" style={styles.afterCard}>
          {`${admission || ''}${
            min12?.general
              ? `Needs at least ${min12.general}% in class 12 (${min12.reserved}% for ${college.stream === 'Medical' ? 'OBC/SC/ST/PwD' : 'SC/ST/PwD'}). ${min12.subjectNote || ''}`
              : ''
          }`}
        </Notice>
      ) : null}

      <SectionHeader title="Where it is" />
      <CampusMap location={college.location} title={college.shortName || college.name} />

      {similar.length ? (
        <View>
          <SectionHeader
            title="Similar colleges"
            subtitle="Nearest neighbours on competitiveness, fees, placements and environment"
          />
          {similar.map((neighbour) => (
            <Card
              key={neighbour.programId}
              style={styles.similarCard}
              onPress={() =>
                navigation.push('CollegeDetail', {
                  collegeId: neighbour.collegeId,
                  programId: neighbour.programId,
                })
              }
            >
              <View style={styles.similarRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.similarName}>{neighbour.shortName || neighbour.name}</Text>
                  <Text style={styles.similarMeta}>
                    {neighbour.branchShort || neighbour.branchCode} {'·'} {neighbour.city} {'·'} {formatInr(neighbour.annualFeeInr)}
                  </Text>
                </View>
                <Badge label={`${neighbour.similarity}% alike`} fg={colors.info} bg={colors.infoBg} />
              </View>
            </Card>
          ))}
        </View>
      ) : null}

      {program ? (
        <Button
          title={saved ? 'Remove from shortlist' : 'Save to shortlist'}
          variant={saved ? 'secondary' : 'primary'}
          onPress={() =>
            shortlist
              .toggle(program.programId, { matchScore: result?.matchScore })
              .catch((err) => Alert.alert('Could not update your shortlist', err.message))
          }
          style={{ marginTop: spacing.lg }}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.xxl },

  header: { flexDirection: 'row', alignItems: 'flex-start' },
  headerText: { flex: 1, paddingRight: spacing.md },
  name: { fontSize: 24, fontFamily: fonts.display, lineHeight: 28, letterSpacing: -0.3, color: colors.onDeep },
  place: { ...typography.caption, color: colors.onDeepMuted, marginTop: spacing.sm },
  branch: { fontSize: 16, lineHeight: 22, fontFamily: fonts.medium, color: colors.onDeep, marginTop: spacing.sm },

  headroom: { marginTop: 0 },
  courses: { marginBottom: spacing.md },

  facts: { marginBottom: spacing.md, flexDirection: 'row', flexWrap: 'wrap', paddingBottom: spacing.xs },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap' },

  reason: { flexDirection: 'row', alignItems: 'flex-start', marginTop: spacing.sm },
  reasonIcon: { marginTop: 2, marginRight: spacing.sm },
  reasonText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text },

  cutoffRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
  cutoffYear: { ...typography.caption, width: 42, fontFamily: fonts.semibold, color: colors.text },
  cutoffTrack: {
    flex: 1,
    height: 10,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
  },
  cutoffFill: { height: 10, backgroundColor: colors.primary, borderRadius: radius.pill },
  cutoffFillOld: { backgroundColor: colors.primaryBorder },
  cutoffYou: {
    position: 'absolute',
    top: -2,
    width: 14,
    height: 14,
    marginLeft: -7,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.surface,
    backgroundColor: colors.marigold,
  },
  cutoffKey: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm },
  cutoffKeyDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.marigold, marginRight: spacing.sm },
  cutoffValue: { ...typography.caption, width: 72, textAlign: 'right', color: colors.text, fontFamily: fonts.semibold },
  cutoffNote: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.textMuted },

  recruiters: { ...typography.caption, marginTop: spacing.sm, lineHeight: 18 },
  afterCard: { marginTop: spacing.md },

  envRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm },
  envLabel: { ...typography.caption, width: 142, marginRight: spacing.sm },
  envTrack: {
    flex: 1,
    height: 8,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  envFill: { height: 8, backgroundColor: colors.primary, borderRadius: radius.pill },
  envFillSoft: { backgroundColor: colors.primaryBorder },
  envValue: { ...typography.caption, width: 30, textAlign: 'right', fontFamily: fonts.semibold, color: colors.text },

  mapWrap: {
    height: 180,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  map: { flex: 1 },
  mapFallback: { alignItems: 'center' },
  mapFallbackText: { ...typography.caption },

  similarCard: { marginBottom: spacing.sm, paddingVertical: spacing.md },
  similarRow: { flexDirection: 'row', alignItems: 'center' },
  similarName: { fontSize: 16, fontFamily: fonts.semibold, color: colors.text },
  similarMeta: { ...typography.caption, marginTop: 2 },
});
