import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Counselling reminders: one notification, the day before each date.
 *
 * These are *local* notifications scheduled on the device - no push service, no
 * Firebase project, nothing to configure. Upgrading to real push later means
 * swapping `scheduleReminder` for an Expo push token registration.
 *
 * Each notification carries its event's id, so the device itself remembers what
 * is scheduled and the reminders screen can ask it.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const CHANNEL = 'counselling';

/** Loaded on demand, so a build without the native module only loses reminders. */
function loadNotifications() {
  // eslint-disable-next-line global-require
  const Notifications = require('expo-notifications');
  // Without a handler, a reminder that falls due while the app is open is dropped.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
  return Notifications;
}

/** Called once at start-up, so reminders show while the app is open too. */
export function prepareReminders() {
  // Expo Go on Android prints a red error about push the moment this loads.
  if (Platform.OS === 'android' && Constants.executionEnvironment === 'storeClient') return;
  try {
    loadNotifications();
  } catch {
    /* no notifications in this build */
  }
}

export async function scheduledReminderIds() {
  try {
    const all = await loadNotifications().getAllScheduledNotificationsAsync();
    return all.map((notification) => notification.identifier);
  } catch {
    return [];
  }
}

export async function scheduleReminder(event) {
  const Notifications = loadNotifications();

  // Android 13 only shows its permission prompt once a channel exists.
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Counselling dates',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Notifications are off for this app. Turn them on in your phone settings.');
  }

  const remindAt = new Date(new Date(`${event.date}T09:00:00`).getTime() - DAY_MS);
  if (remindAt.getTime() <= Date.now()) {
    throw new Error('This is less than a day away, so it is too late for a day-before reminder.');
  }

  await Notifications.scheduleNotificationAsync({
    identifier: event.eventId,
    content: {
      title: event.title,
      body: `${event.authority} · tomorrow. Check the official portal for the exact time.`,
    },
    trigger: { type: 'date', date: remindAt, channelId: CHANNEL },
  });
}

export function cancelReminder(eventId) {
  return loadNotifications().cancelScheduledNotificationAsync(eventId);
}
