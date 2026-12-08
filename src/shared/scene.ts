export type IllustrationId =
  | 'food-bowl'
  | 'map-route'
  | 'album-cover'
  | 'barcode'
  | 'sparkline'
  | 'weather-sky'
  | 'video-thumb';

export type IconName =
  | 'arrow-left'
  | 'arrow-right'
  | 'bell'
  | 'bookmark'
  | 'calendar'
  | 'check'
  | 'chevron-right'
  | 'clock'
  | 'credit-card'
  | 'edit'
  | 'flame'
  | 'heart'
  | 'home'
  | 'lock'
  | 'map-pin'
  | 'menu'
  | 'message'
  | 'pause'
  | 'play'
  | 'plus'
  | 'search'
  | 'send'
  | 'settings'
  | 'share'
  | 'shield'
  | 'shopping-bag'
  | 'skip-forward'
  | 'sparkles'
  | 'star'
  | 'sun'
  | 'train'
  | 'trash'
  | 'user'
  | 'volume'
  | 'wifi'
  | 'zap';

export type SlotRole =
  | 'header'
  | 'title'
  | 'label'
  | 'secondary-text'
  | 'price'
  | 'cta'
  | 'icon-action'
  | 'media'
  | 'row-item'
  | 'card'
  | 'input'
  | 'chip'
  | 'badge'
  | 'nav-tab';

export type SinVisualFlag =
  | 'sin-clip'
  | 'sin-overlap'
  | 'sin-typo'
  | 'sin-offedge'
  | 'sin-broken-img'
  | 'sin-stretched'
  | 'sin-wrong-icon'
  | 'sin-duplicate-label'
  | 'sin-low-contrast'
  | 'sin-misaligned'
  | 'sin-mismatched-corners'
  | 'sin-tiny-target'
  | 'sin-wrong-font'
  | 'sin-mixed-align'
  | 'sin-broken-price'
  | 'sin-inverted-hierarchy'
  | 'sin-no-affordance'
  | 'sin-inconsistent-icon';

/** Neutral client render modifier codes (zero answer semantics leaked to client DOM/JSON). */
export type SceneFxCode =
  | 'fx-01'
  | 'fx-02'
  | 'fx-03'
  | 'fx-04'
  | 'fx-05'
  | 'fx-06'
  | 'fx-07'
  | 'fx-08'
  | 'fx-09'
  | 'fx-10'
  | 'fx-11'
  | 'fx-12'
  | 'fx-13'
  | 'fx-14';

export const SIN_FLAG_TO_FX: Partial<Record<SinVisualFlag, SceneFxCode>> = {
  'sin-clip': 'fx-01',
  'sin-overlap': 'fx-02',
  'sin-offedge': 'fx-03',
  'sin-broken-img': 'fx-04',
  'sin-stretched': 'fx-05',
  'sin-low-contrast': 'fx-06',
  'sin-misaligned': 'fx-07',
  'sin-mismatched-corners': 'fx-08',
  'sin-tiny-target': 'fx-09',
  'sin-wrong-font': 'fx-10',
  'sin-mixed-align': 'fx-11',
  'sin-inverted-hierarchy': 'fx-12',
  'sin-no-affordance': 'fx-13',
  'sin-inconsistent-icon': 'fx-14',
};

export type ProductPaletteId =
  | 'warm-stone'
  | 'ledger-slate'
  | 'studio-obsidian'
  | 'transit-board'
  | 'botanical-mint'
  | 'sky-daylight'
  | 'midnight-cobalt'
  | 'editorial-mono';

export interface ProductPalette {
  id: ProductPaletteId;
  name: string;
  polarity: 'light' | 'dark';
  bg: string;
  surface: string;
  surfaceSubtle: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  danger: string;
  success: string;
  warning: string;
  lowContrastText: string;
}

export const PRODUCT_PALETTES: Record<ProductPaletteId, ProductPalette> = {
  'warm-stone': {
    id: 'warm-stone',
    name: 'Warm Stone',
    polarity: 'light',
    bg: '#F7F5F0',
    surface: '#FFFFFF',
    surfaceSubtle: '#F1EEE7',
    border: '#E5E0D5',
    textPrimary: '#181614',
    textSecondary: '#57524C',
    textMuted: '#6A635B',
    accent: '#181614',
    accentText: '#FFFFFF',
    accentSoft: '#EDE9DF',
    danger: '#C8281E',
    success: '#166534',
    warning: '#9A5B00',
    lowContrastText: '#BDB6AA',
  },
  'ledger-slate': {
    id: 'ledger-slate',
    name: 'Ledger Slate',
    polarity: 'light',
    bg: '#F1F5F9',
    surface: '#FFFFFF',
    surfaceSubtle: '#F8FAFC',
    border: '#DCE4EE',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#5B6779',
    accent: '#1D4ED8',
    accentText: '#FFFFFF',
    accentSoft: '#DBEAFE',
    danger: '#B91C1C',
    success: '#15803D',
    warning: '#A16207',
    lowContrastText: '#B7C4D4',
  },
  'studio-obsidian': {
    id: 'studio-obsidian',
    name: 'Studio Obsidian',
    polarity: 'dark',
    bg: '#101115',
    surface: '#191B22',
    surfaceSubtle: '#22252F',
    border: '#2E3240',
    textPrimary: '#F4F4F6',
    textSecondary: '#A8AEBD',
    textMuted: '#989FB0',
    accent: '#E11D48',
    accentText: '#FFFFFF',
    accentSoft: '#3A1926',
    danger: '#FB7185',
    success: '#34D399',
    warning: '#FBBF24',
    lowContrastText: '#454A5C',
  },
  'transit-board': {
    id: 'transit-board',
    name: 'Transit Board',
    polarity: 'dark',
    bg: '#111317',
    surface: '#1A1D24',
    surfaceSubtle: '#232730',
    border: '#2F3542',
    textPrimary: '#F3F4F6',
    textSecondary: '#A1A9B8',
    textMuted: '#959DAE',
    accent: '#F59E0B',
    accentText: '#111317',
    accentSoft: '#342913',
    danger: '#F87171',
    success: '#4ADE80',
    warning: '#FBBF24',
    lowContrastText: '#444C5C',
  },
  'botanical-mint': {
    id: 'botanical-mint',
    name: 'Botanical Mint',
    polarity: 'light',
    bg: '#F2F7F4',
    surface: '#FFFFFF',
    surfaceSubtle: '#EBF3EE',
    border: '#D3E3D9',
    textPrimary: '#112218',
    textSecondary: '#3E5748',
    textMuted: '#4E6B5A',
    accent: '#047857',
    accentText: '#FFFFFF',
    accentSoft: '#D1FAE5',
    danger: '#B91C1C',
    success: '#047857',
    warning: '#A16207',
    lowContrastText: '#A6BEB0',
  },
  'sky-daylight': {
    id: 'sky-daylight',
    name: 'Sky Daylight',
    polarity: 'light',
    bg: '#EEF4FB',
    surface: '#FFFFFF',
    surfaceSubtle: '#F5F8FD',
    border: '#D6E2F1',
    textPrimary: '#0F1B2D',
    textSecondary: '#44556E',
    textMuted: '#586A85',
    accent: '#1D4ED8',
    accentText: '#FFFFFF',
    accentSoft: '#DBEAFE',
    danger: '#DC2626',
    success: '#15803D',
    warning: '#A16207',
    lowContrastText: '#AABED6',
  },
  'midnight-cobalt': {
    id: 'midnight-cobalt',
    name: 'Midnight Cobalt',
    polarity: 'dark',
    bg: '#0B1324',
    surface: '#152036',
    surfaceSubtle: '#1D2B46',
    border: '#2A3B5C',
    textPrimary: '#F1F5F9',
    textSecondary: '#A5B4CB',
    textMuted: '#96A7C0',
    accent: '#0369A1',
    accentText: '#FFFFFF',
    accentSoft: '#163552',
    danger: '#FB7185',
    success: '#34D399',
    warning: '#FBBF24',
    lowContrastText: '#3C5076',
  },
  'editorial-mono': {
    id: 'editorial-mono',
    name: 'Editorial Mono',
    polarity: 'light',
    bg: '#F8F8F9',
    surface: '#FFFFFF',
    surfaceSubtle: '#F1F1F3',
    border: '#E1E1E6',
    textPrimary: '#141416',
    textSecondary: '#52525B',
    textMuted: '#666670',
    accent: '#141416',
    accentText: '#FFFFFF',
    accentSoft: '#E4E4E8',
    danger: '#DC2626',
    success: '#15803D',
    warning: '#A16207',
    lowContrastText: '#B7B7C0',
  },
};

export function getProductPalette(id: ProductPaletteId): ProductPalette {
  return PRODUCT_PALETTES[id];
}

export type SpacingToken = 'none' | 'xs' | 'sm' | 'md' | 'lg';
export type SurfaceToken = 'none' | 'card' | 'subtle' | 'accent';
export type RadiusToken = 'none' | 'sm' | 'md' | 'lg';
export type TextTone =
  | 'primary'
  | 'secondary'
  | 'muted'
  | 'accent'
  | 'danger'
  | 'success'
  | 'onAccent';

export interface SceneNodeBase {
  id: string;
  role?: SlotRole | undefined;
  location?: string | undefined;
  sinFlags?: SinVisualFlag[] | undefined;
  fx?: SceneFxCode[] | undefined;
}

export interface ScreenNode extends SceneNodeBase {
  type: 'screen';
  title?: string | undefined;
  subtitle?: string | undefined;
  leadingIcon?: IconName | undefined;
  trailingIcon?: IconName | undefined;
  children: SceneNode[];
}

export interface StackNode extends SceneNodeBase {
  type: 'stack';
  gap?: SpacingToken | undefined;
  padding?: SpacingToken | undefined;
  surface?: SurfaceToken | undefined;
  radius?: RadiusToken | undefined;
  align?: 'start' | 'center' | 'end' | 'stretch' | undefined;
  children: SceneNode[];
}

export interface RowNode extends SceneNodeBase {
  type: 'row';
  gap?: SpacingToken | undefined;
  padding?: SpacingToken | undefined;
  surface?: SurfaceToken | undefined;
  radius?: RadiusToken | undefined;
  align?: 'start' | 'center' | 'end' | 'baseline' | undefined;
  justify?: 'start' | 'between' | 'end' | 'center' | undefined;
  wrap?: boolean | undefined;
  children: SceneNode[];
}

export interface GridNode extends SceneNodeBase {
  type: 'grid';
  columns?: 2 | 3 | undefined;
  gap?: SpacingToken | undefined;
  padding?: SpacingToken | undefined;
  surface?: SurfaceToken | undefined;
  radius?: RadiusToken | undefined;
  children: SceneNode[];
}

export interface ListNode extends SceneNodeBase {
  type: 'list';
  divided?: boolean | undefined;
  surface?: SurfaceToken | undefined;
  radius?: RadiusToken | undefined;
  padding?: SpacingToken | undefined;
  children: SceneNode[];
}

export interface TextNode extends SceneNodeBase {
  type: 'text';
  text: string;
  variant?: 'title' | 'heading' | 'body' | 'caption' | 'label' | 'price' | 'mono' | undefined;
  tone?: TextTone | undefined;
  align?: 'left' | 'center' | 'right' | undefined;
  weight?: 'normal' | 'medium' | 'semibold' | 'bold' | undefined;
  truncate?: boolean | undefined;
}

export interface ButtonNode extends SceneNodeBase {
  type: 'button';
  label: string;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | undefined;
  size?: 'sm' | 'md' | 'lg' | undefined;
  fullWidth?: boolean | undefined;
  icon?: IconName | undefined;
  disabled?: boolean | undefined;
}

export interface IconNode extends SceneNodeBase {
  type: 'icon';
  name: IconName;
  size?: 'xs' | 'sm' | 'md' | 'lg' | undefined;
  tone?: TextTone | undefined;
  interactive?: boolean | undefined;
  label?: string | undefined;
  containerSurface?: 'none' | 'subtle' | 'accent' | undefined;
}

export interface ImageNode extends SceneNodeBase {
  type: 'image';
  art: IllustrationId;
  caption?: string | undefined;
  aspect?: 'square' | 'wide' | 'banner' | 'tall' | undefined;
  radius?: RadiusToken | undefined;
}

export interface InputNode extends SceneNodeBase {
  type: 'input';
  label?: string | undefined;
  value: string;
  placeholder?: string | undefined;
  error?: string | undefined;
  leadingIcon?: IconName | undefined;
  trailingIcon?: IconName | undefined;
}

export interface ChipNode extends SceneNodeBase {
  type: 'chip';
  label: string;
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | undefined;
  icon?: IconName | undefined;
  active?: boolean | undefined;
}

export interface AvatarNode extends SceneNodeBase {
  type: 'avatar';
  initials: string;
  name?: string | undefined;
  size?: 'sm' | 'md' | 'lg' | undefined;
  status?: 'online' | 'offline' | 'none' | undefined;
}

export interface DividerNode extends SceneNodeBase {
  type: 'divider';
  label?: string | undefined;
  dashed?: boolean | undefined;
}

export interface SpacerNode extends SceneNodeBase {
  type: 'spacer';
  size?: 'xs' | 'sm' | 'md' | 'lg' | undefined;
}

export interface ToggleNode extends SceneNodeBase {
  type: 'toggle';
  label: string;
  description?: string | undefined;
  checked: boolean;
}

export interface ProgressNode extends SceneNodeBase {
  type: 'progress';
  label?: string | undefined;
  valueLabel?: string | undefined;
  value: number;
  max?: number | undefined;
  tone?: 'accent' | 'success' | 'warning' | undefined;
}

export interface TabsNode extends SceneNodeBase {
  type: 'tabs';
  items: Array<{ id: string; label: string; icon?: IconName | undefined }>;
  activeId: string;
}

export type SceneNode =
  | ScreenNode
  | StackNode
  | RowNode
  | GridNode
  | ListNode
  | TextNode
  | ButtonNode
  | IconNode
  | ImageNode
  | InputNode
  | ChipNode
  | AvatarNode
  | DividerNode
  | SpacerNode
  | ToggleNode
  | ProgressNode
  | TabsNode;

export interface ProductScene {
  archetypeId: string;
  productName: string;
  category: string;
  paletteId: ProductPaletteId;
  root: ScreenNode;
}

export interface ProductArchetype {
  archetypeId: string;
  productName: string;
  category: string;
  palettes: [ProductPaletteId, ProductPaletteId];
  root: ScreenNode;
}
