import type { TextStyle } from 'react-native';

/**
 * Design tokens for the Budget Visualizer.
 *
 * Visual direction is modelled on mobbin.com's landing page: a pure white
 * canvas, near-black type with a single muted gray for secondary text, cards
 * that are nothing more than a light gray tint with large radii (no borders,
 * no shadows), full-pill black buttons, and tight, heavy headlines.
 *
 * Semantic colours communicate pace and budget status: green within budget,
 * amber approaching, and muted red over budget. Keep them informational and
 * pair them with text so colour is never the only signal.
 */
export const Colors = {
  /** Page canvas. */
  background: '#FFFFFF',
  /** Cards / tinted slabs — rgba(64,64,64,0.06) on white. */
  surface: '#F4F4F4',
  /** Secondary buttons, segmented-control track — rgba(64,64,64,0.08). */
  surfaceStrong: '#EDEDED',
  /** Hairline separators. */
  border: 'rgba(64,64,64,0.08)',

  text: '#141414',
  textMuted: '#707070',
  textTertiary: '#878787',

  /** Primary action: black pill, white label. */
  primary: '#141414',
  onPrimary: '#FFFFFF',
  primarySoft: '#EDEDED',

  onPace: '#2E8B5F',
  onPaceSoft: '#E9F3ED',
  overBudget: '#B94040',
  overBudgetSoft: '#F8EAEA',
  approaching: '#C47F17',
  approachingSoft: '#FBF1E1',

  fixed: '#707070',
  fixedSoft: '#EDEDED',
  elastic: '#141414',
  elasticSoft: '#EDEDED',
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
};

/** Mobbin: 9999 for anything clickable, 24 for cards, 32 for big slabs, 8 for thumbnails. */
export const Radius = {
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
  pill: 9999,
};

export const FontSize = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 20,
  xl: 32,
  xxl: 40,
};

/**
 * Inter Tight stands in for Mobbin's Saans. Custom fonts in React Native need
 * one family name per weight, so use `font('600')` instead of `fontWeight`.
 */
export const Fonts = {
  '400': 'InterTight_400Regular',
  '500': 'InterTight_500Medium',
  '600': 'InterTight_600SemiBold',
  '700': 'InterTight_700Bold',
} as const;

export type FontWeight = keyof typeof Fonts;

export function font(weight: FontWeight): Pick<TextStyle, 'fontFamily'> {
  return { fontFamily: Fonts[weight] };
}

/**
 * Mobbin's tracking rule: display sizes get negative letter-spacing,
 * 16px-and-below UI text gets a touch of positive spacing.
 */
export const Tracking = {
  display: -0.6,
  heading: -0.4,
  title: -0.2,
  ui: 0.2,
};

/** Standard control height for buttons and inputs. */
export const ControlHeight = 44;
