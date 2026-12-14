import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Typography';

import AdmissionHeadroom from '../components/AdmissionHeadroom';
import FactorBars from '../components/FactorBars';
import MatchScore from '../components/MatchScore';
import { Badge, Button, Card, EmptyState, KeyValue, Loading, Notice, SectionHeader } from '../components/ui';
import { colleges as collegesApi, recommendations } from '../api/endpoints';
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

/**
 * The map is loaded defensively: react-native-maps needs native code, and if a
 * build does not have it the rest of this screen should still work rather than
 * taking the whole app down with a red screen.
 */
function CampusMap({ location, title }) {
  const [Maps, setMaps] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    try {
      // eslint-disable-next-line global-require
      setMaps(require('react-native-maps'));
    } catch {
      setFailed(true);
    }
  }, []);

  if (!location?.lat) return null;

  if (failed || !Maps) {
    return (
      <Card style={styles.mapFallback}>
        <Text style={styles.mapFallbackText}>
          {title} is at {location.lat.toFixed(4)}, {location.lon.toFixed(4)}
        </Text>
      </Card>
    );
  }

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
const QUOTA_NAMES = { HS: 'home-state', OS: 'other-state', AI: 'all-India' };

function CutoffHistory({ closingRanks, category, quota, yourRank }) {
  const rows = useMemo(() => {
    if (!closingRanks) return [];
    return Object.keys(closingRanks)
      .sort()
      .reverse()
      .map((year) => {
        const byQuota = closingRanks[year] || {};
        const bucket = byQuota[quota] || byQuota.AI || Object.values(byQuota)[0] || {};
        return { year, rank: bucket[category] ?? bucket.GENERAL ?? null };
      })
      .filter((row) => row.rank !== null);
  }, [closingRanks, category, quota]);

  if (rows.length === 0) return null;
  const max = Math.max(...rows.map((row) => row.rank));

  return (
    <View>
      <SectionHeader
        title="Closing rank history"
        subtitle={`${category} category${quota ? ` · ${QUOTA_NAMES[quota] || quota} quota` : ''} · a shorter bar is a tougher cutoff`}
      />
      <Card>
        {rows.map((row) => (
          <View key={row.year} style={styles.cutoffRow}>
            <Text style={styles.cutoffYear}>{row.year}</Text>
            <View style={styles.cutoffTrack}>
              <View style={[styles.cutoffFill, { width: `${(row.rank / max) * 100}%` }]} />
            </View>
            <Text style={styles.cutoffValue}>{formatRank(row.rank)}</Text>
          </View>
        ))}
        {yourRank ? (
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
        ) : null}
      </Card>
    </View>
  );
}

export default function CollegeDetailScreen({ route, navigation }) {
  const { collegeId, programId, result } = route.params || {};
  const user = useAuth((state) => state.user);
  const shortlist = useShortlist();

  const [college, setCollege] = useState(null);
  const [similar, setSimilar] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await collegesApi.detail(collegeId);
        if (active) setCollege(data);
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    })();

    if (programId) {
      recommendations
        .similar(programId, 5)
        .then((data) => active && setSimilar(data.neighbours || []))
        .catch(() => {
          /* similar colleges are a nice-to-have, not worth an error banner */
        });
    }

    return () => {
      active = false;
    };
  }, [collegeId, programId]);

  if (loading) return <Loading label="Loading college..." />;
  if (error || !college) {
    return <EmptyState title="Could not load this college" message={error || 'Not found.'} />;
  }

  const program =
    college.programs?.find((item) => item.programId === programId) || college.programs?.[0];
  const saved = shortlist.savedIds.includes(program?.programId);
  const category = result?.categoryUsed || user?.profile?.category || 'GENERAL';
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
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.name}>{college.name}</Text>
          <Text style={styles.place}>
            {college.city}, {college.state} {'·'} {college.type}
            {college.established ? ` · est. ${college.established}` : ''}
          </Text>
          {program ? <Text style={styles.branch}>{program.branch}</Text> : null}
        </View>
        {result ? <MatchScore score={result.matchScore} status={result.rankStatus} size="lg" /> : null}
      </View>

      {result ? <AdmissionHeadroom result={result} style={styles.headroom} /> : null}

      {isPlaceholder && (hasReviews || feePublished) ? (
        <Notice tone="info" title="Partly real data">
          {`${feeLine}${reviewLine}Cutoffs, seats and placement figures are still generated `
            + 'for development, so verify them on the official counselling and institute websites.'}
        </Notice>
      ) : null}
      {isPlaceholder && !hasReviews ? (
        <Notice tone="warning" title="Placeholder data">
          The numbers on this page are generated for development. Verify cutoffs, fees and
          placement figures on the official counselling and institute websites.
        </Notice>
      ) : null}

      <View style={styles.statGrid}>
        <KeyValue label="Fee per year" value={formatInr(program?.annualFeeInr)} />
        <KeyValue label="Hostel per year" value={formatInr(program?.hostelFeeInr)} />
        <KeyValue label="From home" value={formatKm(result?.distanceKm ?? college.distanceKm)} />
        <KeyValue label="Seats" value={program?.seats ?? '--'} />
        <KeyValue label="NIRF" value={college.accreditation?.nirfRank ? `#${college.accreditation.nirfRank}` : '--'} />
        <KeyValue label="NAAC" value={college.accreditation?.naacGrade || '--'} />
      </View>

      {result ? (
        <View>
          <SectionHeader
            title="Why this ranked here"
            subtitle="Each bar is one factor in the match, 0 to 100, with the weight you gave it"
          />
          <Card>
            <FactorBars factors={result.factors} weights={user?.weights} />
            {result.why?.map((reason) => (
              <Text key={reason} style={styles.whyText}>
                {'✓'} {reason}
              </Text>
            ))}
            {result.tradeoff ? (
              <Text style={styles.tradeoffText}>
                {'•'} {result.tradeoff}
              </Text>
            ) : null}
          </Card>
        </View>
      ) : null}

      <CutoffHistory
        closingRanks={program?.closingRanks}
        category={category}
        quota={result?.quota}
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

      {college.min12Percent?.general ? (
        <Notice tone="info" title="Eligibility">
          {`Needs ${college.min12Percent.general}% in class 12 (${college.min12Percent.reserved}% for SC/ST/PwD). ${college.min12Percent.subjectNote || ''}`}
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
                    {neighbour.branchCode} {'·'} {neighbour.city} {'·'} {formatInr(neighbour.annualFeeInr)}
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
              .catch(() => {})
          }
          style={{ marginTop: spacing.lg }}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },

  header: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: spacing.md },
  headerText: { flex: 1, paddingRight: spacing.md },
  name: { fontSize: 20, fontFamily: fonts.display, lineHeight: 26, color: colors.text },
  place: { ...typography.caption, marginTop: spacing.xs },
  branch: { fontSize: 16, lineHeight: 22, fontFamily: fonts.medium, color: colors.text, marginTop: spacing.xs },

  headroom: { marginTop: 0, marginBottom: spacing.lg },

  statGrid: { flexDirection: 'row', flexWrap: 'wrap' },

  whyText: { fontSize: 13, color: colors.success, lineHeight: 19, marginTop: spacing.xs },
  tradeoffText: { fontSize: 13, color: colors.warning, lineHeight: 19, marginTop: spacing.xs },

  cutoffRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm },
  cutoffYear: { ...typography.caption, width: 42, fontFamily: fonts.semibold, color: colors.text },
  cutoffTrack: {
    flex: 1,
    height: 10,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  cutoffFill: { height: 10, backgroundColor: colors.primary, borderRadius: radius.pill },
  cutoffValue: { ...typography.caption, width: 72, textAlign: 'right', color: colors.text, fontFamily: fonts.semibold },
  cutoffNote: { fontSize: 12, color: colors.textMuted, marginTop: spacing.xs },

  recruiters: { ...typography.caption, marginTop: spacing.sm, lineHeight: 18 },

  envRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm },
  envLabel: { ...typography.caption, width: 140 },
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
