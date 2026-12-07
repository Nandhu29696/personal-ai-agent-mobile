import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius } from '@/core/theme';

/**
 * A 6-digit code as six boxes. One real (invisible) text field sits over them, so typing,
 * pasting and the phone's "code from SMS / email" suggestion all work as in a normal field.
 */
export function CodeInput({ value, onChange, onSubmit, label, autoFocus, invalid, length = 6 }: {
  value: string;
  onChange: (digits: string) => void;
  /** Called with the digits once all are entered (or on Enter). */
  onSubmit?: (digits: string) => void;
  label: string;
  autoFocus?: boolean;
  invalid?: boolean;
  length?: number;
}) {
  const field = useRef<React.ElementRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(!!autoFocus);
  const digits = value.replace(/\D/g, '').slice(0, length);
  const active = Math.min(digits.length, length - 1);

  return (
    <Pressable onPress={() => field.current?.focus()} style={styles.row} accessible={false}>
      {Array.from({ length }, (_, i) => {
        const on = focused && i === active;
        return (
          <View key={i} style={[styles.box, on && styles.boxOn, invalid && styles.boxInvalid]}>
            <Text style={styles.digit}>{digits[i] ?? ''}</Text>
            {on && !digits[i] && <View style={styles.caret} />}
          </View>
        );
      })}
      <TextInput
        ref={field}
        value={digits}
        onChangeText={(v) => {
          const next = v.replace(/\D/g, '').slice(0, length);
          onChange(next);
          if (next.length === length) onSubmit?.(next);
        }}
        keyboardType="number-pad"
        inputMode="numeric"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={length + 2}
        autoFocus={autoFocus}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSubmitEditing={() => { if (digits.length === length) onSubmit?.(digits); }}
        caretHidden
        accessibilityLabel={label}
        style={styles.field}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, position: 'relative' },
  box: {
    flex: 1, minWidth: 0, height: 56, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.line,
    backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center',
  },
  boxOn: { borderColor: colors.accent },
  boxInvalid: { borderColor: colors.danger },
  digit: { fontSize: 24, fontWeight: '700', color: colors.fg },
  caret: { position: 'absolute', width: 2, height: 24, borderRadius: 1, backgroundColor: colors.accent },
  // Over the boxes and transparent: it takes the taps, the typing and the paste.
  field: { ...StyleSheet.absoluteFill, opacity: 0.02, color: 'transparent', fontSize: 16 },
});
