import React, { useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '../components/Typography';
import { Ionicons } from '@expo/vector-icons';

import { Button, Field, FormScreen, Notice, useBottomPadding } from '../components/ui';
import { getBaseUrl, setBaseUrl } from '../api/client';
import { system } from '../api/endpoints';
import { colors, radius, spacing, typography, fonts } from '../theme';
import { useAuth } from '../store/useAuth';

export default function LoginScreen({ navigation }) {
  const signIn = useAuth((state) => state.signIn);
  const bottomPadding = useBottomPadding();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const [showServer, setShowServer] = useState(false);
  const [serverUrl, setServerUrl] = useState(getBaseUrl());
  const [serverStatus, setServerStatus] = useState(null);

  async function handleSignIn() {
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function testServer() {
    setServerStatus('checking');
    try {
      await setBaseUrl(serverUrl);
      const health = await system.health();
      setServerStatus(
        `API ok. Database: ${health.database}. Recommender: ${health.mlService?.status}.`
      );
    } catch (err) {
      setServerStatus(err.message);
    }
  }

  return (
    <FormScreen>
      <ScrollView contentContainerStyle={[styles.content, bottomPadding]} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <Image
            source={require('../../assets/mark-green.png')}
            style={styles.mark}
            resizeMode="contain"
            accessibilityLabel="FindYourCollege"
          />
          <Text style={styles.title}>Your shortlist and matches</Text>
          <Text style={styles.subtitle}>Sign in with the email you registered</Text>
        </View>

        <View style={styles.card}>
          {error ? <Notice tone="danger">{error}</Notice> : null}

          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            placeholder="Your password"
            secureTextEntry
            autoCapitalize="none"
          />

          <Button title="Sign in" onPress={handleSignIn} loading={busy} />
        </View>

        <View style={styles.altRow}>
          <Text style={styles.altText}>New here?</Text>
          <Pressable onPress={() => navigation.navigate('Signup')} hitSlop={8}>
            <Text style={styles.altLink}>Create an account</Text>
          </Pressable>
        </View>

        {/*
          Server settings are a development affordance, not something a student
          should ever need, so they stay collapsed behind a quiet link at the
          bottom rather than competing with the sign-in form.
        */}
        <Pressable
          onPress={() => setShowServer((value) => !value)}
          accessibilityRole="button"
          accessibilityLabel={showServer ? 'Hide server settings' : 'Server settings'}
          style={styles.serverToggle}
        >
          <Ionicons
            name={showServer ? 'chevron-up' : 'settings-outline'}
            size={13}
            color={colors.textLight}
          />
          <Text style={styles.serverToggleText}>
            {showServer ? 'Hide server settings' : 'Server settings'}
          </Text>
        </Pressable>

        {showServer ? (
          <View style={styles.serverPanel}>
            <Text style={styles.serverHelp}>
              On a real phone, localhost is the phone itself. Use your computer&apos;s LAN
              address, for example http://192.168.1.5:4000/api, with both on the same Wi-Fi.
            </Text>
            <Field
              label="API base URL"
              value={serverUrl}
              onChangeText={setServerUrl}
              autoCapitalize="none"
              placeholder="http://10.0.2.2:4000/api"
            />
            <Button title="Save and test connection" variant="secondary" onPress={testServer} />
            {serverStatus ? (
              <Text style={styles.serverStatus}>
                {serverStatus === 'checking' ? 'Checking...' : serverStatus}
              </Text>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingTop: spacing.xxl, paddingBottom: spacing.xxl },

  hero: { alignItems: 'center', marginBottom: spacing.xl },
  mark: { width: 60, height: 60, marginBottom: spacing.lg },
  title: { ...typography.title, textAlign: 'center' },
  subtitle: { ...typography.bodyMuted, marginTop: spacing.xs, textAlign: 'center' },

  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
  },

  altRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: spacing.xl,
  },
  altText: { ...typography.bodyMuted, fontSize: 14 },
  altLink: { fontSize: 14, fontFamily: fonts.semibold, color: colors.primary, marginLeft: 8 },

  serverToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xxl,
  },
  serverToggleText: { ...typography.caption, color: colors.textLight, marginLeft: 4 },
  serverPanel: {
    marginTop: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
  },
  serverHelp: { ...typography.caption, marginBottom: spacing.md },
  serverStatus: { ...typography.caption, marginTop: spacing.md, color: colors.text },
});
