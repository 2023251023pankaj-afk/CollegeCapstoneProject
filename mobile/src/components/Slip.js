import React from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '../theme';

/**
 * The deep green panel that carries the one fact a screen is about, shaped like
 * a seat-allotment slip. One per screen at most: it is the only place with a
 * strong field of colour, and a second one would cancel the first.
 */
export default function Slip({ children, style }) {
  return <View style={[styles.slip, style]}>{children}</View>;
}

/** The tear line: a hairline with a notch cut into each edge of the slip. */
export function SlipTear() {
  return (
    <View style={styles.tear}>
      <View style={[styles.notch, styles.notchLeft]} />
      <View style={styles.tearLine} />
      <View style={[styles.notch, styles.notchRight]} />
    </View>
  );
}

const NOTCH = 16;

const styles = StyleSheet.create({
  slip: {
    backgroundColor: colors.deep,
    borderRadius: radius.xl,
    padding: spacing.xl,
    marginBottom: spacing.lg,
    overflow: 'hidden',
  },
  tear: {
    height: NOTCH,
    justifyContent: 'center',
    marginHorizontal: -spacing.xl,
    marginVertical: spacing.md,
  },
  tearLine: { height: 1, backgroundColor: colors.deepLine, marginHorizontal: spacing.xl },
  notch: {
    position: 'absolute',
    top: 0,
    width: NOTCH,
    height: NOTCH,
    borderRadius: NOTCH / 2,
    backgroundColor: colors.background,
  },
  notchLeft: { left: -NOTCH / 2 },
  notchRight: { right: -NOTCH / 2 },
});
