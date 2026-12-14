import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Typography';

import { Button, Card, Chip, EmptyState, Notice, SearchField, SkeletonList } from '../components/ui';
import { colleges as collegesApi } from '../api/endpoints';
import { colors, formatInr, formatKm, formatLpa, spacing, typography, fonts } from '../theme';

const SORTS = [
  { key: 'rank', label: 'By ranking' },
  { key: 'fee', label: 'By fee' },
  { key: 'placement', label: 'By placement' },
  { key: 'name', label: 'A to Z' },
];

export default function ExploreScreen({ navigation }) {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(null);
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
  const [error, setError] = useState(null);

  useEffect(() => {
    collegesApi
      .filters()
      .then(setFilters)
      .catch(() => setFilters(null));
  }, []);

  const load = useCallback(
    async (nextPage = 1) => {
      if (nextPage === 1) setLoading(true);
      else setLoadingMore(true);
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
        setItems((prev) => (nextPage === 1 ? data.items : [...prev, ...data.items]));
        setPage(data.page);
        setTotalPages(data.totalPages);
        setTotal(data.total);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [search, state, type, stream, branch, sort]
  );

  // Debounced so a search does not fire a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => load(1), 350);
    return () => clearTimeout(timer);
  }, [load]);

  const activeFilterCount = [state, type, stream, branch].filter(Boolean).length;

  if (loading && items.length === 0 && !error) {
    return (
      <View style={[styles.container, styles.content]}>
        <SkeletonList count={4} />
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      data={items}
      keyExtractor={(item) => item.collegeId}
      onEndReachedThreshold={0.4}
      onEndReached={() => {
        if (!loadingMore && page < totalPages) load(page + 1);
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
                    label={option.code}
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

          {/* Sorting is a segmented row with a state dot, so it no longer looks
              like the filter chips above it. */}
          <View style={styles.segs}>
            {SORTS.map((option) => {
              const on = sort === option.key;
              return (
                <Pressable
                  key={option.key}
                  onPress={() => setSort(option.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={[styles.seg, on && styles.segOn]}
                >
                  {on ? <View style={styles.segDot} /> : null}
                  <Text style={[styles.segText, on && styles.segTextOn]}>{option.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Text style={styles.count}>{total} colleges</Text>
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
            {item.programs?.length ? (
              <Text style={styles.stat}>
                from{' '}
                <Text style={styles.statStrong}>
                  {formatInr(Math.min(...item.programs.map((p) => p.annualFeeInr || Infinity)))}
                </Text>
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
        !loading ? (
          <EmptyState
            title="No colleges matched"
            message="Try a different search term or clear the filters."
          />
        ) : null
      }
      ListFooterComponent={
        loadingMore ? (
          <Text style={styles.footer}>Loading more...</Text>
        ) : page >= totalPages && items.length ? (
          <Text style={styles.footer}>That is all {total} of them.</Text>
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
  filterButton: { flex: 1, marginRight: spacing.sm },
  filterCard: { marginBottom: spacing.md },
  filterLabel: { ...typography.label, marginBottom: spacing.sm, marginTop: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  count: { ...typography.caption, marginBottom: spacing.md },
  card: { marginBottom: spacing.md },
  meta: { ...typography.caption, marginTop: 2 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.sm },
  stat: { fontSize: 12, color: colors.textMuted, marginRight: spacing.md, marginTop: 2 },
  statStrong: { color: colors.text, fontFamily: fonts.semibold, fontVariant: ['tabular-nums'] },
  name: { fontSize: 14, fontFamily: fonts.semibold, color: colors.text, lineHeight: 19 },
  segs: { flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.xs },
  seg: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginRight: 8,
    marginBottom: 8,
  },
  segOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  segDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.white, marginRight: 8 },
  segText: { fontSize: 13, fontFamily: fonts.semibold, color: colors.textMuted },
  segTextOn: { color: colors.white },
  footer: { ...typography.caption, textAlign: 'center', paddingVertical: spacing.lg },
});
