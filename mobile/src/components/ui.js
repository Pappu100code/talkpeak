import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SERIF, useTheme } from '../theme';

export function Title({ children, style }) {
  const t = useTheme();
  return <Text style={[{ fontFamily: SERIF, fontSize: 28, color: t.ink, marginBottom: 4 }, style]}>{children}</Text>;
}

export function H2({ children, style }) {
  const t = useTheme();
  return <Text style={[{ fontFamily: SERIF, fontSize: 19, color: t.ink, marginBottom: 10 }, style]}>{children}</Text>;
}

export function Muted({ children, style, small }) {
  const t = useTheme();
  return <Text style={[{ color: t.muted, fontSize: small ? 12.5 : 14, lineHeight: small ? 18 : 20 }, style]}>{children}</Text>;
}

export function Label({ children }) {
  const t = useTheme();
  return <Text style={{ color: t.ink2, fontWeight: '500', marginTop: 14, marginBottom: 6 }}>{children}</Text>;
}

export function Card({ children, style }) {
  const t = useTheme();
  return <View style={[{ backgroundColor: t.surface, borderColor: t.line, borderWidth: 1, borderRadius: 14, padding: 16, marginBottom: 14 }, style]}>{children}</View>;
}

export function Button({ title, onPress, kind = 'primary', disabled, style, small }) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.accent : kind === 'dark' ? t.ink : 'transparent';
  const fg = kind === 'primary' ? t.onAccent : kind === 'dark' ? t.bg : kind === 'danger' ? t.err : t.ink;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          borderColor: kind === 'ghost' || kind === 'danger' ? t.line2 : 'transparent',
          borderWidth: 1,
          borderRadius: 11,
          paddingVertical: small ? 7 : 12,
          paddingHorizontal: small ? 12 : 16,
          alignItems: 'center',
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      <Text style={{ color: fg, fontWeight: '600', fontSize: small ? 13 : 15 }}>{title}</Text>
    </Pressable>
  );
}

export function Input(props) {
  const t = useTheme();
  return (
    <TextInput
      placeholderTextColor={t.muted}
      {...props}
      style={[{ borderWidth: 1, borderColor: t.line2, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, color: t.ink, backgroundColor: t.surface, fontSize: 15 }, props.style]}
    />
  );
}

export function Segmented({ options, value, onChange }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: t.bg2, borderRadius: 11, padding: 3 }}>
      {options.map(([v, label]) => {
        const on = v === value;
        return (
          <Pressable
            key={v}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => onChange(v)}
            style={{ flex: 1, paddingVertical: 9, borderRadius: 8, alignItems: 'center', backgroundColor: on ? (t.dark ? '#3D3C38' : '#FFFFFF') : 'transparent' }}
          >
            <Text style={{ color: on ? t.ink : t.ink2, fontWeight: on ? '600' : '400' }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({ text, tone = 'neutral' }) {
  const t = useTheme();
  const map = { ok: [t.okSoft, t.ok], accent: [t.accentSoft, t.accent], neutral: [t.bg2, t.ink2], bad: [t.errSoft, t.err] };
  const [bg, fg] = map[tone];
  return <Text style={{ backgroundColor: bg, color: fg, fontSize: 11, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' }}>{text}</Text>;
}

export function SelectField({ label, value, options, onChange, searchable }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const current = options.find((o) => o.value === value);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return options;
    const hits = options.filter((o) => o.label.toLowerCase().includes(s));
    return [...hits.filter((o) => o.label.toLowerCase().startsWith(s)), ...hits.filter((o) => !o.label.toLowerCase().startsWith(s))];
  }, [q, options]);

  return (
    <View>
      {label ? <Label>{label}</Label> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => { setQ(''); setOpen(true); }}
        style={({ pressed }) => [styles.field, { borderColor: t.line2, backgroundColor: t.surface, opacity: pressed ? 0.85 : 1 }]}
      >
        <Text numberOfLines={1} style={{ color: t.ink, fontSize: 15, flex: 1 }}>{current ? current.label : 'Choose…'}</Text>
        <Text style={{ color: t.muted, fontSize: 13 }}>▾</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} />
        <View style={[styles.sheet, { backgroundColor: t.surface, borderColor: t.line, paddingBottom: insets.bottom + 8 }]}>
          <View style={[styles.grabber, { backgroundColor: t.line2 }]} />
          {label ? <Text style={{ color: t.ink, fontWeight: '600', fontSize: 16, marginBottom: 8 }}>{label}</Text> : null}
          {searchable ? <Input value={q} onChangeText={setQ} placeholder="Search" autoFocus style={{ marginBottom: 8 }} /> : null}
          <FlatList
            data={shown}
            keyExtractor={(o) => o.value}
            keyboardShouldPersistTaps="handled"
            style={{ maxHeight: 420 }}
            renderItem={({ item }) => {
              const on = item.value === value;
              return (
                <Pressable
                  onPress={() => { onChange(item.value); setOpen(false); }}
                  style={({ pressed }) => [styles.option, { backgroundColor: pressed ? t.bg2 : 'transparent' }]}
                >
                  <Text style={{ width: 22, color: t.accent, fontWeight: '700' }}>{on ? '✓' : ''}</Text>
                  <Text style={{ flex: 1, color: t.ink, fontSize: 15, fontWeight: on ? '600' : '400' }} numberOfLines={1}>{item.label}</Text>
                  {item.note ? <Text style={{ color: t.muted, fontSize: 12 }}>{item.note}</Text> : null}
                </Pressable>
              );
            }}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, gap: 8 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, paddingHorizontal: 16, paddingTop: 8 },
  grabber: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 12 },
  option: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 6, borderRadius: 8 },
});
