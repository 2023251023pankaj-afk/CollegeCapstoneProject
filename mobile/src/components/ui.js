import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from './Typography';
import { Ionicons } from '@expo/vector-icons';
import { useHeaderHeight } from '@react-navigation/elements';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius, shadow, spacing, typography, fonts } from '../theme';

/** Shared primitives. Every screen builds from these so spacing stays even. */

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  icon,
  style,
}) {
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPress={isDisabled ? undefined : onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'primary' && styles.buttonPrimary,
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'ghost' && styles.buttonGhost,
        variant === 'danger' && styles.buttonDanger,
        isDisabled && styles.buttonDisabled,
        pressed && !isDisabled && styles.buttonPressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? colors.white : colors.text} />
      ) : (
        <View style={styles.buttonInner}>
          {icon ? (
            <Ionicons
              name={icon}
              size={18}
              color={variant === 'primary' ? colors.white : variant === 'danger' ? colors.danger : variant === 'ghost' ? colors.primary : colors.text}
              style={styles.buttonIcon}
            />
          ) : null}
          <Text
            style={[
              styles.buttonText,
              variant === 'primary' && styles.buttonTextPrimary,
              variant === 'secondary' && styles.buttonTextSecondary,
              variant === 'ghost' && styles.buttonTextGhost,
              variant === 'danger' && styles.buttonTextDanger,
              isDisabled && variant !== 'primary' && styles.buttonTextDisabled,
            ]}
          >
            {title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function Card({ children, style, onPress }) {
  const content = <View style={[styles.card, style]}>{children}</View>;
  if (!onPress) return content;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => pressed && styles.cardPressed}>
      {content}
    </Pressable>
  );
}

/**
 * A titled white card wrapping one group of fields.
 *
 * Grouping is what stops a long form reading as one undifferentiated column of
 * inputs: each card is one question the student is being asked.
 */
export function FormSection({ title, subtitle, icon, children, style }) {
  return (
    <View style={[styles.formSection, style]}>
      {title ? (
        <View style={styles.formSectionHeader}>
          {icon ? (
            <View style={styles.formSectionIcon}>
              <Ionicons name={icon} size={18} color={colors.textMuted} />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Text style={styles.formSectionTitle}>{title}</Text>
            {subtitle ? <Text style={styles.formSectionSubtitle}>{subtitle}</Text> : null}
          </View>
        </View>
      ) : null}
      {children}
    </View>
  );
}

/**
 * A screen with a form on it, kept clear of the iOS keyboard. The padding is
 * measured from the top of the form, so a header above it has to be counted in,
 * or the keyboard covers the button at the bottom.
 */
export function FormScreen({ children }) {
  const headerHeight = useHeaderHeight();
  return (
    <KeyboardAvoidingView
      style={styles.formScreen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={headerHeight}
    >
      {children}
    </KeyboardAvoidingView>
  );
}

/**
 * The bar holding a screen's main button. It keeps clear of the home indicator,
 * and of Android's navigation buttons, which are drawn on top of the app.
 */
export function Footer({ children }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.footer, { paddingBottom: Math.max(spacing.xl, bottom + spacing.sm) }]}>
      {children}
    </View>
  );
}

/** The same clearance for a screen that scrolls all the way to the bottom edge. */
export function useBottomPadding() {
  return { paddingBottom: useSafeAreaInsets().bottom + spacing.xxl };
}

/** A wrapping row of chips, with the gaps handled here rather than per screen. */
export function ChipRow({ children, style }) {
  return <View style={[styles.chipRow, style]}>{children}</View>;
}

export function Chip({ label, selected, onPress, small = false }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        small && styles.chipSmall,
        selected && styles.chipSelected,
        pressed && styles.chipPressed,
      ]}
    >
      <Text
        style={[styles.chipText, small && styles.chipTextSmall, selected && styles.chipTextSelected]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Badge({ label, fg = colors.textMuted, bg = colors.surfaceMuted, style }) {
  return (
    <View style={[styles.badge, { backgroundColor: bg }, style]}>
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

/**
 * A labelled text field.
 *
 * Two deliberate rules, both from the same finding: people mistake grey
 * placeholder text for a value that is already filled in, and the hint
 * disappears at the exact moment they start typing and might need it.
 *
 *   1. `placeholder` is a prompt ("Enter your rank"), never a sample value
 *      ("12000"). A prompt cannot be mistaken for data.
 *   2. Anything the student must still be able to read while typing - an
 *      example, a rule, a unit - goes in `hint`, which sits under the field
 *      and never disappears.
 *
 * `prefix`/`suffix` render units inside the border, so a number field can say
 * what it wants without spending words on it.
 */
export function Field({
  label,
  hint,
  error,
  value,
  onChangeText,
  placeholder,
  keyboardType = 'default',
  secureTextEntry = false,
  autoCapitalize = 'sentences',
  multiline = false,
  editable = true,
  prefix,
  suffix,
}) {
  const [focused, setFocused] = useState(false);
  const inputRef = useRef(null);
  const adorned = Boolean(prefix || suffix);
  // A field with something in it looks different from an empty one, so a
  // half-finished form is legible at a glance.
  const filled = value !== undefined && value !== null && String(value).length > 0;

  const input = (
    <TextInput
      ref={inputRef}
      accessibilityLabel={label}
      style={[
        adorned ? styles.inputBare : styles.input,
        multiline && styles.inputMultiline,
        !adorned && filled && styles.inputFilled,
        !adorned && focused && styles.inputFocused,
        !adorned && !!error && styles.inputError,
        !adorned && !editable && styles.inputDisabled,
      ]}
      value={value === undefined || value === null ? '' : String(value)}
      onChangeText={onChangeText}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      placeholder={placeholder}
      placeholderTextColor={colors.textLight}
      keyboardType={keyboardType}
      secureTextEntry={secureTextEntry}
      autoCapitalize={autoCapitalize}
      autoCorrect={false}
      multiline={multiline}
      editable={editable}
    />
  );

  return (
    <View style={styles.field}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}

      {adorned ? (
        <Pressable
          accessible={false}
          onPress={() => inputRef.current?.focus()}
          style={[
            styles.inputWrap,
            filled && styles.inputFilled,
            focused && styles.inputFocused,
            !!error && styles.inputError,
            !editable && styles.inputDisabled,
          ]}
        >
          {prefix ? <Text pointerEvents="none" style={styles.adornment}>{prefix}</Text> : null}
          {input}
          {suffix ? <Text pointerEvents="none" style={styles.adornment}>{suffix}</Text> : null}
        </Pressable>
      ) : (
        input
      )}

      {error ? (
        <Text style={styles.fieldError}>{error}</Text>
      ) : hint ? (
        <Text style={styles.fieldHint}>{hint}</Text>
      ) : null}
    </View>
  );
}

/** A search bar: icon, no label, and a clear button once there is something to clear. */
export function SearchField({ value, onChangeText, placeholder = 'Search', style }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.searchWrap, focused && styles.searchWrapFocused, style]}>
      <Ionicons name="search" size={18} color={colors.textMuted} />
      <TextInput
        style={styles.searchInput}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        placeholderTextColor={colors.textLight}
        autoCorrect={false}
        returnKeyType="search"
      />
      {value ? (
        <Pressable onPress={() => onChangeText('')} hitSlop={10} accessibilityLabel="Clear search">
          <Ionicons name="close-circle" size={18} color={colors.textLight} />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Placeholder cards shown while results load.
 *
 * A centred spinner tells the student nothing about what is coming; a list
 * shaped like the answer makes the wait feel shorter and stops the screen
 * jumping when the real cards arrive.
 */
export function SkeletonList({ count = 3 }) {
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <View accessibilityLabel="Loading results">
      {Array.from({ length: count }).map((_, index) => (
        <Animated.View key={index} style={[styles.skeletonCard, { opacity: pulse }]}>
          <View style={styles.skeletonRow}>
            <View style={styles.skeletonLines}>
              <View style={[styles.bar, { width: '70%', height: 15 }]} />
              <View style={[styles.bar, { width: '45%' }]} />
              <View style={[styles.bar, { width: '55%' }]} />
            </View>
            <View style={styles.skeletonScore} />
          </View>
          <View style={styles.skeletonStats}>
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={styles.skeletonStat}>
                <View style={[styles.bar, { width: '80%', height: 8 }]} />
                <View style={[styles.bar, { width: '60%', height: 12 }]} />
              </View>
            ))}
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

/**
 * A tap-to-open bottom sheet standing in for a native `<select>` - built from
 * core RN (Modal + FlatList), so it looks the same on both platforms and needs
 * no picker package. Good for a list too long to lay out as chips, like the
 * home-state field.
 */
export function Select({
  label,
  hint,
  value,
  placeholder = 'Select',
  options,
  onChange,
  searchable = false,
  clearable = false,
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filtered =
    searchable && query.trim()
      ? options.filter((option) => option.toLowerCase().includes(query.trim().toLowerCase()))
      : options;

  function choose(option) {
    onChange(option);
    setOpen(false);
    setQuery('');
  }

  return (
    <View style={styles.field}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: value || placeholder }}
        accessibilityState={{ disabled }}
        disabled={disabled}
        style={({ pressed }) => [
          styles.select,
          value && styles.selectFilled,
          disabled && styles.selectDisabled,
          pressed && !disabled && styles.selectPressed,
        ]}
        onPress={() => setOpen(true)}
      >
        <Text
          style={[
            styles.selectText,
            !value && styles.selectPlaceholder,
            disabled && styles.selectTextDisabled,
          ]}
          numberOfLines={1}
        >
          {value || placeholder}
        </Text>
        <View style={[styles.selectChevron, disabled && styles.selectChevronDisabled]}>
          <Ionicons name="chevron-down" size={18} color={disabled ? colors.textLight : colors.textMuted} />
        </View>
      </Pressable>
      {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}

      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView
          style={styles.modalRoot}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{label || 'Select'}</Text>
              <Pressable
                onPress={() => setOpen(false)}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={styles.modalClose}
              >
                <Ionicons name="close" size={18} color={colors.textMuted} />
              </Pressable>
            </View>

            {searchable ? (
              <View style={styles.modalSearchWrap}>
                <Ionicons name="search" size={16} color={colors.textLight} />
                <TextInput
                  style={styles.modalSearch}
                  placeholder="Search"
                  placeholderTextColor={colors.textLight}
                  value={query}
                  onChangeText={setQuery}
                  autoCorrect={false}
                  autoCapitalize="words"
                />
              </View>
            ) : null}

            <FlatList
              data={filtered}
              keyExtractor={(item) => item}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              ListHeaderComponent={
                clearable && value ? (
                  <Pressable style={styles.modalOption} onPress={() => choose(null)}>
                    <Text style={[styles.modalOptionText, styles.modalOptionClear]}>
                      Clear selection
                    </Text>
                  </Pressable>
                ) : null
              }
              renderItem={({ item }) => {
                const selected = item === value;
                return (
                  <Pressable
                    style={({ pressed }) => [
                      styles.modalOption,
                      selected && styles.modalOptionSelected,
                      pressed && styles.modalOptionPressed,
                    ]}
                    onPress={() => choose(item)}
                    accessibilityRole="button"
                    accessibilityLabel={item}
                    accessibilityState={{ selected }}
                  >
                    <Text
                      style={[styles.modalOptionText, selected && styles.modalOptionTextSelected]}
                    >
                      {item}
                    </Text>
                    {selected ? (
                      <Ionicons name="checkmark" size={18} color={colors.primary} />
                    ) : null}
                  </Pressable>
                );
              }}
              ListEmptyComponent={<Text style={styles.modalEmpty}>No matches</Text>}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

export function SectionHeader({ title, subtitle, action }) {
  return (
    <View style={styles.sectionHeader}>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
      </View>
      {action}
    </View>
  );
}

const NOTICE_TONES = {
  info: { bg: colors.infoBg, fg: colors.info, line: colors.border, icon: 'information-circle-outline' },
  warning: { bg: colors.warningBg, fg: colors.warning, line: '#EBD7B4', icon: 'alert-circle-outline' },
  danger: { bg: colors.dangerBg, fg: colors.danger, line: '#F0CCC6', icon: 'close-circle-outline' },
  success: { bg: colors.successBg, fg: colors.success, line: '#C5E2D1', icon: 'checkmark-circle-outline' },
};

export function Notice({ tone = 'info', title, style, children }) {
  const palette = NOTICE_TONES[tone] || NOTICE_TONES.info;
  return (
    <View style={[styles.notice, { backgroundColor: palette.bg, borderColor: palette.line }, style]}>
      <Ionicons name={palette.icon} size={17} color={palette.fg} style={styles.noticeIcon} />
      <View style={styles.noticeContent}>
        {title ? <Text style={[styles.noticeTitle, { color: palette.fg }]}>{title}</Text> : null}
        {React.Children.toArray(children).every(
          (child) => typeof child === 'string' || typeof child === 'number'
        ) ? (
          <Text style={[styles.noticeBody, { color: palette.fg }]}>
            {React.Children.toArray(children).join('')}
          </Text>
        ) : (
          children
        )}
      </View>
    </View>
  );
}

export function Loading({ label = 'Loading' }) {
  return (
    <View style={styles.centered}>
      <ActivityIndicator size="large" color={colors.textMuted} />
      <Text style={styles.centeredText}>{label}</Text>
    </View>
  );
}

export function EmptyState({ title, message, actionLabel, onAction, icon = 'search' }) {
  return (
    <View style={styles.centered}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={24} color={colors.textMuted} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {message ? <Text style={styles.emptyMessage}>{message}</Text> : null}
      {actionLabel ? (
        <Button
          title={actionLabel}
          onPress={onAction}
          style={{ marginTop: spacing.xl }}
        />
      ) : null}
    </View>
  );
}

export function KeyValue({ label, value, style }) {
  return (
    <View style={[styles.keyValue, style]}>
      <Text style={styles.keyValueLabel}>{label}</Text>
      <Text style={[styles.keyValueValue, /\d/.test(String(value ?? '')) && styles.keyValueFigure]}>
        {value ?? '--'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // Buttons: 48 tall, 10 radius. The primary is the one green fill; the
  // secondary is a clear surface with a hairline rim; nothing glows.
  button: {
    minHeight: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  buttonInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  buttonIcon: { marginRight: spacing.sm },
  buttonPrimary: { backgroundColor: colors.primary, borderColor: colors.primaryDark },
  buttonSecondary: { backgroundColor: colors.surface, borderColor: colors.borderStrong },
  buttonGhost: { backgroundColor: 'transparent', minHeight: 40, paddingHorizontal: spacing.md },
  buttonDanger: { backgroundColor: 'transparent', borderColor: colors.borderStrong },
  buttonDisabled: { opacity: 0.45 },
  buttonPressed: { transform: [{ translateY: 1 }], opacity: 0.88 },
  buttonText: { fontSize: 16, fontFamily: fonts.medium },
  buttonTextPrimary: { color: colors.white },
  buttonTextSecondary: { color: colors.text },
  buttonTextGhost: { color: colors.primary },
  buttonTextDanger: { color: colors.danger },
  buttonTextDisabled: { color: colors.textMuted },

  // Cards: a raised paper sheet with a hairline, 14 radius, 16 padding.
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  cardPressed: { backgroundColor: colors.surfaceSunken },

  formSection: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
  },
  formSectionHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: spacing.md },
  formSectionIcon: { width: 20, alignItems: 'flex-start', marginRight: spacing.sm, marginTop: 1 },
  formSectionTitle: { fontSize: 16, lineHeight: 22, fontFamily: fonts.semibold, color: colors.text },
  formSectionSubtitle: { fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 2 },

  formScreen: { flex: 1, backgroundColor: colors.background },
  footer: {
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: -spacing.sm },

  // Choices are keys: a rim, mint when chosen. Selection never relies on
  // colour alone: the rim thickens and the label weight steps up.
  chip: {
    paddingHorizontal: spacing.md,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    marginRight: spacing.sm,
    marginBottom: spacing.sm,
  },
  chipSmall: { paddingHorizontal: spacing.md, minHeight: 36 },
  chipSelected: { backgroundColor: colors.primaryLight, borderColor: colors.primary, borderWidth: 1.5 },
  chipPressed: { backgroundColor: colors.surfaceMuted },
  chipText: { fontSize: 14, fontFamily: fonts.medium, color: colors.text },
  chipTextSmall: { fontSize: 13 },
  chipTextSelected: { color: colors.primaryDark, fontFamily: fonts.semibold },

  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  badgeText: { fontSize: 12, lineHeight: 16, fontFamily: fonts.medium },

  field: { marginBottom: spacing.lg },
  fieldLabel: { ...typography.label, color: colors.text, marginBottom: spacing.sm },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
    minHeight: 48,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    backgroundColor: colors.surface,
  },
  inputBare: {
    flex: 1,
    minHeight: 46,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    fontSize: 16,
    color: colors.text,
  },
  adornment: { fontSize: 16, fontFamily: fonts.mono, color: colors.textMuted },
  // pointerEvents on the unit label is set inline; see Field.
  inputMultiline: { minHeight: 96, textAlignVertical: 'top' },
  inputFocused: { borderColor: colors.primary, borderWidth: 2 },
  inputError: { borderColor: colors.danger, backgroundColor: colors.dangerBg },
  inputDisabled: { backgroundColor: colors.surfaceMuted, color: colors.textMuted },
  inputFilled: { borderColor: colors.borderStrong },
  fieldHint: { ...typography.caption, marginTop: spacing.xs },
  fieldError: { ...typography.caption, color: colors.danger, marginTop: spacing.xs, fontFamily: fonts.medium },

  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 48,
  },
  searchWrapFocused: { borderColor: colors.primary },
  searchInput: {
    flex: 1,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    fontSize: 16,
    color: colors.text,
  },

  skeletonCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  skeletonRow: { flexDirection: 'row', alignItems: 'flex-start' },
  skeletonLines: { flex: 1, paddingRight: spacing.lg },
  skeletonScore: {
    width: 64,
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  skeletonStats: {
    flexDirection: 'row',
    marginTop: spacing.lg,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  skeletonStat: { flex: 1, paddingRight: spacing.sm },
  bar: {
    height: 12,
    borderRadius: 4,
    backgroundColor: colors.surfaceMuted,
    marginBottom: spacing.sm,
  },

  select: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingLeft: spacing.md,
    paddingRight: spacing.md,
    minHeight: 48,
    backgroundColor: colors.surface,
  },
  selectFilled: { borderColor: colors.borderStrong },
  selectPressed: { backgroundColor: colors.surfaceSunken },
  selectDisabled: { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
  selectTextDisabled: { color: colors.textLight },
  selectChevronDisabled: {},
  selectText: { fontSize: 16, color: colors.text, flex: 1, marginRight: spacing.sm },
  selectPlaceholder: { color: colors.textLight },
  selectChevron: { alignItems: 'center', justifyContent: 'center' },

  modalRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    maxHeight: '78%',
    paddingTop: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xxl,
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
    alignSelf: 'center',
    marginBottom: spacing.lg,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
  modalTitle: { ...typography.heading, flex: 1 },
  modalClose: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  modalSearch: {
    flex: 1,
    paddingVertical: spacing.md,
    paddingLeft: spacing.sm,
    fontSize: 16,
    color: colors.text,
  },
  modalOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingHorizontal: spacing.md,
    marginHorizontal: -spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalOptionSelected: { backgroundColor: colors.primaryLight },
  modalOptionPressed: { backgroundColor: colors.surfaceMuted },
  modalOptionText: { fontSize: 16, color: colors.text },
  modalOptionTextSelected: { color: colors.primaryDark, fontFamily: fonts.semibold },
  modalOptionClear: { color: colors.danger, fontFamily: fonts.medium },
  modalEmpty: { ...typography.bodyMuted, textAlign: 'center', paddingVertical: spacing.xxl },

  // A section label sits closer to its own content than to the section above.
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
    marginTop: spacing.xxl,
  },
  sectionTitle: { fontSize: 20, lineHeight: 26, fontFamily: fonts.displayMedium, color: colors.text },
  sectionSubtitle: { fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 2 },

  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: radius.md,
    borderWidth: 1,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  noticeIcon: { marginRight: spacing.sm, marginTop: 1 },
  noticeContent: { flex: 1 },
  noticeTitle: { fontSize: 14, lineHeight: 20, fontFamily: fonts.semibold, marginBottom: 2 },
  noticeBody: { fontSize: 14, lineHeight: 20 },

  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
    backgroundColor: colors.background,
  },
  centeredText: { ...typography.bodyMuted, marginTop: spacing.lg },
  emptyIcon: { marginBottom: spacing.md },
  emptyTitle: { ...typography.heading, textAlign: 'center' },
  emptyMessage: {
    ...typography.bodyMuted,
    textAlign: 'center',
    marginTop: spacing.sm,
  },

  keyValue: { flex: 1, minWidth: 96, marginBottom: spacing.md },
  keyValueLabel: { ...typography.caption, fontSize: 12, lineHeight: 16, color: colors.textLight },
  keyValueValue: { fontSize: 16, lineHeight: 22, fontFamily: fonts.medium, color: colors.text, marginTop: 2 },
  keyValueFigure: { fontFamily: fonts.semibold, fontVariant: ['tabular-nums'] },
});
