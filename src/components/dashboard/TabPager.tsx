import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Colors, FontSize, Radius, Spacing, Tracking, font } from '@/constants/theme';

export type DashboardTabId = 'daily' | 'overview' | 'goals';

export const DASHBOARD_TABS: { id: DashboardTabId; label: string }[] = [
  { id: 'daily', label: 'Daily' },
  { id: 'overview', label: 'Overview' },
  { id: 'goals', label: 'Goals' },
];

/**
 * Clickable tab strip + horizontal paging. Swipe between pages or tap a tab.
 * Each child should be a vertically scrollable page.
 *
 * Tab highlight tracks scroll position (needed on web, where momentum-end
 * often never fires).
 */
export function TabPager({
  index,
  onIndexChange,
  children,
}: {
  index: number;
  onIndexChange: (index: number) => void;
  children: React.ReactNode;
}) {
  const pages = React.Children.toArray(children);
  const [width, setWidth] = useState(0);
  const pagerRef = useRef<ScrollView>(null);
  const pageCount = pages.length;
  /** When true, index changed from a swipe — don't fight the scroll with scrollTo. */
  const syncFromSwipe = useRef(false);
  const indexRef = useRef(index);
  indexRef.current = index;

  useEffect(() => {
    if (!width) return;
    if (syncFromSwipe.current) {
      syncFromSwipe.current = false;
      return;
    }
    pagerRef.current?.scrollTo({ x: index * width, animated: true });
  }, [index, width]);

  const onLayout = (e: LayoutChangeEvent) => {
    const next = e.nativeEvent.layout.width;
    if (next > 0 && next !== width) setWidth(next);
  };

  const pageFromOffset = (x: number) =>
    Math.max(0, Math.min(pageCount - 1, Math.round(x / Math.max(width, 1))));

  const syncIndexFromScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    const x = e.nativeEvent.contentOffset?.x ?? 0;
    const next = pageFromOffset(x);
    if (next === indexRef.current) return;
    syncFromSwipe.current = true;
    onIndexChange(next);
  };

  return (
    <View style={styles.root}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {DASHBOARD_TABS.map((tab, i) => {
          const active = i === index;
          return (
            <Pressable
              key={tab.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => onIndexChange(i)}
              style={[styles.tab, active && styles.tabActive]}>
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.pager} onLayout={onLayout}>
        {width > 0 ? (
          <ScrollView
            ref={pagerRef}
            horizontal
            pagingEnabled
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            onScroll={syncIndexFromScroll}
            onScrollEndDrag={syncIndexFromScroll}
            onMomentumScrollEnd={syncIndexFromScroll}
            scrollEventThrottle={16}
            decelerationRate="fast">
            {pages.map((child, i) => (
              <View key={DASHBOARD_TABS[i]?.id ?? i} style={{ width, flex: 1 }}>
                {child}
              </View>
            ))}
          </ScrollView>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  tabs: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceStrong,
    borderRadius: Radius.pill,
    padding: 3,
    marginBottom: Spacing.md,
  },
  tab: { flex: 1, paddingVertical: 10, borderRadius: Radius.pill, alignItems: 'center' },
  tabActive: { backgroundColor: Colors.background },
  tabLabel: { fontSize: FontSize.sm, color: Colors.textMuted, ...font('500'), letterSpacing: Tracking.ui },
  tabLabelActive: { color: Colors.text, ...font('600') },
  pager: { flex: 1, minHeight: 0, overflow: 'hidden' },
});
