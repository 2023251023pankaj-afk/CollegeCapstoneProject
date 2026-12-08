import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { colors, radius, shadow, spacing, typography } from '../theme';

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
        <ActivityIndicator color={variant === 'primary' ? colors.white : colors.primary} />
      ) : (
        <View style={styles.buttonInner}>
          {icon ? (
            <Ionicons
              name={icon}
              size={17}
              color={variant === 'primary' ? colors.white : colors.primary}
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
              <Ionicons name={icon} size={16} color={colors.primary} />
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
      <Ionicons name="search" size={18} color={focused ? colors.primary : colors.textLight} />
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
 * core RN (Modal + FlatList) rather than a picker package, since none of the
 * platform picker libraries are available to install here (see
 * ../stubs/README.md). Good for a list too long to lay out as chips, like the
 * 20+ states in the home-state field.
 */
export function Select({
  label,
  hint,
  value,
  placeholder = 'Select...',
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
          <Ionicons name="chevron-down" size={16} color={disabled ? colors.textLight : colors.primary} />
        </View>
      </Pressable>
      {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}

      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <View style={styles.modalRoot}>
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
                  >
                    <Text
                      style={[styles.modalOptionText, selected && styles.modalOptionTextSelected]}
                    >
                      {item}
                    </Text>
                    {selected ? (
                      <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
                    ) : null}
                  </Pressable>
                );
              }}
              ListEmptyComponent={<Text style={styles.modalEmpty}>No matches</Text>}
            />
          </View>
        </View>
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
  info: { bg: colors.infoBg, fg: colors.info, line: colors.primaryBorder, icon: 'information-circle-outline' },
  warning: { bg: colors.warningBg, fg: colors.warning, line: '#F3DFC4', icon: 'alert-circle-outline' },
  danger: { bg: colors.dangerBg, fg: colors.danger, line: '#F7C9D3', icon: 'close-circle-outline' },
  success: { bg: colors.successBg, fg: colors.success, line: '#C6E9DA', icon: 'checkmark-circle-outline' },
};

export function Notice({ tone = 'info', title, children }) {
  const palette = NOTICE_TONES[tone] || NOTICE_TONES.info;
  return (
    <View style={[styles.notice, { backgroundColor: palette.bg, borderColor: palette.line }]}>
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

export function Loading({ label = 'Loading...' }) {
  return (
    <View style={styles.centered}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={styles.centeredText}>{label}</Text>
    </View>
  );
}

export function EmptyState({ title, message, actionLabel, onAction, icon = 'search' }) {
  return (
    <View style={styles.centered}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={26} color={colors.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {message ? <Text style={styles.emptyMessage}>{message}</Text> : null}
      {actionLabel ? (
        <Button
          title={actionLabel}
          onPress={onAction}
          variant="secondary"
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
      <Text style={styles.keyValueValue}>{value ?? '--'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  buttonInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  buttonIcon: { marginRight: spacing.sm },
  buttonPrimary: { backgroundColor: colors.primary, ...shadow.accent },
  buttonSecondary: { backgroundColor: colors.primaryLight },
  buttonGhost: { backgroundColor: 'transparent' },
  buttonDanger: { backgroundColor: colors.dangerBg },
  buttonDisabled: { opacity: 0.45, shadowOpacity: 0, elevation: 0 },
  buttonPressed: { transform: [{ scale: 0.985 }], opacity: 0.92 },
  buttonText: { fontSize: 15.5, fontWeight: '700', letterSpacing: 0.1 },
  buttonTextPrimary: { color: colors.white },
  buttonTextSecondary: { color: colors.primary },
  buttonTextGhost: { color: colors.primary },
  buttonTextDanger: { color: colors.danger },

  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  cardPressed: { opacity: 0.9, transform: [{ scale: 0.995 }] },

  formSection: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg - 1,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
    ...shadow.card,
  },
  formSectionHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 13 },
  formSectionIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  formSectionTitle: { fontSize: 15, fontWeight: '700', letterSpacing: -0.3, color: colors.text },
  formSectionSubtitle: { fontSize: 11.5, lineHeight: 16, color: colors.textMuted, marginTop: 2 },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: -spacing.sm },

  chip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    marginRight: spacing.sm,
    marginBottom: spacing.sm,
  },
  chipSmall: { paddingHorizontal: spacing.md, paddingVertical: 7 },
  chipSelected: { backgroundColor: colors.primary, ...shadow.accent },
  chipPressed: { opacity: 0.75 },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.text },
  chipTextSmall: { fontSize: 13 },
  chipTextSelected: { color: colors.white, fontWeight: '700' },

  badge: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
  },
  badgeText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.4, textTransform: 'uppercase' },

  field: { marginBottom: spacing.lg },
  fieldLabel: { ...typography.label, marginBottom: spacing.sm },
  input: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: 16,
    fontWeight: '500',
    color: colors.text,
    backgroundColor: colors.surfaceSunken,
    minHeight: 52,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    minHeight: 52,
    backgroundColor: colors.surfaceSunken,
  },
  inputBare: {
    flex: 1,
    minHeight: 48,
    paddingVertical: spacing.sm,
    fontSize: 16,
    fontWeight: '500',
    color: colors.text,
  },
  adornment: { fontSize: 15, fontWeight: '700', color: colors.textMuted },
  // pointerEvents on the unit label is set inline; see Field.
  inputMultiline: { minHeight: 96, textAlignVertical: 'top' },
  inputFocused: {
    borderColor: colors.primary,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  inputError: { borderColor: colors.danger, backgroundColor: colors.dangerBg },
  inputDisabled: { backgroundColor: colors.surfaceMuted, color: colors.textMuted },
  inputFilled: { backgroundColor: colors.surface, borderColor: colors.primaryBorder },
  fieldHint: { ...typography.caption, marginTop: spacing.sm },
  fieldError: { ...typography.caption, color: colors.danger, marginTop: spacing.sm, fontWeight: '600' },

  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    minHeight: 48,
  },
  searchWrapFocused: { borderColor: colors.primary, ...shadow.card },
  searchInput: {
    flex: 1,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.sm,
    fontSize: 15.5,
    color: colors.text,
  },

  skeletonCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    marginBottom: spacing.lg,
  },
  skeletonRow: { flexDirection: 'row', alignItems: 'flex-start' },
  skeletonLines: { flex: 1, paddingRight: spacing.lg },
  skeletonScore: {
    width: 66,
    height: 58,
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
    height: 11,
    borderRadius: 5,
    backgroundColor: colors.surfaceMuted,
    marginBottom: spacing.sm,
  },

  select: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm,
    minHeight: 52,
    backgroundColor: colors.surfaceSunken,
  },
  selectFilled: { borderColor: colors.primaryBorder, backgroundColor: colors.surface },
  selectPressed: { opacity: 0.85 },
  selectDisabled: { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
  selectTextDisabled: { color: colors.textLight },
  selectChevronDisabled: { backgroundColor: colors.surface },
  selectText: { fontSize: 16, fontWeight: '500', color: colors.text, flex: 1, marginRight: spacing.sm },
  selectPlaceholder: { color: colors.textLight, fontWeight: '400' },
  selectChevron: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  modalRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,23,42,0.5)' },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    maxHeight: '78%',
    paddingTop: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xxl,
    ...shadow.raised,
  },
  modalHandle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.borderStrong,
    alignSelf: 'center',
    marginBottom: spacing.lg,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.lg },
  modalTitle: { ...typography.heading, fontSize: 19, flex: 1 },
  modalClose: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  modalSearch: {
    flex: 1,
    paddingVertical: spacing.md,
    paddingLeft: spacing.sm,
    fontSize: 15,
    color: colors.text,
  },
  modalOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.lg - 2,
    paddingHorizontal: spacing.md,
    marginHorizontal: -spacing.md,
    borderRadius: radius.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalOptionSelected: { backgroundColor: colors.primaryLight, borderBottomColor: 'transparent' },
  modalOptionPressed: { backgroundColor: colors.surfaceMuted },
  modalOptionText: { fontSize: 15.5, fontWeight: '500', color: colors.text },
  modalOptionTextSelected: { color: colors.primary, fontWeight: '700' },
  modalOptionClear: { color: colors.danger, fontWeight: '600' },
  modalEmpty: { ...typography.bodyMuted, textAlign: 'center', paddingVertical: spacing.xxl },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: 10,
    marginTop: 20,
  },
  // Sections sit a step below card titles so a section and the card inside it
  // no longer carry the same weight.
  sectionTitle: { fontSize: 15, fontWeight: '700', letterSpacing: -0.3, color: colors.text },
  sectionSubtitle: { fontSize: 11.5, lineHeight: 16, color: colors.textMuted, marginTop: 2 },

  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: 13,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 13,
    marginBottom: 13,
  },
  noticeIcon: { marginRight: 10, marginTop: 1 },
  noticeContent: { flex: 1 },
  noticeTitle: { fontSize: 13, fontWeight: '700', marginBottom: 2, letterSpacing: -0.1 },
  noticeBody: { fontSize: 12.5, lineHeight: 19 },

  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
  },
  centeredText: { ...typography.bodyMuted, marginTop: spacing.lg },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  emptyTitle: { ...typography.heading, fontSize: 18, textAlign: 'center' },
  emptyMessage: {
    ...typography.bodyMuted,
    textAlign: 'center',
    marginTop: spacing.sm,
  },

  keyValue: { flex: 1, minWidth: 96, marginBottom: spacing.md },
  keyValueLabel: { ...typography.label, fontSize: 11 },
  keyValueValue: { fontSize: 16, fontWeight: '700', color: colors.text, marginTop: 3, letterSpacing: -0.2 },
});
