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

import { Colors, FontSize, Radius, Spacing } from '@/constants/theme';

/** Scrollable screen wrapper with consistent padding. */
export function Screen({
  children,
  style,
  scroll = true,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  scroll?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const content = (
    <View style={[styles.screenInner, { paddingBottom: insets.bottom + Spacing.xxl }, style]}>{children}</View>
  );
  if (!scroll) return <View style={styles.screen}>{content}</View>;
  return (
    <ScrollView style={styles.screen} keyboardShouldPersistTaps="handled">
      {content}
    </ScrollView>
  );
}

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
        <Pressable onPress={onAction} hitSlop={8}>
          <Text style={styles.sectionAction}>{action}</Text>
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

/** Small rounded tag, e.g. "Fixed", "Elastic", "Recurring", "High confidence". */
export function Pill({
  label,
  color = Colors.textMuted,
  background = Colors.fixedSoft,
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
 * month we are, so users can compare spending against time elapsed rather
 * than only against a hard limit.
 */
export function ProgressBar({
  value,
  pace,
  color = Colors.primary,
  height = 8,
}: {
  /** 0..1+ */
  value: number;
  /** 0..1 — where the month-progress marker sits. */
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

/** Picks a calm status colour based on spending vs plan and month pace. */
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
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  pressed: { opacity: 0.75 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.sm,
  },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '600', color: Colors.text },
  sectionAction: { fontSize: FontSize.sm, color: Colors.primary, fontWeight: '500' },
  title: { fontSize: FontSize.xl, fontWeight: '700', color: Colors.text },
  subtitle: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.text },
  body: { fontSize: FontSize.md, color: Colors.text, lineHeight: 22 },
  muted: { fontSize: FontSize.sm, color: Colors.textMuted, lineHeight: 20 },
  button: {
    paddingVertical: 12,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPrimary: { backgroundColor: Colors.primary },
  buttonSecondary: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  buttonGhost: { backgroundColor: 'transparent' },
  buttonDisabled: { opacity: 0.5 },
  buttonLabel: { fontSize: FontSize.md, fontWeight: '600' },
  buttonLabelPrimary: { color: '#FFFFFF' },
  buttonLabelSecondary: { color: Colors.primary },
  pill: {
    paddingVertical: 3,
    paddingHorizontal: 10,
    borderRadius: Radius.pill,
    alignSelf: 'flex-start',
  },
  pillLabel: { fontSize: FontSize.xs, fontWeight: '600' },
  progressTrack: {
    width: '100%',
    backgroundColor: Colors.border,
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
    opacity: 0.5,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: Colors.border, marginVertical: Spacing.xs },
});
