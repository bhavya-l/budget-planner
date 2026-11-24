import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors, Radius, Spacing, font } from '@/constants/theme';
import { categoryTemplates, templateDraft } from '@/lib/categorySetup';

const illustrations = {
  student: require('../../assets/images/archetypes/student.png'),
  working: require('../../assets/images/archetypes/working.png'),
  parent: require('../../assets/images/archetypes/parent.png'),
};

export function ArchetypePicker({ selected, onSelect }: { selected: string | null; onSelect: (id: string) => void }) {
  const { width, height } = useWindowDimensions();
  const compact = width < 400 || height < 740;
  const template = categoryTemplates.find(t => t.id === selected);
  return <View style={styles.container}>
    <View style={styles.cards}>
      {categoryTemplates.filter(t => t.id !== 'custom').map(t => {
        const active = selected === t.id;
        return <Pressable key={t.id} accessibilityRole="radio" accessibilityLabel={t.name}
          accessibilityState={{ checked: active }} onPress={() => onSelect(t.id)}
          style={({ pressed }) => [styles.card, active && styles.selected, pressed && { opacity: 0.8 }]}>
          <View style={[styles.check, active && styles.activeCheck]}>
            {active ? <Ionicons name="checkmark" size={12} color="white" /> : null}
          </View>
          <Image source={illustrations[t.id as keyof typeof illustrations]} accessible={false}
            resizeMode="contain" style={[styles.figure, { height: compact ? 115 : 155 }]} />
          <Text style={[styles.name, compact && { fontSize: 13 }]}>{t.id === 'working' ? 'Working\nAdult' : t.name}</Text>
        </Pressable>;
      })}
    </View>
    <Pressable accessibilityRole="radio" accessibilityLabel="Start from scratch"
      accessibilityState={{ checked: selected === 'custom' }} onPress={() => onSelect('custom')}
      style={[styles.custom, selected === 'custom' && styles.selected]}>
      <Ionicons name="options-outline" size={20} color={Colors.text} />
      <View style={{ flex: 1 }}><Text style={styles.customName}>Make my own</Text><Text style={styles.hint}>Start with a blank canvas</Text></View>
      <Ionicons name={selected === 'custom' ? 'checkmark-circle' : 'add-circle-outline'} size={22} color={Colors.text} />
    </Pressable>
    <View style={styles.preview}>
      <Text style={styles.eyebrow}>{template ? 'YOUR STARTING CATEGORIES' : 'A STARTING POINT, NOT A LABEL'}</Text>
      {template ? <>
        <Text style={styles.description}>{template.description}</Text>
        <View style={styles.chips}>{templateDraft(template.id).map(c => <View key={c.id} style={styles.chip}>
          <Text style={styles.chipText}>{c.name}</Text>
        </View>)}</View>
      </> : <Text style={styles.description}>Choose whichever feels closest. You can change every category to fit your life.</Text>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 16 },
  cards: { flexDirection: 'row', gap: 10 },
  card: { flex: 1, minWidth: 0, borderRadius: 22, backgroundColor: '#F5F4F0', borderWidth: 2,
    borderColor: 'transparent', paddingTop: 16, paddingBottom: 14, alignItems: 'center', overflow: 'hidden' },
  selected: { borderColor: Colors.text, backgroundColor: '#F0F3EB' },
  check: { position: 'absolute', top: 9, right: 9, width: 19, height: 19, borderRadius: 10,
    borderWidth: 1, borderColor: '#C8CAC2', alignItems: 'center', justifyContent: 'center' },
  activeCheck: { backgroundColor: Colors.text, borderColor: Colors.text },
  figure: { width: '100%' },
  name: { ...font('600'), fontSize: 15, lineHeight: 19, textAlign: 'center', color: Colors.text, minHeight: 38, marginTop: 8 },
  custom: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12,
    borderWidth: 2, borderColor: Colors.border, borderRadius: Radius.md },
  customName: { ...font('600'), color: Colors.text, fontSize: 15 },
  hint: { ...font('400'), color: Colors.textMuted, fontSize: 12, marginTop: 2 },
  preview: { gap: 10, paddingTop: Spacing.sm },
  eyebrow: { ...font('600'), color: Colors.textMuted, fontSize: 10, letterSpacing: 1.4 },
  description: { ...font('400'), color: Colors.textMuted, fontSize: 14, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: Radius.pill, backgroundColor: Colors.surface, paddingHorizontal: 10, paddingVertical: 6 },
  chipText: { ...font('500'), color: Colors.text, fontSize: 11 },
});
