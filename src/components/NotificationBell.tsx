import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, font } from '@/constants/theme';
import { useBudget } from '@/lib/store';
import { NotificationList } from './NotificationList';
import { Button, Row, Subtitle } from './ui';

export function NotificationBell() {
  const { state, dispatch } = useBudget();
  const [open, setOpen] = useState(false);
  const bell = useRef<View>(null);
  const [anchor, setAnchor] = useState({ top: 64, right: 24 });
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const unread = state.notifications.filter(n => !n.read).length;
  const close = () => {
    setOpen(false);
    if (Platform.OS === 'web') (bell.current as unknown as { focus?: () => void })?.focus?.();
  };
  return <>
    <Pressable ref={bell} accessibilityRole="button" accessibilityLabel={`Notifications, ${unread} unread`}
      accessibilityState={{ expanded: open }} onPress={() => {
        bell.current?.measureInWindow((x, y, w, h) => setAnchor({ top: y + h + 8, right: Math.max(16, width - x - w) }));
        setOpen(true);
      }} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="notifications-outline" size={24} color={Colors.text} />
      {unread > 0 ? <Text style={{ position: 'absolute', right: 0, top: 0, backgroundColor: Colors.approaching,
        color: 'white', borderRadius: 12, paddingHorizontal: 5, fontSize: 11, ...font('600') }}>{unread}</Text> : null}
    </Pressable>
    <Modal transparent visible={open} animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, justifyContent: width < 600 ? 'flex-end' : 'flex-start' }}>
        <Pressable accessibilityLabel="Close notifications" accessibilityRole="button" onPress={close}
          style={{ position: 'absolute', inset: 0, backgroundColor: '#00000040' }} />
        <View accessibilityViewIsModal style={{ backgroundColor: Colors.background, borderRadius: 16,
          padding: 16, paddingBottom: Math.max(16, insets.bottom), gap: 12,
          ...(width < 600 ? { maxHeight: height * 0.85 } : {
            position: 'absolute', top: Math.min(anchor.top, height * 0.2), right: Math.min(anchor.right, Math.max(16, width - 456)),
            width: Math.min(440, width - 32), maxHeight: height * 0.75,
          }) }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Subtitle>Notifications</Subtitle>
            <Button accessibilityRole="button" label="Close" variant="ghost" onPress={close} />
          </Row>
          {unread > 0 ? <Button accessibilityRole="button" label="Mark all read" variant="ghost" onPress={() => dispatch({ type: 'MARK_ALL_NOTIFICATIONS_READ' })} /> : null}
          <ScrollView keyboardShouldPersistTaps="handled"><NotificationList onOpen={close} /></ScrollView>
          <Button accessibilityRole="button" label="Notification preferences" variant="secondary" onPress={() => { close(); router.push('/alerts'); }} />
        </View>
      </View>
    </Modal>
  </>;
}
