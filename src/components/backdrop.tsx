import { useIsFocused } from 'expo-router';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';

import { SkyEffects } from '@/components/sky-effects';
import { type Sky, useSky } from '@/core/sky';
import { colors } from '@/core/theme';

/**
 * The sky behind every page: colours here, moving effects in sky-effects. It follows the time of day and the weather at your primary
 * place (see core/sky.ts): peach at dawn, blue and pink by day, apricot and lilac in the
 * evening, muted indigo at night; greyer when cloudy, slate in rain, icy in snow, amber in heat.
 * Every screen draws its own copy behind its content, so screens stay opaque: a screen kept
 * alive underneath (another tab, the previous page) never shows through the one on top.
 *
 * Web: a CSS gradient pinned to the window (position fixed), so it looks identical and
 * seamless on every page. Phone: no gradient library is bundled, so each glow is a stack of
 * circles whose opacity falls off towards the edge, which reads as a soft radial gradient.
 */
const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

const webGradient = ([tl, tr, br, bl]: Sky['glows']) => [
  `radial-gradient(1100px 700px at 0% 0%, ${rgba(tl, 0.85)}, transparent 60%)`,
  `radial-gradient(900px 600px at 100% 0%, ${rgba(tr, 0.75)}, transparent 60%)`,
  `radial-gradient(1200px 800px at 100% 100%, ${rgba(br, 0.9)}, transparent 60%)`,
  `radial-gradient(900px 700px at 0% 100%, ${rgba(bl, 0.9)}, transparent 60%)`,
].join(', ');

const PLACES = [
  { size: 620, top: -220, left: -200 }, // top left
  { size: 560, top: -120, right: -240 }, // top right
  { size: 680, bottom: -300, right: -180 }, // bottom right
  { size: 520, bottom: -260, left: -220 }, // bottom left
] as const;
const RINGS = 9;

function Glow({ color, size, ...pos }: { color: string; size: number; top?: number; left?: number; right?: number; bottom?: number }) {
  return (
    <View pointerEvents="none" style={[styles.glow, { width: size, height: size, ...pos }]}>
      {Array.from({ length: RINGS }, (_, i) => {
        const d = size * (1 - i / RINGS);
        return (
          <View key={i} style={{
            position: 'absolute', width: d, height: d, borderRadius: d / 2,
            backgroundColor: color, opacity: 0.11, left: (size - d) / 2, top: (size - d) / 2,
          }} />
        );
      })}
    </View>
  );
}

export function Backdrop() {
  const sky = useSky();
  if (Platform.OS === 'web') {
    // position: fixed, backgroundImage and transition are passed straight to the browser.
    const web = { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: sky.base,
      backgroundImage: webGradient(sky.glows), transition: 'background-color 1.2s ease' } as unknown as ViewStyle;
    return (
      <View pointerEvents="none" style={web} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SkyEffects sky={sky} />
      </View>
    );
  }
  return <PhoneBackdrop sky={sky} />;
}

function PhoneBackdrop({ sky }: { sky: Sky }) {
  // Screens kept alive underneath (other tabs, the page you came from) each have a copy:
  // only the one in front moves, so hidden skies don't keep animating stars and rain.
  const focused = useIsFocused();
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: sky.base, overflow: 'hidden' }]}>
      {PLACES.map((p, i) => <Glow key={i} color={sky.glows[i]} {...p} />)}
      {focused && <SkyEffects sky={sky} />}
    </View>
  );
}

/** Page CSS: the plain base colour, for the moment before the first screen paints. */
export const WEB_BACKGROUND = `
  html, body, #root { min-height: 100%; }
  body { background: ${colors.pageBase}; }
`;

const styles = StyleSheet.create({
  glow: { position: 'absolute' },
});
