import React, { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Ionicons } from '@expo/vector-icons';

import CollegeCard from '../components/CollegeCard';
import { Button, EmptyState, Loading, Notice } from '../components/ui';
import { colors, radius, spacing, typography } from '../theme';
import { useShortlist } from '../store/useShortlist';

export default function ShortlistScreen({ navigation }) {
  const { items, loading, error, load, toggle } = useShortlist();
  const [selected, setSelected] = useState([]);

  useFocusEffect(
    useCallback(() => {
      load();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  function toggleSelected(programId) {
    setSelected((prev) => {
      if (prev.includes(programId)) return prev.filter((id) => id !== programId);
      if (prev.length >= 4) return prev;
      return [...prev, programId];
    });
  }

  if (loading && items.length === 0) return <Loading label="Loading your shortlist..." />;

  if (!loading && items.length === 0) {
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
          <Text style={styles.eyebrow}>Shortlist</Text>
          <Text style={styles.title}>
            {items.length} saved {items.length === 1 ? 'course' : 'courses'}
          </Text>
          <Text style={styles.subtitle}>Select 2 to 4 to compare them side by side.</Text>
          {error ? <Notice tone="danger">{error}</Notice> : null}
        </View>
      }
      renderItem={({ item }) => {
        const isSelected = selected.includes(item.programId);
        if (item.stale) {
          return (
            <Notice tone="warning" title={item.shortName || item.programId}>
              This course is no longer in the dataset - it may have been renamed or removed.
            </Notice>
          );
        }
        // The same card as the results list, in its saved state. The ring shows
        // the match score from when the course was saved.
        const result = {
          ...item,
          name: item.name || item.collegeId,
          branch: item.branch || item.programId,
          matchScore: item.matchScore ?? item.savedMatchScore ?? 0,
        };
        return (
          <View style={[styles.cardWrap, isSelected && styles.cardWrapSelected]}>
            <CollegeCard
              result={result}
              showWhy={false}
              bookmarked
              onToggleBookmark={() => toggle(item.programId).catch(() => {})}
              onPress={() =>
                navigation.navigate('CollegeDetail', {
                  collegeId: item.collegeId,
                  programId: item.programId,
                })
              }
            >
              <Pressable
                onPress={() => toggleSelected(item.programId)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isSelected }}
                style={({ pressed }) => [styles.select, pressed && { opacity: 0.7 }]}
              >
                <Ionicons
                  name={isSelected ? 'checkbox' : 'square-outline'}
                  size={18}
                  color={isSelected ? colors.primary : colors.textLight}
                />
                <Text style={[styles.selectText, isSelected && styles.selectTextOn]}>
                  {isSelected
                    ? `Selected for compare (${selected.indexOf(item.programId) + 1})`
                    : 'Select to compare'}
                </Text>
              </Pressable>
            </CollegeCard>
          </View>
        );
      }}
      ListFooterComponent={
        selected.length >= 2 ? (
          <Button
            title={`Compare ${selected.length} courses`}
            onPress={() => {
              navigation.navigate('Compare', { programIds: selected });
              setSelected([]);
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
  subtitle: { fontSize: 13.5, lineHeight: 20, color: colors.textMuted, marginTop: 7, marginBottom: spacing.lg },
  cardWrap: { borderRadius: radius.lg + 2, borderWidth: 2, borderColor: 'transparent', marginBottom: spacing.xs },
  cardWrapSelected: { borderColor: colors.primary },
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    marginTop: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  selectText: { fontSize: 13, fontWeight: '600', color: colors.textMuted, marginLeft: 7 },
  selectTextOn: { color: colors.primary },
  footerNote: { ...typography.caption, textAlign: 'center', marginTop: spacing.sm },
});
