import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Body, Card, Muted } from './ui';
import { Colors, font } from '@/constants/theme';
import { formatRelative } from '@/lib/format';
import { useBudget } from '@/lib/store';
import type { AppNotification, NotificationPeriodType } from '@/lib/types';
import { relatedRecommendation } from '@/lib/homeSuggestions';
export function NotificationList({ onOpen, notifications, showNextSteps = false }: {
  onOpen?: () => void;
  notifications?: AppNotification[];
  showNextSteps?: boolean;
}) {
  const { state, dispatch } = useBudget();
  const router = useRouter();
  const [periodType, setPeriodType] = useState<NotificationPeriodType>('monthly');
  const items = notifications ?? state.notifications;
  const tabs = [
    { value: 'daily', label: 'Daily Goals' },
    { value: 'monthly', label: 'Monthly Budget' },
  ] as const;
  const periodItems = items.filter(n => n.periodType === periodType);
  const open = (n: AppNotification) => {
    dispatch({ type: 'MARK_NOTIFICATION_READ', notificationId: n.id });
    onOpen?.();
    if (n.recommendationId) router.push({ pathname: '/recommendation/[id]', params: { id: n.recommendationId } });
    else if (n.categoryId) router.push({ pathname: '/category/[id]', params: { id: n.categoryId } });
  };
  return <Card>
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 4, padding: 4, borderRadius: 24, backgroundColor: Colors.surfaceStrong, marginBottom: 12 }}>
      {tabs.map(tab => {
        const count = items.filter(n => n.periodType === tab.value).length;
        const selected = periodType === tab.value;
        return <Pressable key={tab.value} accessibilityRole="tab" accessibilityState={{ selected }}
          accessibilityLabel={`${tab.label}, ${count} alerts`} onPress={() => setPeriodType(tab.value)}
          style={{ flex: 1, minHeight: 44, paddingHorizontal: 8, paddingVertical: 10, borderRadius: 24,
            alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? Colors.background : 'transparent' }}>
          <Text style={{ color: selected ? Colors.text : Colors.textMuted, ...font(selected ? '600' : '500'), fontSize: 14 }}>
            {tab.label}{count > 0 ? ` (${count})` : ''}
          </Text>
        </Pressable>;
      })}
    </View>
    {periodItems.length === 0 ? <Body>{periodType === 'daily'
      ? 'No daily goal alerts right now. Alerts will appear here when there is something useful to review.'
      : 'No monthly budget alerts right now. Alerts will appear here when there is something useful to review.'}</Body> : null}
    {periodItems.map(n => {
      const category = state.categories.find(c => c.id === n.categoryId);
      const recommendation = relatedRecommendation(n, state.notifications, state.recommendations);
      return <View key={n.id} style={{ flexDirection: 'row', gap: 12, paddingVertical: 12 }}>
      <Ionicons name={n.type === 'limit' ? 'speedometer-outline' : 'bulb-outline'} size={22} color={Colors.primary} />
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={{ color: Colors.text, ...font(n.read ? '500' : '700'), fontSize: 16 }}>{n.title}{!n.read ? ' (New)' : ''}</Text>
        <Muted>{n.body}</Muted>
        <Text accessibilityLabel={new Date(n.date).toLocaleString()} style={{ color: Colors.textMuted, ...font('500'), fontSize: 13 }}>{formatRelative(n.date)} - {new Date(n.date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Open ${n.title}`} onPress={() => open(n)} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ color: Colors.primary, ...font('600') }}>{n.recommendationId ? 'Review suggestion' : 'Review category'}</Text>
        </Pressable>
        {showNextSteps && n.type === 'limit' ? <>
          <Muted>{category?.elasticity === 'elastic'
            ? 'Review recent expenses or explore a different plan. You decide whether to apply any changes.'
            : 'Review this payment and the remaining monthly plan before deciding on next steps.'}</Muted>
          {recommendation ? <Pressable accessibilityRole="button" accessibilityLabel={`Review suggestion for ${category?.name}`} style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => {
            dispatch({ type: 'MARK_NOTIFICATION_READ', notificationId: n.id });
            state.notifications.filter(item => item.recommendationId === recommendation.id).forEach(item =>
              dispatch({ type: 'MARK_NOTIFICATION_READ', notificationId: item.id }));
            onOpen?.();
            router.push({ pathname: '/recommendation/[id]', params: { id: recommendation.id } });
          }}><Text style={{ color: Colors.primary, ...font('600') }}>Review related suggestion</Text></Pressable> : null}
          {category?.elasticity === 'elastic' ? <Pressable accessibilityRole="button" accessibilityLabel={`Explore budget options for ${category.name}`} style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => {
            dispatch({ type: 'MARK_NOTIFICATION_READ', notificationId: n.id });
            onOpen?.();
            router.push({ pathname: '/what-if', params: { focus: category.id } });
          }}><Text style={{ color: Colors.primary, ...font('600') }}>Explore budget options</Text></Pressable> : null}
        </> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={`Dismiss ${n.title}`} onPress={() => dispatch({ type: 'DISMISS_NOTIFICATION', notificationId: n.id })} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ color: Colors.textMuted, ...font('500') }}>Dismiss</Text>
        </Pressable>
      </View>
    </View>;
    })}
  </Card>;
}
