import React, { forwardRef } from 'react';
import { Text as RNText, TextInput as RNTextInput } from 'react-native';

import { colors, fonts } from '../theme';

/**
 * Text and TextInput with the app's body face as the default, so a screen
 * never falls back to the system font by accident. A style that names its own
 * fontFamily (a title, a figure) still wins, because it comes last.
 */
export const Text = forwardRef(function Text({ style, ...props }, ref) {
  return <RNText ref={ref} style={[BASE, style]} {...props} />;
});

export const TextInput = forwardRef(function TextInput({ style, ...props }, ref) {
  return <RNTextInput ref={ref} style={[BASE, style]} {...props} />;
});

const BASE = { fontFamily: fonts.regular, color: colors.text };
