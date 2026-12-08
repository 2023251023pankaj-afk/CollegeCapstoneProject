import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, statusColors } from '../theme';

const SIZES = {
  md: { size: 56, stroke: 5, font: 17, unit: 9 },
  lg: { size: 72, stroke: 6, font: 22, unit: 11 },
};

/**
 * The headline match percentage, drawn as a ring.
 *
 * The number is 100 * (1 - weighted distance to the student's ideal course), so
 * it is a real percentage: 0 would be worst-possible on every factor the
 * student cares about. The ring is stroked in the admission-status colour
 * (Safe green, Match indigo, Reach amber, Open blue) and the status word sits
 * directly underneath it.
 *
 * Built from plain Views (two clipped half-rings rotated into place), so it
 * needs no SVG dependency.
 */
export default function MatchScore({ score, status, size = 'md', showStatus = true }) {
  const value = Math.max(0, Math.min(100, Number(score) || 0));
  const dims = SIZES[size] || SIZES.md;
  const tone = statusColors[status] || null;
  const ringColor = tone ? tone.fg : colors.primary;

  return (
    <View style={styles.container} accessibilityLabel={`${Math.round(value)} percent match${status ? `, ${status}` : ''}`}>
      <Ring value={value} {...dims} color={ringColor} track={colors.border} />
      {showStatus && status ? (
        <View style={[styles.pill, { backgroundColor: tone ? tone.bg : colors.surfaceMuted }]}>
          <Text style={[styles.pillText, { color: tone ? tone.fg : colors.textMuted }]}>{status}</Text>
        </View>
      ) : null}
    </View>
  );
}

function Ring({ value, size, stroke, font, unit, color, track }) {
  const half = size / 2;
  const deg = (value / 100) * 360;
  const right = Math.min(deg, 180);
  const left = Math.max(deg - 180, 0);
  const ring = { width: size, height: size, borderRadius: half, borderWidth: stroke };

  return (
    <View style={{ width: size, height: size }}>
      <View style={[ring, { position: 'absolute', borderColor: track }]} />

      {/* 0-180 degrees: the left half of a ring, rotated into the right window */}
      <View style={[styles.window, { left: half, width: half, height: size }]}>
        <View
          style={{
            position: 'absolute', left: -half, top: 0, width: size, height: size,
            transform: [{ rotate: `${right}deg` }],
          }}
        >
          <View style={{ width: half, height: size, overflow: 'hidden' }}>
            <View style={[ring, { borderColor: color }]} />
          </View>
        </View>
      </View>

      {/* 180-360 degrees: the right half of a ring, rotated into the left window */}
      {left > 0 ? (
        <View style={[styles.window, { left: 0, width: half, height: size }]}>
          <View
            style={{
              position: 'absolute', left: 0, top: 0, width: size, height: size,
              transform: [{ rotate: `${left}deg` }],
            }}
          >
            <View style={{ position: 'absolute', left: half, width: half, height: size, overflow: 'hidden' }}>
              <View style={[ring, { borderColor: color, marginLeft: -half }]} />
            </View>
          </View>
        </View>
      ) : null}

      <View style={styles.center}>
        <Text style={[styles.value, { fontSize: font }]}>
          {Math.round(value)}
          <Text style={[styles.unit, { fontSize: unit }]}>%</Text>
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center' },
  window: { position: 'absolute', top: 0, overflow: 'hidden' },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  value: { fontWeight: '800', color: colors.text, letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  unit: { fontWeight: '700', color: colors.textLight },
  pill: { marginTop: 6, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  pillText: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase' },
});
