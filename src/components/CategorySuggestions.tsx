import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, FontSize, Radius, Spacing, Tracking, font } from '@/constants/theme';
import type { RankedCategory } from '@/lib/categoryRanking';

import { Pill, Row } from './ui';

/** How many suggestions show before "Show all categories". */
const TOP_COUNT = 3;

/**
 * Ranked category suggestions for an entry, best match first. The top few
 * are shown; the rest stay one tap away so an entry is never stuck without a
 * fitting category. The selected category is always visible.
 */
export function CategorySuggestions({
  suggestions,
  selectedId,
  onSelect,
  highlightBest,
}: {
  /** Every category, best match first. */
  suggestions: RankedCategory[];
  selectedId: string | null;
  onSelect: (categoryId: string) => void;
  /** Tag the first row "Best match"; off when the order is only a weak guess. */
  highlightBest: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const collapsed = suggestions.filter((s, index) => index < TOP_COUNT || s.category.id === selectedId);
  const hiddenCount = suggestions.length - collapsed.length;
  const visible = expanded ? suggestions : collapsed;

  return (
    <View style={{ gap: Spacing.sm }}>
      <View accessibilityRole="radiogroup" style={{ gap: Spacing.sm }}>
        {visible.map((suggestion) => {
          const { category, match, reason } = suggestion;
          const selected = category.id === selectedId;
          const best = highlightBest && suggestion === suggestions[0];
          const percent = formatMatch(match);
          return (
            <Pressable
              key={category.id}
              onPress={() => onSelect(category.id)}
              accessibilityRole="radio"
              aria-checked={selected}
              accessibilityLabel={`${category.name}, ${percent} match${best ? ', best match' : ''}`}
              style={({ pressed }) => [styles.row, selected && styles.rowSelected, pressed && { opacity: 0.7 }]}>
              <Text style={styles.emoji}>{category.emoji}</Text>
              <View style={{ flex: 1, gap: 2 }}>
                <Row style={{ gap: 6 }}>
                  <Text numberOfLines={1} style={[styles.name, selected && styles.onSelected]}>
                    {category.name}
                  </Text>
                  {best ? (
                    <Pill
                      label="Best match"
                      color={selected ? Colors.onPrimary : Colors.text}
                      background={selected ? 'rgba(255,255,255,0.18)' : Colors.background}
                      style={{ alignSelf: 'center' }}
                    />
                  ) : null}
                </Row>
                {reason ? (
                  <Text numberOfLines={1} style={[styles.reason, selected && styles.reasonSelected]}>
                    {reason}
                  </Text>
                ) : null}
              </View>
              <Text style={[styles.percent, selected && styles.onSelected]}>{percent}</Text>
              <Ionicons
                name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={selected ? Colors.onPrimary : Colors.textTertiary}
              />
            </Pressable>
          );
        })}
      </View>

      {hiddenCount > 0 ? (
        <Pressable
          onPress={() => setExpanded((v) => !v)}
          accessibilityRole="button"
          hitSlop={6}
          style={{ alignSelf: 'flex-start' }}>
          <Text style={styles.toggle}>{expanded ? 'Show fewer' : `Show all categories (${hiddenCount} more)`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function formatMatch(match: number): string {
  const percent = Math.round(match * 100);
  return percent === 0 && match > 0 ? '<1%' : `${percent}%`;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 60,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.md + 4,
    backgroundColor: Colors.surface,
  },
  rowSelected: { backgroundColor: Colors.primary },
  emoji: { fontSize: 20, width: 28, textAlign: 'center' },
  name: { ...font('600'), fontSize: FontSize.md, color: Colors.text, letterSpacing: Tracking.ui, flexShrink: 1 },
  reason: { ...font('500'), fontSize: FontSize.xs, color: Colors.textMuted, letterSpacing: Tracking.ui },
  reasonSelected: { color: 'rgba(255,255,255,0.72)' },
  percent: { ...font('600'), fontSize: FontSize.sm, color: Colors.textMuted, letterSpacing: Tracking.ui },
  onSelected: { color: Colors.onPrimary },
  toggle: {
    ...font('600'),
    fontSize: FontSize.sm,
    color: Colors.text,
    letterSpacing: Tracking.ui,
    textDecorationLine: 'underline',
  },
});
