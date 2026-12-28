import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Typography';

import { Badge, Button, Card, Chip, EmptyState, Loading, Notice, useBottomPadding } from '../components/ui';
import { EXAMS } from '../config';
import { reminders as remindersApi } from '../api/endpoints';
import { cancelReminder, scheduledReminderIds, scheduleReminder } from '../notifications';
import { colors, formatDate, spacing, typography, fonts } from '../theme';

const examLabel = (key) => EXAMS.find((exam) => exam.key === key)?.label || key;

export default function RemindersScreen() {
  const [events, setEvents] = useState([]);
  const [disclaimer, setDisclaimer] = useState(null);
  const [seasonNote, setSeasonNote] = useState(null);
  const [exam, setExam] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [scheduled, setScheduled] = useState([]);
  const [attempt, setAttempt] = useState(0);
  const bottomPadding = useBottomPadding();

  // The device keeps the reminders, so ask it which ones are already set.
  useEffect(() => {
    scheduledReminderIds().then(setScheduled);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    remindersApi
      .list({ exam: exam || undefined })
      .then((data) => {
        if (!active) return;
        setEvents(data.items || []);
        setDisclaimer(data.disclaimer);
        setSeasonNote(data.seasonNote || null);
        setError(null);
      })
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [exam, attempt]);

  async function handleRemind(event) {
    const isSet = scheduled.includes(event.eventId);
    try {
      if (isSet) await cancelReminder(event.eventId);
      else await scheduleReminder(event);
      setScheduled(await scheduledReminderIds());
      if (!isSet) {
        Alert.alert('Reminder set', `You will be notified the day before ${event.title}.`);
      }
    } catch (err) {
      Alert.alert(isSet ? 'Could not cancel the reminder' : 'Could not set the reminder', err.message);
    }
  }

  if (loading && events.length === 0) return <Loading label="Loading counselling dates..." />;

  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, bottomPadding]}>
      <Text style={styles.title}>Counselling calendar</Text>
      <Text style={styles.subtitle}>
        Set a reminder and the app will notify you the day before.
      </Text>

      {seasonNote ? <Notice tone="info">{seasonNote}</Notice> : null}
      {disclaimer ? <Notice tone="warning">{disclaimer}</Notice> : null}

      <View style={styles.chips}>
        <Chip label="All exams" small selected={!exam} onPress={() => setExam(null)} />
        {EXAMS.map((option) => (
          <Chip
            key={option.key}
            label={option.label}
            small
            selected={exam === option.key}
            onPress={() => setExam(exam === option.key ? null : option.key)}
          />
        ))}
      </View>

      {error ? (
        <EmptyState
          title="Could not load the dates"
          message={error}
          actionLabel="Try again"
          onAction={() => setAttempt((count) => count + 1)}
        />
      ) : events.length === 0 ? (
        <EmptyState title="No dates listed" message="Try a different exam filter." />
      ) : (
        events.map((event) => {
          const isPast = event.isPast ?? new Date(`${event.date}T23:59:59`) < new Date();
          const isScheduled = scheduled.includes(event.eventId);
          // "State CET · State CET" says nothing twice, so an exam that shares
          // its authority's name is left out.
          const exams = (event.exams || [event.exam])
            .filter(Boolean)
            .map(examLabel)
            .filter((name) => name !== event.authority);
          return (
            <Card key={event.eventId} style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.cardText}>
                  <Text style={styles.eventTitle}>{event.title}</Text>
                  <Text style={styles.eventMeta}>
                    {[event.authority, exams.join(', ')].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Badge
                  label={`${formatDate(event.date)}${isPast ? ' · past' : ''}`}
                  fg={isPast ? colors.textMuted : colors.primary}
                  bg={isPast ? colors.surfaceMuted : colors.primaryLight}
                />
              </View>

              {isPast ? null : (
                <Button
                  title={isScheduled ? 'Cancel reminder' : 'Remind me'}
                  variant={isScheduled ? 'secondary' : 'ghost'}
                  onPress={() => handleRemind(event)}
                  style={styles.button}
                />
              )}
            </Card>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  title: { ...typography.title, marginTop: spacing.sm },
  subtitle: { ...typography.bodyMuted, marginTop: spacing.xs, marginBottom: spacing.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: spacing.md },
  card: { marginBottom: spacing.md },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start' },
  cardText: { flex: 1, marginRight: spacing.md },
  eventTitle: { fontSize: 16, fontFamily: fonts.semibold, color: colors.text, lineHeight: 20 },
  eventMeta: { ...typography.caption, marginTop: 2 },
  button: { marginTop: spacing.md, alignSelf: 'flex-start', paddingHorizontal: 0 },
});
