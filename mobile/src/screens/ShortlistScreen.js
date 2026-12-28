import React, { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Typography';

import { Ionicons } from '@expo/vector-icons';

import CollegeCard from '../components/CollegeCard';
import { Button, EmptyState, Loading, Notice } from '../components/ui';
import { colors, radius, spacing, typography, fonts } from '../theme';
import { useShortlist } from '../store/useShortlist';

export default function ShortlistScreen({ navigation }) {
  const { items, savedIds, loading, loaded, error, load, toggle } = useShortlist();
  const [picked, setPicked] = useState([]);
  // A course can leave the shortlist, here or on another screen, while picked.
  const selected = picked.filter((id) => savedIds.includes(id));

  useFocusEffect(
    useCallback(() => {
      load();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  function toggleSelected(programId) {
    if (selected.includes(programId)) setPicked(selected.filter((id) => id !== programId));
    else if (selected.length < 4) setPicked([...selected, programId]);
  }

  function remove(programId) {
    toggle(programId).catch((err) => Alert.alert('Could not update your shortlist', err.message));
  }

  if (items.length === 0) {
    if (error && !loading) {
      return (
        <EmptyState
          title="Could not load your shortlist"
          message={error}
          actionLabel="Try again"
          onAction={load}
        />
      );
    }
    if (!loaded) return <Loading label="Loading your shortlist..." />;
    return (
      <EmptyState
        title="Your shortlist is empty"
        message="Save colleges from your matches and they will collect here, so you can compare them side by side before counselling."
        actionLabel="See my matches"
        onAction={() => navigation.navigate('Recommend')}
      />
    );
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      data={items}
      keyExtractor={(item) => item.programId}
      ListHeaderComponent={
        <View>
          <Text style={styles.title}>
            {items.length} saved {items.length === 1 ? 'course' : 'courses'}
          </Text>
          <Text style={styles.subtitle}>Select 2 to 4 to compare them side by side</Text>
          {error ? <Notice tone="danger">{error}</Notice> : null}
        </View>
      }
      renderItem={({ item }) => {
        const isSelected = selected.includes(item.programId);
        const selectText = isSelected
          ? `Selected (${selected.indexOf(item.programId) + 1})`
          : 'Select to compare';
        if (item.stale) {
          return (
            <View>
              <Notice tone="warning" title={item.shortName || item.programId}>
                This course is no longer in the dataset - it may have been renamed or removed.
              </Notice>
              <Button
                title="Remove from shortlist"
                variant="ghost"
                onPress={() => remove(item.programId)}
              />
            </View>
          );
        }
        // The same card as the results list, in its saved state. The ring shows
        // the match score from when the course was saved; one saved from Explore
        // was never scored, so it has no ring.
        const result = {
          ...item,
          name: item.name || item.collegeId,
          branch: item.branch || item.programId,
          matchScore: item.matchScore ?? item.savedMatchScore,
        };
        return (
          <View style={[styles.cardWrap, isSelected && styles.cardWrapSelected]}>
            <CollegeCard
              result={result}
              showWhy={false}
              style={styles.card}
              bookmarked
              onToggleBookmark={() => remove(item.programId)}
              onPress={() =>
                navigation.navigate('CollegeDetail', {
                  collegeId: item.collegeId,
                  programId: item.programId,
                })
              }
              action={
                <Pressable
                  onPress={() => toggleSelected(item.programId)}
                  accessibilityRole="checkbox"
                  accessibilityLabel={selectText}
                  accessibilityState={{ checked: isSelected }}
                  style={({ pressed }) => [styles.select, pressed && { opacity: 0.7 }]}
                >
                  <Ionicons
                    name={isSelected ? 'checkbox' : 'square-outline'}
                    size={18}
                    color={isSelected ? colors.primary : colors.textLight}
                  />
                  <Text style={[styles.selectText, isSelected && styles.selectTextOn]}>
                    {selectText}
                  </Text>
                </Pressable>
              }
            />
          </View>
        );
      }}
      ListFooterComponent={
        selected.length >= 2 ? (
          <Button
            title={`Compare ${selected.length} courses`}
            onPress={() => {
              navigation.navigate('Compare', { programIds: selected });
              setPicked([]);
            }}
          />
        ) : (
          <Text style={styles.footerNote}>Select two or more courses to compare them.</Text>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.xxl },
  title: { ...typography.heading },
  subtitle: { fontSize: 14, lineHeight: 20, color: colors.textMuted, marginTop: 2, marginBottom: spacing.lg },
  cardWrap: { borderRadius: radius.xl + 2, borderWidth: 2, borderColor: 'transparent', marginBottom: spacing.md },
  cardWrapSelected: { borderColor: colors.primary },
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
  },
  card: { marginBottom: 0 },
  selectText: { fontSize: 14, fontFamily: fonts.semibold, color: colors.textMuted, marginLeft: 8 },
  selectTextOn: { color: colors.primary },
  footerNote: { ...typography.caption, textAlign: 'center', marginTop: spacing.sm },
});
