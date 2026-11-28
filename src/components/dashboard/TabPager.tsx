import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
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
 * Clickable floating tab strip + horizontal paging. Pages scroll behind the tabs.
 * Swipe between pages or tap a tab. Highlight tracks scroll position.
 */
export function TabPager({
  index,
  onIndexChange,
  bottomOffset,
  onTabBarHeightChange,
  children,
}: {
  index: number;
  onIndexChange: (index: number) => void;
  bottomOffset: number;
  onTabBarHeightChange: (height: number) => void;
  children: React.ReactNode;
}) {
  const pages = React.Children.toArray(children);
  const [width, setWidth] = useState(0);
  const pagerRef = useRef<ScrollView>(null);
  const webPagerRef = useRef<HTMLDivElement>(null);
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
    if (Platform.OS === 'web') {
      webPagerRef.current?.scrollTo({ left: index * width, behavior: 'smooth' });
    } else {
      pagerRef.current?.scrollTo({ x: index * width, animated: true });
    }
  }, [index, width]);

  const onLayout = (e: LayoutChangeEvent) => {
    const next = e.nativeEvent.layout.width;
    if (next > 0 && next !== width) setWidth(next);
  };

  const pageFromOffset = (x: number) =>
    Math.max(0, Math.min(pageCount - 1, Math.round(x / Math.max(width, 1))));

  const syncIndexFromOffset = (x: number) => {
    if (!width) return;
    const next = pageFromOffset(x);
    if (next === indexRef.current) return;
    syncFromSwipe.current = true;
    onIndexChange(next);
  };

  const syncIndexFromScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    syncIndexFromOffset(e.nativeEvent.contentOffset?.x ?? 0);
  };

  return (
    <View style={styles.root}>
      <View style={styles.pager} onLayout={onLayout}>
        {width > 0 && Platform.OS === 'web' ? (
          // Browser scrolling avoids a second React Native responder competing
          // with each page's vertical ScrollView during touch gestures.
          <div
            ref={webPagerRef}
            onScroll={(event) => {
              if (event.target === event.currentTarget) syncIndexFromOffset(event.currentTarget.scrollLeft);
            }}
            style={{ display: 'flex', height: '100%', overflowX: 'auto', overflowY: 'hidden', scrollSnapType: 'x mandatory', scrollbarWidth: 'none' }}>
            {pages.map((child, i) => (
              <div key={DASHBOARD_TABS[i]?.id ?? i}
                style={{ width, flex: '0 0 auto', height: '100%', display: 'flex', flexDirection: 'column', scrollSnapAlign: 'start' }}>
                {child}
              </div>
            ))}
          </div>
        ) : width > 0 ? (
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

      <View
        style={[styles.tabs, { bottom: bottomOffset }]}
        onLayout={(event) => onTabBarHeightChange(event.nativeEvent.layout.height)}
        accessibilityRole="tablist">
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  pager: { flex: 1, minHeight: 0, overflow: 'hidden' },
  tabs: {
    position: 'absolute',
    left: Spacing.sm,
    right: Spacing.sm,
    zIndex: 1,
    flexDirection: 'row',
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: '#D8DEE7',
    borderRadius: Radius.pill,
    padding: 4,
    boxShadow: '0px 4px 18px rgba(20, 30, 50, 0.12)',
  },
  tab: { flex: 1, minHeight: 44, justifyContent: 'center', paddingVertical: 10, borderRadius: Radius.pill, alignItems: 'center' },
  tabActive: { backgroundColor: '#EAF1FC' },
  tabLabel: { fontSize: FontSize.sm, color: Colors.textMuted, ...font('500'), letterSpacing: Tracking.ui },
  tabLabelActive: { color: '#285EA8', ...font('600') },
});
