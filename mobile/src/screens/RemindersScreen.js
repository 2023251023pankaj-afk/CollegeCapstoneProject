import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Typography';

import { Badge, Button, Card, Chip, EmptyState, Loading, Notice } from '../components/ui';
import { EXAMS } from '../config';
import { reminders as remindersApi } from '../api/endpoints';
import { colors, spacing, typography, fonts } from '../theme';

/**
 * Counselling dates, with a local notification a day before each one.
 *
 * These are *local* notifications scheduled on the device - no push service, no
 * Firebase project, nothing to configure. Upgrading to real push later means
 * swapping this one function for an Expo push token registration.
 */
async function scheduleReminder(event) {
  // eslint-disable-next-line global-require
  const Notifications = require('expo-notifications');

  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Notification permission was not granted.');
  }

  const eventDate = new Date(`${event.date}T09:00:00`);
  const remindAt = new Date(eventDate.getTime() - 24 * 60 * 60 * 1000);
  if (remindAt.getTime() <= Date.now()) {
    throw new Error('That date has already passed, so there is nothing to remind you about.');
  }

  const content = {
    title: event.title,
    body: `${event.authority} · tomorrow. Check the official portal for the exact time.`,
  };
  const seconds = Math.max(60, Math.floor((remindAt.getTime() - Date.now()) / 1000));

  // The accepted shape of `trigger` changed between Expo SDK versions, so try
  // the modern form first and fall back rather than crashing on an older one.
  const attempts = [
    { type: 'date', date: remindAt },
    { date: remindAt },
    { type: 'timeInterval', seconds, repeats: false },
    { seconds },
  ];

  let lastError = null;
  for (const trigger of attempts) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return await Notifications.scheduleNotificationAsync({ content, trigger });
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('Could not schedule the reminder.');
}

export default function RemindersScreen() {
  const [events, setEvents] = useState([]);
  const [disclaimer, setDisclaimer] = useState(null);
  const [seasonNote, setSeasonNote] = useState(null);
  const [exam, setExam] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [scheduled, setScheduled] = useState([]);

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
  }, [exam]);

  async function handleRemind(event) {
    try {
      await scheduleReminder(event);
      setScheduled((prev) => [...prev, event.eventId]);
      Alert.alert('Reminder set', `You will be notified the day before ${event.title}.`);
    } catch (err) {
      Alert.alert('Could not set the reminder', err.message);
    }
  }

  if (loading && events.length === 0) return <Loading label="Loading counselling dates..." />;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Counselling calendar</Text>
      <Text style={styles.subtitle}>
        Set a reminder and the app will notify you the day before.
      </Text>

      {error ? <Notice tone="danger">{error}</Notice> : null}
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

      {events.length === 0 ? (
        <EmptyState title="No dates listed" message="Try a different exam filter." />
      ) : (
        events.map((event) => {
          const isPast = event.isPast ?? new Date(`${event.date}T23:59:59`) < new Date();
          const isScheduled = scheduled.includes(event.eventId);
          return (
            <Card key={event.eventId} style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.eventTitle}>{event.title}</Text>
                  <Text style={styles.eventMeta}>
                    {event.authority} {'·'} {event.exam?.replace('_', ' ')}
                  </Text>
                </View>
                <Badge
                  label={isPast ? `${event.date} · past` : event.date}
                  fg={isPast ? colors.textMuted : colors.primary}
                  bg={isPast ? colors.surfaceMuted : colors.primaryLight}
                />
              </View>

              <Button
                title={isScheduled ? 'Reminder set' : isPast ? 'Date has passed' : 'Remind me'}
                variant={isScheduled ? 'secondary' : 'ghost'}
                disabled={isPast || isScheduled}
                onPress={() => handleRemind(event)}
                style={styles.button}
              />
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
  eventTitle: { fontSize: 16, fontFamily: fonts.semibold, color: colors.text, lineHeight: 20 },
  eventMeta: { ...typography.caption, marginTop: 2 },
  button: { marginTop: spacing.md, alignSelf: 'flex-start', paddingHorizontal: 0 },
});
