import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { Colors } from '@/constants/theme';
import { BudgetProvider, useBudget } from '@/lib/store';

/**
 * Root navigator.
 *
 * Flow:
 *   onboarding  ->  (tabs)  ->  detail / modal screens
 *
 * The report's design says automation should start from settings the user
 * sets themselves, so first launch goes through a short onboarding before
 * the dashboard is shown.
 */
function RootNavigator() {
  const { state } = useBudget();
  const onboarded = state.settings.onboarded;

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: Colors.background },
        headerShadowVisible: false,
        headerTintColor: Colors.text,
        contentStyle: { backgroundColor: Colors.background },
      }}>
      <Stack.Protected guard={!onboarded}>
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      </Stack.Protected>

      <Stack.Protected guard={onboarded}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="add-expense"
          options={{ presentation: 'modal', title: 'Add expense' }}
        />
        <Stack.Screen
          name="review-expense"
          options={{ presentation: 'modal', title: 'Check category' }}
        />
        <Stack.Screen name="category/[id]" options={{ title: 'Category' }} />
        <Stack.Screen name="recommendation/[id]" options={{ title: 'Why this suggestion?' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <BudgetProvider>
      <StatusBar style="dark" />
      <RootNavigator />
    </BudgetProvider>
  );
}
