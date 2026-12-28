import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import trayHtml from '../hairline/trayHtml';
import { colors } from '../theme';

/**
 * The Welcome screen's one figure: a tray of course cards that answers the
 * finger. On iOS and Android it runs in a WebView; on web it is an iframe.
 */
let WebView = null;
if (Platform.OS !== 'web') {
  // eslint-disable-next-line global-require
  WebView = require('react-native-webview').WebView;
}

/** The figure's own colours, swapped for the ones that read on the slip. */
const onDeepHtml = trayHtml
  .replace(/#FEFDFA/g, colors.deep) // plate
  .replace(/#007948/g, colors.marigold) // courses the rank reaches
  .replace(/#26342F/g, colors.onDeep) // edges
  .replace(/#4F5F58/g, colors.onDeepMuted)
  .replace(/#C9CEC3/g, '#3F7560')
  .replace(/#0C1C16/g, colors.onDeep); // the count

export default function HairlineTray({ height = 220, label }) {
  return (
    <View
      style={[styles.plate, { height }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
    >
      {Platform.OS === 'web' ? (
        React.createElement('iframe', {
          srcDoc: onDeepHtml,
          title: label,
          style: { border: 0, width: '100%', height: '100%', background: colors.deep },
        })
      ) : (
        <WebView
          source={{ html: onDeepHtml }}
          originWhitelist={['*']}
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          javaScriptEnabled
          style={styles.web}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  plate: { overflow: 'hidden', backgroundColor: colors.deep },
  web: { flex: 1, backgroundColor: colors.deep },
});
