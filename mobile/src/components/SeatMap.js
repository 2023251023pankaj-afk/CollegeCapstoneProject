import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors } from '../theme';

/**
 * Every course that was checked, one seat each, with the ones the student can
 * enter lit. It is drawn from the real counts, so the picture is the statistic:
 * a wider course list or a better rank visibly lights more of it.
 */
function SeatMap({ total, open }) {
  return (
    <View
      style={styles.map}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${open} of ${total} courses are open to you`}
    >
      {Array.from({ length: total }, (_, index) => (
        <View key={index} style={index < open ? styles.open : styles.seat} />
      ))}
    </View>
  );
}

export default memo(SeatMap);

const seat = { width: 5, height: 5, borderRadius: 1.5 };

const styles = StyleSheet.create({
  map: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  seat: { ...seat, backgroundColor: colors.deepSeat },
  open: { ...seat, backgroundColor: colors.marigold },
});
