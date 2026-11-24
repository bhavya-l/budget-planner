import Slider from '@react-native-community/slider';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, TextInput } from 'react-native';

import { Button, Card, Muted, Row, Screen, SectionHeader } from '@/components/ui';
import { Colors, FontSize, Radius, Spacing, font } from '@/constants/theme';
import { useBudget } from '@/lib/store';

/**
 * Settings — the user stays in control of how much the system automates.
 *
 * The confidence threshold is the knob from Figure 2: higher means the app
 * asks more often; lower means it files expenses on its own more often.
 */
export default function SettingsScreen() {
  const router = useRouter();
  const { state, dispatch, resetApp } = useBudget();
  const { settings } = state;
  const pct = Math.round(settings.confidenceThreshold * 100);

  return (
    <Screen>
      <SectionHeader title="Income" />
      <Card>
        <Muted>Monthly income (after tax)</Muted>
        <Row>
          <Text style={styles.currency}>$</Text>
          <TextInput
            value={String(settings.monthlyIncome)}
            onChangeText={(v) => dispatch({ type: 'UPDATE_SETTINGS', patch: { monthlyIncome: Number(v) || 0 } })}
            keyboardType="decimal-pad"
            style={styles.input}
          />
        </Row>
      </Card>

      <SectionHeader title="Automation" />
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={styles.label}>Ask me when confidence is below</Text>
          <Text style={styles.value}>{pct}%</Text>
        </Row>
        <Slider
          minimumValue={0.4}
          maximumValue={0.95}
          step={0.05}
          value={settings.confidenceThreshold}
          onSlidingComplete={(v) => dispatch({ type: 'UPDATE_SETTINGS', patch: { confidenceThreshold: v } })}
          minimumTrackTintColor={Colors.primary}
          maximumTrackTintColor={Colors.border}
          thumbTintColor={Colors.primary}
        />
        <Row style={{ justifyContent: 'space-between' }}>
          <Muted>File more on its own</Muted>
          <Muted>Check with me more</Muted>
        </Row>
        <Muted>
          Expenses the system is at least {pct}% sure about are saved automatically. Anything less, it asks
          you first. Your answers help it get more confident over time.
        </Muted>
      </Card>

      <SectionHeader title="Notifications" />
      <Card>
        <Muted>Choose which alerts reach you.</Muted>
        <Button label="Open Alerts" variant="secondary" onPress={() => router.push('/alerts')} />
      </Card>

      <SectionHeader title="Data" />
      <Card>
        <Muted>Start a completely new run. Clear purchases, goals, income, reports, suggestions, and notification preferences. Clear categories, budgets, and applied reviews on the shared backend, then choose your categories in setup. This affects every client using that backend.</Muted>
        <Button label="Reset app" variant="secondary" onPress={() => void resetApp()} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  currency: { fontSize: FontSize.lg, color: Colors.textMuted },
  input: {
    flex: 1,
    fontSize: FontSize.lg,
    color: Colors.text,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.background,
    borderRadius: Radius.sm,
  },
  label: { fontSize: FontSize.md, color: Colors.text, ...font('500'), flex: 1 },
  value: { fontSize: FontSize.md, color: Colors.text, ...font('700') },
});
