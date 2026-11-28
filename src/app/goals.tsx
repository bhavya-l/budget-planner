import { GoalsPanel } from '@/components/GoalsPanel';
import { Screen } from '@/components/ui';

/**
 * Goals detail route — same content as the Goals dashboard tab, for deep links
 * (e.g. from What-if).
 */
export default function GoalsScreen() {
  return (
    <Screen>
      <GoalsPanel compact />
    </Screen>
  );
}
