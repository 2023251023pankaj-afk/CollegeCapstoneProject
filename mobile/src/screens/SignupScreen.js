import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';
import { Text } from '../components/Typography';

import { Button, Field, Notice } from '../components/ui';
import { colors, spacing, typography } from '../theme';
import { useAuth } from '../store/useAuth';

export default function SignupScreen({ navigation }) {
  const signUp = useAuth((state) => state.signUp);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  function validate() {
    if (!name.trim()) return 'Enter your name.';
    if (!email.trim()) return 'Enter your email address.';
    if (password.length < 8) return 'Use a password of at least 8 characters.';
    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      return 'Your password needs at least one letter and one digit.';
    }
    if (password !== confirm) return 'The two passwords do not match.';
    return null;
  }

  async function handleSignUp() {
    const problem = validate();
    setError(problem);
    if (problem) return;

    setBusy(true);
    try {
      await signUp(name, email, password);
      // The root navigator switches to onboarding on its own once the account
      // exists, so there is nothing to navigate to here.
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Create your account</Text>
        <Text style={styles.subtitle}>
          Next come your marks, rank and preferences, about two minutes in all.
        </Text>

        {error ? <Notice tone="danger">{error}</Notice> : null}

        <Field label="Name" value={name} onChangeText={setName} placeholder="Your full name" />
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
          placeholder="Create a password"
          hint="At least 8 characters"
          secureTextEntry
          autoCapitalize="none"
          hint="Needs at least one letter and one digit."
        />
        <Field
          label="Confirm password"
          value={confirm}
          onChangeText={setConfirm}
          placeholder="Re-enter your password"
          secureTextEntry
          autoCapitalize="none"
        />

        <Button title="Create account" onPress={handleSignUp} loading={busy} />
        <Button
          title="I already have an account"
          variant="ghost"
          onPress={() => navigation.navigate('Login')}
          style={{ marginTop: spacing.sm }}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, paddingBottom: spacing.xxl },
  title: { ...typography.display, marginTop: spacing.md },
  subtitle: { ...typography.bodyMuted, marginTop: spacing.xs, marginBottom: spacing.xl, lineHeight: 21 },
});
