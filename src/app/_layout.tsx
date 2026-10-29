import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { Colors } from '@/constants/theme';
import { BudgetProvider, useBudget } from '@/lib/store';

/**
 * Root navigator.
 *
 * Single-page layout: `index` is the only top-level screen. There is no tab
 * bar or menu. Each section of the page pushes a detail screen onto this
 * stack, and deeper screens (What-if, Goals, Alerts, category, suggestion)
 * are reached from inside those details.
 *
 *   onboarding -> index -> entries | suggestions | graph -> ...
 *
 * The report's design says automation should start from settings the user
 * sets themselves, so first launch goes through a short onboarding before
 * the page is shown.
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
        <Stack.Screen name="index" options={{ headerShown: false }} />

        {/* Section details */}
        <Stack.Screen name="entries" options={{ title: 'Daily entries' }} />
        <Stack.Screen name="suggestions" options={{ title: 'Daily suggestions' }} />
        <Stack.Screen name="graph" options={{ title: 'Overall budget' }} />

        {/* Reached from inside the details */}
        <Stack.Screen name="what-if" options={{ title: 'What-if' }} />
        <Stack.Screen name="goals" options={{ title: 'Goals' }} />
        <Stack.Screen name="alerts" options={{ title: 'Alerts' }} />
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
