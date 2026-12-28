import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Text } from '../components/Typography';

import { Button, Card, Chip, EmptyState, Notice, SearchField, SkeletonList } from '../components/ui';
import { colleges as collegesApi } from '../api/endpoints';
import { colors, radius, shadow, formatInr, formatKm, formatLpa, spacing, typography, fonts } from '../theme';

const SORTS = [
  { key: 'rank', label: 'Ranking' },
  { key: 'fee', label: 'Fee' },
  { key: 'placement', label: 'Placement' },
  { key: 'name', label: 'A to Z' },
];

/** The cheapest course's yearly fee, or null when no course has one listed. */
function lowestFee(programs = []) {
  const fees = programs.map((program) => program.annualFeeInr).filter((fee) => fee > 0);
  return fees.length ? Math.min(...fees) : null;
}

export default function ExploreScreen({ navigation }) {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(null);
  const [filtersFailed, setFiltersFailed] = useState(false);
  const [state, setState] = useState(null);
  const [type, setType] = useState(null);
  const [stream, setStream] = useState(null);
  const [branch, setBranch] = useState(null);
  const [sort, setSort] = useState('rank');
  const [showFilters, setShowFilters] = useState(false);

  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const latestRequest = useRef(0);

  const loadFilters = useCallback(() => {
    setFiltersFailed(false);
    collegesApi
      .filters()
      .then(setFilters)
      .catch(() => setFiltersFailed(true));
  }, []);

  useEffect(loadFilters, [loadFilters]);

  const load = useCallback(
    async (nextPage = 1) => {
      // Answers can arrive out of order. Only the newest request is shown, or
      // the results for "de" could replace the ones for "delhi".
      latestRequest.current += 1;
      const thisRequest = latestRequest.current;
      setLoading(nextPage === 1);
      setLoadingMore(nextPage > 1);
      setError(null);

      try {
        const data = await collegesApi.list({
          search: search.trim() || undefined,
          state: state || undefined,
          type: type || undefined,
          stream: stream || undefined,
          branch: branch || undefined,
          sort,
          page: nextPage,
          limit: 20,
        });
        if (thisRequest !== latestRequest.current) return;
        setItems((prev) => (nextPage === 1 ? data.items : [...prev, ...data.items]));
        setPage(data.page);
        setTotalPages(data.totalPages);
        setTotal(data.total);
      } catch (err) {
        if (thisRequest !== latestRequest.current) return;
        // The colleges on screen belong to the previous search, so they go.
        if (nextPage === 1) setItems([]);
        setError(err.message);
      }
      setLoading(false);
      setLoadingMore(false);
      setRefreshing(false);
    },
    [search, state, type, stream, branch, sort]
  );

  // Debounced so a search does not fire a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => load(1), 350);
    return () => clearTimeout(timer);
  }, [load]);

  const activeFilterCount = [state, type, stream, branch].filter(Boolean).length;

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      data={items}
      keyExtractor={(item) => item.collegeId}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            load(1);
          }}
          tintColor={colors.primary}
        />
      }
      onEndReachedThreshold={0.4}
      onEndReached={() => {
        if (!loading && !loadingMore && !error && page < totalPages) load(page + 1);
      }}
      ListHeaderComponent={
        <View>
          <SearchField
            value={search}
            onChangeText={setSearch}
            placeholder="Search college, city or state"
          />

          <View style={styles.row}>
            <Button
              icon="options-outline"
              title={activeFilterCount ? `Filters (${activeFilterCount})` : 'Filters'}
              variant="secondary"
              onPress={() => setShowFilters((value) => !value)}
              style={styles.filterButton}
            />
            {activeFilterCount ? (
              <Button
                title="Clear"
                variant="ghost"
                onPress={() => {
                  setState(null);
                  setType(null);
                  setStream(null);
                  setBranch(null);
                }}
              />
            ) : null}
          </View>

          {showFilters && !filters ? (
            <View>
              <Notice tone={filtersFailed ? 'danger' : 'info'}>
                {filtersFailed ? 'The filters could not be loaded.' : 'Loading the filters...'}
              </Notice>
              {filtersFailed ? (
                <Button title="Try again" variant="ghost" onPress={loadFilters} />
              ) : null}
            </View>
          ) : null}

          {showFilters && filters ? (
            <Card style={styles.filterCard}>
              <Text style={styles.filterLabel}>Stream</Text>
              <View style={styles.chips}>
                {filters.streams?.map((option) => (
                  <Chip
                    key={option}
                    label={option}
                    small
                    selected={stream === option}
                    onPress={() => setStream(stream === option ? null : option)}
                  />
                ))}
              </View>

              <Text style={styles.filterLabel}>Type</Text>
              <View style={styles.chips}>
                {filters.types?.map((option) => (
                  <Chip
                    key={option}
                    label={option}
                    small
                    selected={type === option}
                    onPress={() => setType(type === option ? null : option)}
                  />
                ))}
              </View>

              <Text style={styles.filterLabel}>Course</Text>
              <View style={styles.chips}>
                {filters.branches?.map((option) => (
                  <Chip
                    key={option.code}
                    label={option.short || option.code}
                    small
                    selected={branch === option.code}
                    onPress={() => setBranch(branch === option.code ? null : option.code)}
                  />
                ))}
              </View>

              <Text style={styles.filterLabel}>State</Text>
              <View style={styles.chips}>
                {filters.states?.map((option) => (
                  <Chip
                    key={option}
                    label={option}
                    small
                    selected={state === option}
                    onPress={() => setState(state === option ? null : option)}
                  />
                ))}
              </View>
            </Card>
          ) : null}

          {/* Sorting is one segmented control, because exactly one is always on.
              That also keeps it apart from the filter chips above it. */}
          <View style={styles.segs}>
            {SORTS.map((option) => {
              const on = sort === option.key;
              return (
                <Pressable
                  key={option.key}
                  onPress={() => setSort(option.key)}
                  accessibilityRole="radio"
                  accessibilityLabel={`Sort by ${option.label}`}
                  accessibilityState={{ checked: on }}
                  style={[styles.seg, on && styles.segOn]}
                >
                  <Text style={[styles.segText, on && styles.segTextOn]}>{option.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {items.length ? (
            <Text style={styles.count}>
              {total} {total === 1 ? 'college' : 'colleges'}
            </Text>
          ) : null}
        </View>
      }
      renderItem={({ item }) => (
        <Card
          style={styles.card}
          onPress={() => navigation.navigate('CollegeDetail', { collegeId: item.collegeId })}
        >
          <Text style={styles.name} numberOfLines={2}>
            {item.shortName || item.name}
          </Text>
          <Text style={styles.meta}>
            {item.city}, {item.state} {'·'} {item.type}
            {item.accreditation?.nirfRank ? ` · NIRF #${item.accreditation.nirfRank}` : ''}
          </Text>
          <View style={styles.stats}>
            <Text style={styles.stat}>
              <Text style={styles.statStrong}>{item.programs?.length || 0}</Text> course
              {item.programs?.length === 1 ? '' : 's'}
            </Text>
            {lowestFee(item.programs) ? (
              <Text style={styles.stat}>
                from <Text style={styles.statStrong}>{formatInr(lowestFee(item.programs))}</Text>
              </Text>
            ) : null}
            {item.placement?.medianPackageLpa ? (
              <Text style={styles.stat}>
                median <Text style={styles.statStrong}>{formatLpa(item.placement.medianPackageLpa)}</Text>
              </Text>
            ) : null}
            {item.distanceKm !== null && item.distanceKm !== undefined ? (
              <Text style={styles.stat}>
                <Text style={styles.statStrong}>{formatKm(item.distanceKm)}</Text> away
              </Text>
            ) : null}
          </View>
        </Card>
      )}
      ListEmptyComponent={
        loading ? (
          <SkeletonList count={4} />
        ) : error ? (
          <EmptyState
            title="Could not load colleges"
            message={error}
            actionLabel="Try again"
            onAction={() => load(1)}
          />
        ) : (
          <EmptyState
            title="No colleges matched"
            message="Try a different search term or clear the filters."
          />
        )
      }
      ListFooterComponent={
        loadingMore ? (
          <Text style={styles.footer}>Loading more...</Text>
        ) : error && items.length ? (
          <View>
            <Notice tone="danger">{error}</Notice>
            <Button title="Load more" variant="secondary" onPress={() => load(page + 1)} />
          </View>
        ) : page >= totalPages && items.length ? (
          <Text style={styles.footer}>That is all of them.</Text>
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.xxl },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginVertical: spacing.sm },
  filterButton: { flex: 1 },
  filterCard: { marginBottom: spacing.md },
  filterLabel: { ...typography.label, marginBottom: spacing.sm, marginTop: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  count: { ...typography.caption, marginBottom: spacing.md },
  card: { marginBottom: spacing.md },
  meta: { ...typography.caption, marginTop: 2 },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  stat: { fontSize: 13, lineHeight: 18, color: colors.textMuted, marginRight: spacing.md, marginTop: 2 },
  statStrong: { color: colors.text, fontFamily: fonts.semibold, fontVariant: ['tabular-nums'] },
  name: { fontSize: 18, fontFamily: fonts.displayMedium, color: colors.text, lineHeight: 24 },
  segs: {
    flexDirection: 'row',
    padding: spacing.xs,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceMuted,
    marginBottom: spacing.lg,
  },
  seg: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    borderRadius: radius.md,
  },
  segOn: { backgroundColor: colors.surface, ...shadow.card },
  segText: { fontSize: 14, fontFamily: fonts.medium, color: colors.textMuted },
  segTextOn: { color: colors.primaryDark, fontFamily: fonts.semibold },
  footer: { ...typography.caption, textAlign: 'center', paddingVertical: spacing.lg },
});
