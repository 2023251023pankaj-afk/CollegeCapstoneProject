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
          srcDoc: trayHtml,
          title: label,
          style: { border: 0, width: '100%', height: '100%', background: colors.surface },
        })
      ) : (
        <WebView
          source={{ html: trayHtml }}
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
  plate: { overflow: 'hidden', backgroundColor: colors.surface },
  web: { flex: 1, backgroundColor: colors.surface },
});
