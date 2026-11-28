import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DailyTab } from '@/components/dashboard/DailyTab';
import { GoalsTab } from '@/components/dashboard/GoalsTab';
import { OverviewTab } from '@/components/dashboard/OverviewTab';
import { TabPager } from '@/components/dashboard/TabPager';
import { NotificationBell } from '@/components/NotificationBell';
import { Muted, Row } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';

/**
 * Main dashboard — three swipeable / tappable tabs:
 *   Daily    — today's entries and suggestions
 *   Overview — budget health and graphs
 *   Goals    — monthly savings plan and personal milestones
 */
export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState(0);
  const [tabBarHeight, setTabBarHeight] = useState(48);
  const tabBarBottom = insets.bottom + Spacing.md;
  const contentBottomInset = tabBarBottom + tabBarHeight + Spacing.lg;

  return (
    <View style={[styles.screen, { paddingTop: insets.top + Spacing.md }]}>
      <View style={styles.header}>
        <Muted>{new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</Muted>
        <Row style={{ gap: 12 }}>
          <NotificationBell />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Settings"
            onPress={() => router.push('/settings')}
            style={styles.headerIcon}>
            <Ionicons name="settings-outline" size={24} color={Colors.text} />
          </Pressable>
        </Row>
      </View>

      <View style={styles.body}>
        <TabPager index={tab} onIndexChange={setTab} bottomOffset={tabBarBottom} onTabBarHeightChange={setTabBarHeight}>
          <DailyTab contentBottomInset={contentBottomInset} />
          <OverviewTab contentBottomInset={contentBottomInset} />
          <GoalsTab contentBottomInset={contentBottomInset} />
        </TabPager>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background, paddingHorizontal: Spacing.lg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  body: { flex: 1, minHeight: 0 },
  headerIcon: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
