import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, ControlHeight, FontSize, Radius, Spacing, Tracking, font } from '@/constants/theme';

/** Scrollable screen wrapper with consistent padding. */
export function Screen({
  children,
  style,
  scroll = true,
  scrollRef,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  scroll?: boolean;
  scrollRef?: React.Ref<ScrollView>;
}) {
  const insets = useSafeAreaInsets();
  const content = (
    <View style={[styles.screenInner, { paddingBottom: insets.bottom + Spacing.xxl }, style]}>{children}</View>
  );
  if (!scroll) return <View style={styles.screen}>{content}</View>;
  return (
    <ScrollView ref={scrollRef} style={styles.screen} keyboardShouldPersistTaps="handled">
      {content}
    </ScrollView>
  );
}

/**
 * Card = a tinted gray slab. No border, no shadow — grouping comes purely
 * from the fill and the generous radius (Mobbin pattern).
 */
export function Card({
  children,
  style,
  onPress,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
}) {
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed, style]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionHeader({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action ? (
        <Pressable onPress={onAction} hitSlop={8} style={styles.sectionActionRow}>
          <Text style={styles.sectionAction}>{action}</Text>
          <Ionicons name="arrow-forward" size={14} color={Colors.text} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Title({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.title, style]}>{children}</Text>;
}

export function Subtitle({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.subtitle, style]}>{children}</Text>;
}

export function Body({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.body, style]}>{children}</Text>;
}

export function Muted({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.muted, style]}>{children}</Text>;
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost';

/**
 * Full-pill buttons, 44px tall. Primary is black-on-white, secondary is a
 * gray tint, ghost is text only.
 */
export function Button({
  label,
  variant = 'primary',
  style,
  ...rest
}: PressableProps & { label: string; variant?: ButtonVariant; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      {...rest}
      style={({ pressed }) => [
        styles.button,
        variant === 'primary' && styles.buttonPrimary,
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'ghost' && styles.buttonGhost,
        rest.disabled && styles.buttonDisabled,
        pressed && styles.pressed,
        style,
      ]}>
      <Text
        style={[
          styles.buttonLabel,
          variant === 'primary' ? styles.buttonLabelPrimary : styles.buttonLabelSecondary,
        ]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Small rounded tag, e.g. "Fixed", "Flexible", "Recurring", "High confidence". */
export function Pill({
  label,
  color = Colors.text,
  background = Colors.surfaceStrong,
  style,
}: {
  label: string;
  color?: string;
  background?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.pill, { backgroundColor: background }, style]}>
      <Text style={[styles.pillLabel, { color }]}>{label}</Text>
    </View>
  );
}

/**
 * Progress bar with an optional "pace" marker showing how far through the
 * period we are, so users compare spending against time elapsed rather than
 * only against a hard limit.
 */
export function ProgressBar({
  value,
  pace,
  color = Colors.text,
  height = 8,
}: {
  /** 0..1+ */
  value: number;
  /** 0..1 — where the period-progress marker sits. */
  pace?: number;
  color?: string;
  height?: number;
}) {
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <View style={[styles.progressTrack, { height, borderRadius: height / 2 }]}>
      <View style={[styles.progressFill, { width: `${clamped * 100}%`, backgroundColor: color }]} />
      {pace !== undefined ? (
        <View style={[styles.paceMarker, { left: `${Math.max(0, Math.min(1, pace)) * 100}%` }]} />
      ) : null}
    </View>
  );
}

export function Row({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Spacer({ size = Spacing.lg }: { size?: number }) {
  return <View style={{ height: size }} />;
}

export function Divider() {
  return <View style={styles.divider} />;
}

/** Picks a calm status colour based on spending vs plan and period pace. */
export function statusColor(ratio: number, pace: number): string {
  if (ratio >= 1) return Colors.approaching;
  if (ratio > pace + 0.1) return Colors.approaching;
  return Colors.onPace;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  screenInner: { padding: Spacing.lg, gap: Spacing.md },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: Spacing.xl - 4,
    gap: Spacing.sm,
  },
  pressed: { opacity: 0.7 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.sm,
  },
  sectionTitle: {
    ...font('600'),
    fontSize: FontSize.lg,
    color: Colors.text,
    letterSpacing: Tracking.title,
  },
  sectionActionRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 },
  sectionAction: { ...font('600'), fontSize: FontSize.sm, color: Colors.text, letterSpacing: Tracking.ui },
  title: {
    ...font('700'),
    fontSize: FontSize.xl,
    lineHeight: 36,
    color: Colors.text,
    letterSpacing: Tracking.heading,
  },
  subtitle: {
    ...font('600'),
    fontSize: 24,
    lineHeight: 30,
    color: Colors.text,
    letterSpacing: Tracking.heading,
  },
  body: { ...font('500'), fontSize: FontSize.md, color: Colors.text, lineHeight: 22, letterSpacing: Tracking.ui },
  muted: { ...font('500'), fontSize: FontSize.sm, color: Colors.textMuted, lineHeight: 20, letterSpacing: Tracking.ui },
  button: {
    height: ControlHeight,
    paddingHorizontal: Spacing.lg + 4,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPrimary: { backgroundColor: Colors.primary },
  buttonSecondary: { backgroundColor: Colors.surfaceStrong },
  buttonGhost: { backgroundColor: 'transparent' },
  buttonDisabled: { opacity: 0.55 },
  buttonLabel: { ...font('600'), fontSize: FontSize.md, letterSpacing: Tracking.ui },
  buttonLabelPrimary: { color: Colors.onPrimary },
  buttonLabelSecondary: { color: Colors.text },
  pill: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: Radius.pill,
    alignSelf: 'flex-start',
  },
  pillLabel: { ...font('600'), fontSize: FontSize.xs, letterSpacing: Tracking.ui },
  progressTrack: {
    width: '100%',
    backgroundColor: Colors.surfaceStrong,
    overflow: 'hidden',
    position: 'relative',
  },
  progressFill: { height: '100%' },
  paceMarker: {
    position: 'absolute',
    top: -2,
    bottom: -2,
    width: 2,
    backgroundColor: Colors.text,
    opacity: 0.35,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: Colors.border, marginVertical: Spacing.xs },
});
