import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ArchetypePicker } from './ArchetypePicker';
import { Body, Button, Card, Muted, Row } from './ui';
import { Colors, FontSize, Radius, Spacing, font } from '@/constants/theme';
import { draftProblem, moneyCents, templateDraft, type CategoryDraft } from '@/lib/categorySetup';
import { formatMoney } from '@/lib/format';
import { newId } from '@/lib/store';

export function AllocationSummary({ draft, incomeCents, compact = false }: {
  draft: CategoryDraft[]; incomeCents: number; compact?: boolean;
}) {
  const allocated = draft.reduce((sum, c) => sum + (moneyCents(c.amount) ?? 0), 0);
  const remaining = incomeCents - allocated;
  const over = remaining < 0;
  const content = <>
    <Row style={styles.spread}>
      <View><Text style={styles.smallLabel}>MONTHLY PLAN</Text><Text style={styles.planAmount}>{formatMoney(allocated / 100)}</Text></View>
      <View style={{ alignItems: 'flex-end' }}><Text style={styles.smallLabel}>{over ? 'OVER INCOME' : 'LEFT TO PLAN'}</Text>
        <Text accessibilityLiveRegion="polite" style={[styles.remaining, over && { color: Colors.overBudget }]}>{formatMoney(Math.abs(remaining) / 100)}</Text></View>
    </Row>
    <View style={styles.track}><View style={[styles.fill, { width: `${incomeCents > 0 ? Math.min(100, allocated / incomeCents * 100) : allocated > 0 ? 100 : 0}%`, backgroundColor: over ? Colors.overBudget : '#728369' }]} /></View>
    <Text style={[styles.summaryNote, over && { color: Colors.overBudget }]}>
      {over ? `Above your ${formatMoney(incomeCents / 100)} income. You can still continue.` : `Of ${formatMoney(incomeCents / 100)} income · keep any remainder as a buffer.`}
    </Text>
  </>;
  return compact ? <View style={styles.summary}>{content}</View> : <Card>{content}</Card>;
}

function BudgetRow({ category, incomeCents, update, edit }: {
  category: CategoryDraft; incomeCents: number; update: (patch: Partial<CategoryDraft>) => void; edit: () => void;
}) {
  const cents = moneyCents(category.amount);
  // The range goes past income. Exact input can also extend it; income is never a cap.
  const maximum = Math.max(1000, Math.ceil(incomeCents / 100 * 1.5 / 100) * 100, Math.ceil((cents ?? 0) / 100 / 100) * 100);
  return <View style={styles.budgetRow}>
    <Row>
      <View style={styles.emoji}><Text style={{ fontSize: 19 }}>{category.emoji}</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${category.name || 'new category'}`} onPress={edit} style={styles.categoryName}>
        <Text numberOfLines={1} style={styles.name}>{category.name || 'New category'}</Text>
        <Text style={styles.rowNote}>{category.elasticity === 'fixed' ? 'Fixed' : 'Flexible'} · Edit</Text>
      </Pressable>
      <View style={[styles.amountBox, cents === null && category.amount !== '' && styles.invalid]}>
        <Text style={styles.dollar}>$</Text>
        <TextInput accessibilityLabel={`${category.name || 'New category'} monthly budget in dollars`} keyboardType="decimal-pad"
          value={category.amount} placeholder="—" style={styles.amountInput} selectTextOnFocus
          onChangeText={amount => update({ amount })} />
      </View>
    </Row>
    <Slider style={styles.slider} minimumValue={0} maximumValue={maximum} step={5} value={(cents ?? 0) / 100}
      accessibilityLabel={`${category.name || 'New category'} monthly budget slider`}
      accessibilityValue={{ min: 0, max: maximum, now: (cents ?? 0) / 100, text: cents === null ? 'Not allocated yet' : formatMoney(cents / 100) }}
      minimumTrackTintColor="#728369" maximumTrackTintColor="#E7E9E3" thumbTintColor={Colors.text}
      onValueChange={amount => update({ amount: String(amount) })}
      onSlidingComplete={amount => update({ amount: String(amount) })} />
  </View>;
}

export function CategorySetup({ draft, onChange, existingIds, incomeCents, onBack, onContinue }: {
  draft: CategoryDraft[]; onChange: (draft: CategoryDraft[]) => void; existingIds: Set<string>;
  incomeCents: number; onBack: () => void; onContinue: () => void;
}) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<'choose' | 'allocate'>(draft.length ? 'allocate' : 'choose');
  const [selected, setSelected] = useState<string | null>(null);
  const [appliedTemplate, setAppliedTemplate] = useState<string | null>(null);
  const [replace, setReplace] = useState(false);
  const [page, setPage] = useState(0);
  const [editor, setEditor] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  // Keep the page stable when the keyboard resizes the viewport.
  const [pageSize] = useState(() => Math.max(1, Math.min(4, Math.floor((height - insets.top - insets.bottom - 430) / 90))));
  const editorScroll = useRef<ScrollView>(null);
  const scrollToAdded = useRef(false);
  const pageCount = Math.max(1, Math.ceil(draft.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = draft.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const problem = draftProblem(draft);
  const unset = draft.filter(c => c.amount.trim() === '').length;
  const keepDraft = draft.length > 0 && (!selected || selected === appliedTemplate);
  const update = (id: string, patch: Partial<CategoryDraft>) => onChange(draft.map(c => c.id === id ? { ...c, ...patch } : c));
  const choose = () => {
    if (keepDraft) { setMode('allocate'); setReplace(false); return; }
    if (!selected) return;
    if (draft.length && !replace) { setReplace(true); return; }
    onChange(templateDraft(selected)); setMode('allocate'); setReplace(false); setPage(0);
    setAppliedTemplate(selected);
    if (selected === 'custom') setEditor(true);
  };
  const add = () => {
    const id = newId('category');
    onChange([...draft, { id, name: '', emoji: '📦', amount: '', elasticity: 'elastic', recurring: false }]);
    scrollToAdded.current = true;
    setExpanded(id); setPage(Math.floor(draft.length / pageSize));
  };
  return <View style={styles.flow}>
    <View style={styles.heading}>
      <Text style={styles.title}>{mode === 'choose' ? 'A starting point\nfor your life.' : 'Your monthly plan.'}</Text>
      <Text style={styles.subtitle}>{mode === 'choose' ? 'Pick a template. Make it yours.' : 'Slide to plan. Tap an amount to be precise.'}</Text>
    </View>
    {mode === 'choose' ? <ScrollView style={styles.scroll} contentContainerStyle={styles.pickerContent} keyboardShouldPersistTaps="handled">
      <ArchetypePicker selected={selected} onSelect={id => { setSelected(id); setReplace(false); }} />
    </ScrollView> : <>
      <View style={styles.summaryWrap}><AllocationSummary draft={draft} incomeCents={incomeCents} compact /></View>
      <Row style={styles.listHeading}>
        <Text style={styles.smallLabel}>YOUR CATEGORIES · {draft.length}</Text>
        <Pressable accessibilityRole="button" onPress={() => setEditor(true)} style={styles.textButton}>
          <Ionicons name="options-outline" size={15} color={Colors.text} /><Text style={styles.editLabel}>Edit list</Text>
        </Pressable>
      </Row>
      <ScrollView key={currentPage} style={styles.scroll} contentContainerStyle={styles.rows} keyboardShouldPersistTaps="handled">
        {visible.map(c => <BudgetRow key={c.id} category={c} incomeCents={incomeCents} update={patch => update(c.id, patch)}
          edit={() => { setExpanded(c.id); setEditor(true); }} />)}
      </ScrollView>
      <Row style={styles.pagination}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous categories" disabled={currentPage === 0}
          onPress={() => setPage(currentPage - 1)} style={[styles.arrow, currentPage === 0 && styles.dim]}>
          <Ionicons name="chevron-back" size={18} color={Colors.text} />
        </Pressable>
        <Text style={styles.pageLabel}>{currentPage * pageSize + 1}–{Math.min((currentPage + 1) * pageSize, draft.length)} of {draft.length}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Next categories" disabled={currentPage === pageCount - 1}
          onPress={() => setPage(currentPage + 1)} style={[styles.arrow, currentPage === pageCount - 1 && styles.dim]}>
          <Ionicons name="chevron-forward" size={18} color={Colors.text} />
        </Pressable>
      </Row>
    </>}
    <View style={[styles.footer, { paddingBottom: Math.max(12, insets.bottom) }]}>
      {mode === 'choose' && replace ? <Text style={styles.footerNote}>This replaces your unsaved categories and amounts.</Text> : null}
      {mode === 'allocate' ? <>
        {unset ? <Pressable accessibilityRole="button" style={styles.zeroButton}
          onPress={() => onChange(draft.map(c => c.amount.trim() === '' ? { ...c, amount: '0' } : c))}>
          <Text style={styles.zeroText}>Leave {unset} unset {unset === 1 ? 'category' : 'categories'} at $0</Text>
        </Pressable> : <Text style={styles.footerNote}>{problem ?? 'Amounts stay editable. Nothing is saved until you confirm.'}</Text>}
        {unset > 0 && problem && !problem.startsWith('Enter a monthly budget') ? <Text style={styles.footerNote}>{problem}</Text> : null}
      </> : null}
      <Row>
        <Button label="Back" variant="secondary" style={{ flex: 1 }}
          accessibilityLabel={mode === 'allocate' && !existingIds.size ? 'Back to archetypes' : 'Back to income'} onPress={() => {
          setReplace(false);
          if (mode === 'allocate' && !existingIds.size) setMode('choose');
          else onBack();
        }} />
        <Button label={mode === 'choose' ? keepDraft ? 'Keep my plan' : replace ? 'Replace draft' : 'Make it mine' : 'Continue'} style={{ flex: 2 }}
          disabled={mode === 'choose' ? !selected && !draft.length : !!problem} onPress={mode === 'choose' ? choose : onContinue} />
      </Row>
    </View>

    <Modal visible={editor} transparent animationType="slide" onRequestClose={() => setEditor(false)}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close category editor" style={StyleSheet.absoluteFill} onPress={() => setEditor(false)} />
        <View style={[styles.sheet, { maxHeight: '85%', paddingBottom: Math.max(16, insets.bottom) }]}>
          <View style={styles.handle} />
          <Row style={styles.sheetHeader}><Text style={styles.sheetTitle}>Make it yours</Text>
            <Button label="Done" variant="ghost" onPress={() => setEditor(false)} /></Row>
          <ScrollView ref={editorScroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.editorContent}
            onContentSizeChange={() => {
              if (scrollToAdded.current) { editorScroll.current?.scrollToEnd({ animated: true }); scrollToAdded.current = false; }
            }}>
            <Text style={styles.subtitle}>Tap a category to rename it or change its settings.</Text>
            {!existingIds.size ? <Button label="Choose another starting point" variant="secondary" onPress={() => { setEditor(false); setMode('choose'); }} />
              : <Muted>Saved categories stay to preserve purchase history. New categories can be removed.</Muted>}
            {draft.map(c => <View key={c.id} style={styles.editorRow}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === c.id }} style={styles.editorToggle}
                onPress={() => setExpanded(expanded === c.id ? null : c.id)}>
                <Text style={styles.name}>{c.emoji} {c.name || 'New category'}</Text>
                <Ionicons name={expanded === c.id ? 'chevron-up' : 'chevron-down'} size={16} color={Colors.textMuted} />
              </Pressable>
              {expanded === c.id ? <View style={styles.editorFields}>
                <TextInput accessibilityLabel="Category name" value={c.name} editable={c.id !== 'other'} maxLength={100}
                  placeholder="Category name" style={styles.nameInput} onChangeText={name => update(c.id, { name })} />
                <Row style={styles.spread}><Body>Fixed expense</Body><Switch value={c.elasticity === 'fixed'}
                  accessibilityLabel={`${c.name} is a fixed expense`} onValueChange={fixed => update(c.id, { elasticity: fixed ? 'fixed' : 'elastic' })} /></Row>
                <Row style={styles.spread}><Body>Recurring payment</Body><Switch value={c.recurring}
                  accessibilityLabel={`${c.name} is recurring`} onValueChange={recurring => update(c.id, { recurring })} /></Row>
                {c.id === 'other' ? <Muted>Other is kept for purchases that do not fit elsewhere.</Muted> : !existingIds.has(c.id)
                  ? <Button label="Remove category" variant="ghost" onPress={() => { onChange(draft.filter(row => row.id !== c.id)); setExpanded(null); }} /> : null}
              </View> : null}
            </View>)}
          </ScrollView>
          <Button label="＋ Add category" variant="secondary" disabled={draft.length >= 255} onPress={add} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  flow: { flex: 1, minHeight: 0 },
  heading: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 8 },
  title: { ...font('700'), color: Colors.text, fontSize: 30, lineHeight: 33, letterSpacing: -0.8 },
  subtitle: { ...font('400'), color: Colors.textMuted, fontSize: 13, lineHeight: 19 },
  scroll: { flex: 1, minHeight: 0 },
  pickerContent: { paddingHorizontal: 20, paddingBottom: 12 },
  summaryWrap: { paddingHorizontal: 20 },
  summary: { backgroundColor: '#F3F5F0', padding: 15, borderRadius: 20, gap: 8 },
  spread: { justifyContent: 'space-between', flexWrap: 'wrap' },
  smallLabel: { ...font('600'), color: Colors.textMuted, fontSize: 10, letterSpacing: 1.1 },
  planAmount: { ...font('600'), color: Colors.text, fontSize: 27, letterSpacing: -0.5, marginTop: 2 },
  remaining: { ...font('600'), color: Colors.text, fontSize: 22, marginTop: 2 },
  track: { height: 4, borderRadius: 4, backgroundColor: '#DDE2D7', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  summaryNote: { ...font('400'), color: Colors.textMuted, fontSize: 11 },
  listHeading: { paddingHorizontal: 20, justifyContent: 'space-between', marginTop: 6 },
  textButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingLeft: 12 },
  editLabel: { ...font('500'), fontSize: 12, color: Colors.text },
  rows: { paddingHorizontal: 20 },
  budgetRow: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  emoji: { width: 34, height: 34, borderRadius: 12, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center' },
  categoryName: { flex: 1, minWidth: 0, minHeight: 40, justifyContent: 'center' },
  name: { ...font('600'), color: Colors.text, fontSize: 14 },
  rowNote: { ...font('400'), fontSize: 10, color: Colors.textMuted, marginTop: 2 },
  amountBox: { flexDirection: 'row', alignItems: 'center', width: 102, backgroundColor: Colors.surface, borderRadius: 12, paddingHorizontal: 10, borderWidth: 1, borderColor: 'transparent' },
  invalid: { borderColor: Colors.overBudget },
  dollar: { ...font('500'), fontSize: 14, color: Colors.textMuted },
  amountInput: { ...font('600'), color: Colors.text, fontSize: 16, minHeight: 40, flex: 1, minWidth: 0, textAlign: 'right' },
  slider: { height: 32, width: '100%', marginTop: 2 },
  pagination: { justifyContent: 'center', gap: 18, paddingVertical: 2 },
  arrow: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.2 },
  pageLabel: { ...font('500'), fontSize: 12, color: Colors.textMuted },
  footer: { paddingHorizontal: 20, paddingTop: 8, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border, backgroundColor: Colors.background },
  footerNote: { ...font('400'), fontSize: 11, color: Colors.textMuted, textAlign: 'center' },
  zeroButton: { minHeight: 32, alignItems: 'center', justifyContent: 'center' },
  zeroText: { ...font('500'), fontSize: 12, color: Colors.text, textDecorationLine: 'underline' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 720, backgroundColor: Colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, gap: 10 },
  handle: { width: 32, height: 4, borderRadius: 4, backgroundColor: Colors.surfaceStrong, alignSelf: 'center', marginTop: 12 },
  sheetHeader: { justifyContent: 'space-between' },
  sheetTitle: { ...font('600'), fontSize: 23, color: Colors.text },
  editorContent: { gap: 12, paddingBottom: 16 },
  editorRow: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  editorToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  editorFields: { gap: 14, paddingBottom: 14 },
  nameInput: { backgroundColor: Colors.surface, padding: 12, borderRadius: Radius.sm, minHeight: 44, fontSize: 16, color: Colors.text },
});
