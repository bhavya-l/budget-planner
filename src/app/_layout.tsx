import {
  InterTight_400Regular,
  InterTight_500Medium,
  InterTight_600SemiBold,
  InterTight_700Bold,
  useFonts,
} from '@expo-google-fonts/inter-tight';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { Colors, Fonts } from '@/constants/theme';
import { BudgetProvider, useBudget } from '@/lib/store';

SplashScreen.preventAutoHideAsync();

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
  const onboarded = state.settings.onboarded && state.categories.length > 0;

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: Colors.background },
        headerShadowVisible: false,
        headerTintColor: Colors.text,
        headerTitleStyle: { fontFamily: Fonts['600'], fontSize: 17 },
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: Colors.background },
      }}>
      <Stack.Protected guard={!onboarded}>
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      </Stack.Protected>

      <Stack.Protected guard={onboarded}>
        <Stack.Screen name="index" options={{ headerShown: false }} />

        {/* Section details */}
        <Stack.Screen name="demo-report" options={{ title: 'Monthly review' }} />
        <Stack.Screen name="entries" options={{ title: 'Daily entries' }} />
        <Stack.Screen name="suggestions" options={{ title: 'Daily suggestions' }} />
        <Stack.Screen name="graph" options={{ title: 'Overall budget' }} />

        {/* Reached from inside the details */}
        <Stack.Screen name="what-if" options={{ title: 'What-if' }} />
        <Stack.Screen name="goals" options={{ title: 'Goals' }} />
        <Stack.Screen name="alerts" options={{ title: 'Alerts' }} />
        <Stack.Screen
          name="add-expense"
          options={{ presentation: 'modal', title: 'Add an entry' }}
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
  const [fontsLoaded, fontError] = useFonts({
    InterTight_400Regular,
    InterTight_500Medium,
    InterTight_600SemiBold,
    InterTight_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);

  // Keep the splash up until fonts are in; on a font error fall through so the
  // app still renders with system fonts rather than hanging.
  if (!fontsLoaded && !fontError) return null;

  return (
    <BudgetProvider>
      <StatusBar style="dark" />
      <RootNavigator />
    </BudgetProvider>
  );
}
