import type { CSSProperties } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Bookmark,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  CreditCard,
  Edit3,
  Flame,
  Heart,
  Home,
  Lock,
  MapPin,
  Menu,
  MessageCircle,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  Settings,
  Share2,
  Shield,
  ShoppingBag,
  SkipForward,
  Sparkles,
  Star,
  Sun,
  Train,
  Trash2,
  User,
  Volume2,
  Wifi,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import {
  SIN_FLAG_TO_FX,
  type IconName,
  type ProductPalette,
  type RadiusToken,
  type SceneFxCode,
  type SceneNode,
  type SpacingToken,
  type SurfaceToken,
  type TextTone,
} from '../../shared/scene';
import { RedPenOval } from '../components/ProofMarks';
import { ProductIllustration } from './illustrations';

const ICON_MAP: Record<IconName, LucideIcon> = {
  'arrow-left': ArrowLeft,
  'arrow-right': ArrowRight,
  bell: Bell,
  bookmark: Bookmark,
  calendar: Calendar,
  check: Check,
  'chevron-right': ChevronRight,
  clock: Clock,
  'credit-card': CreditCard,
  edit: Edit3,
  flame: Flame,
  heart: Heart,
  home: Home,
  lock: Lock,
  'map-pin': MapPin,
  menu: Menu,
  message: MessageCircle,
  pause: Pause,
  play: Play,
  plus: Plus,
  search: Search,
  send: Send,
  settings: Settings,
  share: Share2,
  shield: Shield,
  'shopping-bag': ShoppingBag,
  'skip-forward': SkipForward,
  sparkles: Sparkles,
  star: Star,
  sun: Sun,
  train: Train,
  trash: Trash2,
  user: User,
  volume: Volume2,
  wifi: Wifi,
  zap: Zap,
};

export interface RenderContext {
  palette: ProductPalette;
  archetypeId?: string | undefined;
  foundSinIds?: ReadonlySet<string> | undefined;
  foundSinOrder?: ReadonlyMap<string, number> | undefined;
  coachSinId?: string | undefined;
  missedNid?: string | undefined;
  symbolsMode?: boolean | undefined;
  compact?: boolean | undefined;
  interactive?: boolean | undefined;
}

const GAP_CLASSES: Record<SpacingToken, string> = {
  none: 'gap-0',
  xs: 'gap-1',
  sm: 'gap-2',
  md: 'gap-3',
  lg: 'gap-4',
};

const PAD_CLASSES: Record<SpacingToken, string> = {
  none: 'p-0',
  xs: 'p-1.5',
  sm: 'p-2.5',
  md: 'p-3.5',
  lg: 'p-4',
};

const RADIUS_CLASSES: Record<RadiusToken, string> = {
  none: 'rounded-none',
  sm: 'rounded-md',
  md: 'rounded-xl',
  lg: 'rounded-2xl',
};

const SPACER_CLASSES: Record<SpacingToken, string> = {
  none: 'h-0',
  xs: 'h-1.5',
  sm: 'h-3',
  md: 'h-4',
  lg: 'h-6',
};

const FX_CLASS_CODES = new Set<SceneFxCode>([
  'fx-01',
  'fx-02',
  'fx-03',
  'fx-07',
  'fx-08',
  'fx-09',
  'fx-10',
  'fx-11',
  'fx-12',
  'fx-13',
  'fx-14',
]);

function resolveNodeFx(node: SceneNode): SceneFxCode[] | undefined {
  if (node.fx && node.fx.length > 0) return node.fx;
  if (!node.sinFlags || node.sinFlags.length === 0) return undefined;
  const out: SceneFxCode[] = [];
  for (const flag of node.sinFlags) {
    const code = SIN_FLAG_TO_FX[flag];
    if (code) out.push(code);
  }
  return out.length > 0 ? out : undefined;
}

function hasFx(fx: readonly SceneFxCode[] | undefined, code: SceneFxCode): boolean {
  return Boolean(fx?.includes(code));
}

function fxClasses(fx: readonly SceneFxCode[] | undefined): string {
  if (!fx || fx.length === 0) return '';
  return fx.filter((code) => FX_CLASS_CODES.has(code)).join(' ');
}

function resolveToneColor(
  palette: ProductPalette,
  tone: TextTone = 'primary',
  lowContrast = false,
): string {
  if (lowContrast) return palette.lowContrastText;
  switch (tone) {
    case 'primary':
      return palette.textPrimary;
    case 'secondary':
      return palette.textSecondary;
    case 'muted':
      return palette.textMuted;
    case 'accent':
      return palette.accent;
    case 'danger':
      return palette.danger;
    case 'success':
      return palette.success;
    case 'onAccent':
      return palette.accentText;
  }
}

function resolveSurfaceStyle(
  palette: ProductPalette,
  surface: SurfaceToken = 'none',
): CSSProperties {
  switch (surface) {
    case 'none':
      return {};
    case 'card':
      return {
        backgroundColor: palette.surface,
        border: `1px solid ${palette.border}`,
      };
    case 'subtle':
      return {
        backgroundColor: palette.surfaceSubtle,
        border: `1px solid ${palette.border}`,
      };
    case 'accent':
      return {
        backgroundColor: palette.accentSoft,
        border: `1px solid ${palette.border}`,
      };
  }
}

function ovalVariantForId(id: string): 0 | 1 | 2 {
  let sum = 0;
  for (let i = 0; i < id.length; i += 1) sum += id.charCodeAt(i);
  return (sum % 3) as 0 | 1 | 2;
}

function interactiveProps(
  ctx: RenderContext,
  node: SceneNode,
  alwaysInteractive: boolean = false,
): { readonly tabIndex: 0; readonly role: 'button' } | Record<string, never> {
  if (!ctx.interactive) return {};
  if (!alwaysInteractive && !node.role) return {};
  return { tabIndex: 0, role: 'button' };
}

function SinOvalMark({ node, ctx }: { node: SceneNode; ctx: RenderContext }) {
  const isFound = Boolean(ctx.foundSinIds?.has(node.id));
  const isCoach = ctx.coachSinId === node.id;
  if (!isFound && !isCoach) return null;

  const order = ctx.foundSinOrder?.get(node.id);
  const tag = ctx.symbolsMode
    ? order
      ? `S${order}`
      : isCoach
        ? 'TAP'
        : 'SIN'
    : undefined;

  return (
    <RedPenOval
      variant={ovalVariantForId(node.id)}
      animated={!ctx.compact}
      tag={tag}
      tagPosition={node.type === 'icon' ? 'bottom-left' : 'top-left'}
      className="absolute -inset-1.5 w-[calc(100%+12px)] h-[calc(100%+12px)] z-20"
    />
  );
}

export function MockIcon({
  name,
  size = 16,
  strokeWidth = 1.9,
  color,
  fill = 'none',
  className = '',
}: {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  color?: string | undefined;
  fill?: string;
  className?: string;
}) {
  const IconComp = ICON_MAP[name];
  return (
    <IconComp
      size={size}
      strokeWidth={strokeWidth}
      color={color}
      fill={fill}
      aria-hidden="true"
      className={className}
    />
  );
}

/**
 * Renders any node from the 17-primitive Scene AST with `data-nid` and visual sin flags.
 */
export function SceneNodeView({ node, ctx }: { node: SceneNode; ctx: RenderContext }) {
  const { palette } = ctx;
  const fx = resolveNodeFx(node);
  const lowContrast = hasFx(fx, 'fx-06');
  const sClass = fxClasses(fx);
  const marked = Boolean(ctx.foundSinIds?.has(node.id) || ctx.coachSinId === node.id);
  const relClass = marked ? 'relative' : '';
  const missClass = ctx.missedNid === node.id ? 'animate-miss-shake' : '';
  const tapClass = ctx.interactive ? 'kit-tappable' : '';
  const alive = !ctx.compact;

  switch (node.type) {
    case 'screen': {
      const pulseTrailing = alive && node.id === 'ps-screen';
      return (
        <div
          data-nid={node.id}
          style={{
            backgroundColor: palette.bg,
            color: palette.textPrimary,
            fontFamily: 'var(--font-sans)',
          }}
          className={`px-3.5 pb-3.5 pt-1 space-y-2.5 ${relClass} ${missClass}`}
        >
          {(node.title || node.leadingIcon || node.trailingIcon) ? (
            <div
              style={{ borderBottom: `1px solid ${palette.border}` }}
              className="flex items-center justify-between gap-2 pb-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                {node.leadingIcon ? (
                  <span
                    style={{
                      backgroundColor: palette.surfaceSubtle,
                      color: palette.textPrimary,
                    }}
                    className="inline-flex items-center justify-center w-7 h-7 rounded-lg shrink-0"
                  >
                    <MockIcon name={node.leadingIcon} size={14} />
                  </span>
                ) : null}
                <div className="min-w-0">
                  {node.title ? (
                    <div className="text-[13px] font-bold leading-tight truncate">
                      {node.title}
                    </div>
                  ) : null}
                  {node.subtitle ? (
                    <div
                      style={{ color: palette.textSecondary }}
                      className="text-[10.5px] leading-tight truncate"
                    >
                      {node.subtitle}
                    </div>
                  ) : null}
                </div>
              </div>
              {node.trailingIcon ? (
                <span
                  style={{
                    backgroundColor: palette.surfaceSubtle,
                    color: palette.textPrimary,
                  }}
                  className="inline-flex items-center justify-center w-7 h-7 rounded-lg shrink-0"
                >
                  <MockIcon
                    name={node.trailingIcon}
                    size={14}
                    className={pulseTrailing ? 'animate-alive-pulse' : ''}
                  />
                </span>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-2.5">
            {node.children.map((child) => (
              <SceneNodeView key={child.id} node={child} ctx={ctx} />
            ))}
          </div>
          <SinOvalMark node={node} ctx={ctx} />
        </div>
      );
    }

    case 'stack': {
      const align =
        node.align === 'center'
          ? 'items-center'
          : node.align === 'end'
            ? 'items-end'
            : node.align === 'start'
              ? 'items-start'
              : 'items-stretch';
      return (
        <div
          data-nid={node.id}
          {...interactiveProps(ctx, node)}
          style={resolveSurfaceStyle(palette, node.surface)}
          className={`min-w-0 flex flex-col ${align} ${GAP_CLASSES[node.gap ?? 'sm']} ${PAD_CLASSES[node.padding ?? 'none']} ${RADIUS_CLASSES[node.radius ?? 'md']} ${relClass} ${sClass}`}
        >
          {node.children.map((child) => (
            <SceneNodeView key={child.id} node={child} ctx={ctx} />
          ))}
          <SinOvalMark node={node} ctx={ctx} />
        </div>
      );
    }

    case 'row': {
      const align =
        node.align === 'start'
          ? 'items-start'
          : node.align === 'end'
            ? 'items-end'
            : node.align === 'baseline'
              ? 'items-baseline'
              : 'items-center';
      const justify =
        node.justify === 'between'
          ? 'justify-between'
          : node.justify === 'end'
            ? 'justify-end'
            : node.justify === 'center'
              ? 'justify-center'
              : 'justify-start';
      const rowInteractive = node.role === 'row-item' || node.role === 'card' ? tapClass : '';
      return (
        <div
          data-nid={node.id}
          {...interactiveProps(ctx, node)}
          style={resolveSurfaceStyle(palette, node.surface)}
          className={`min-w-0 flex ${node.wrap ? 'flex-wrap' : 'flex-nowrap'} ${align} ${justify} ${GAP_CLASSES[node.gap ?? 'sm']} ${PAD_CLASSES[node.padding ?? 'none']} ${RADIUS_CLASSES[node.radius ?? 'md']} ${relClass} ${rowInteractive} ${missClass} ${sClass}`}
        >
          {node.children.map((child) => (
            <SceneNodeView key={child.id} node={child} ctx={ctx} />
          ))}
          <SinOvalMark node={node} ctx={ctx} />
        </div>
      );
    }

    case 'grid': {
      const cols = node.columns === 3 ? 'grid-cols-3' : 'grid-cols-2';
      return (
        <div
          data-nid={node.id}
          style={resolveSurfaceStyle(palette, node.surface)}
          className={`grid ${cols} ${GAP_CLASSES[node.gap ?? 'sm']} ${PAD_CLASSES[node.padding ?? 'none']} ${RADIUS_CLASSES[node.radius ?? 'md']} ${relClass} ${sClass}`}
        >
          {node.children.map((child) => (
            <SceneNodeView key={child.id} node={child} ctx={ctx} />
          ))}
          <SinOvalMark node={node} ctx={ctx} />
        </div>
      );
    }

    case 'list': {
      const showTypingRow = alive && node.id === 'ct-messages-list';
      return (
        <div
          data-nid={node.id}
          style={resolveSurfaceStyle(palette, node.surface ?? 'card')}
          className={`flex flex-col ${PAD_CLASSES[node.padding ?? 'xs']} ${RADIUS_CLASSES[node.radius ?? 'md']} ${relClass} ${missClass} ${sClass}`}
        >
          {node.children.map((child, idx) => (
            <div
              key={child.id}
              style={
                node.divided && idx > 0
                  ? { borderTop: `1px solid ${palette.border}` }
                  : undefined
              }
              className={idx > 0 && node.divided ? 'pt-2 mt-2' : undefined}
            >
              <SceneNodeView node={child} ctx={ctx} />
            </div>
          ))}
          {showTypingRow ? (
            <div
              style={{ borderTop: `1px solid ${palette.border}`, color: palette.textSecondary }}
              className="pt-2 mt-2 flex items-center gap-2 text-[10.5px]"
            >
              <span className="inline-flex items-center gap-1" aria-hidden="true">
                <span
                  style={{ backgroundColor: palette.accent }}
                  className="w-1.5 h-1.5 rounded-full animate-alive-pulse"
                />
                <span
                  style={{ backgroundColor: palette.accent, animationDelay: '350ms' }}
                  className="w-1.5 h-1.5 rounded-full animate-alive-pulse"
                />
                <span
                  style={{ backgroundColor: palette.accent, animationDelay: '700ms' }}
                  className="w-1.5 h-1.5 rounded-full animate-alive-pulse"
                />
              </span>
              <span>Mina is typing…</span>
            </div>
          ) : null}
          <SinOvalMark node={node} ctx={ctx} />
        </div>
      );
    }

    case 'text': {
      const variantClass =
        node.variant === 'title'
          ? 'text-[16px] font-bold leading-tight tracking-tight'
          : node.variant === 'heading'
            ? 'text-[13px] font-bold leading-snug'
            : node.variant === 'price'
              ? 'text-[12.5px] font-bold font-spec leading-tight'
              : node.variant === 'mono'
                ? 'text-[11px] font-spec leading-tight'
                : node.variant === 'label'
                  ? 'text-[10px] font-semibold uppercase tracking-wider leading-tight'
                  : node.variant === 'caption'
                    ? 'text-[10.5px] leading-snug'
                    : 'text-[12px] leading-snug';
      const weightClass =
        node.weight === 'bold'
          ? 'font-bold'
          : node.weight === 'semibold'
            ? 'font-semibold'
            : node.weight === 'medium'
              ? 'font-medium'
              : node.weight === 'normal'
                ? 'font-normal'
                : '';
      const alignClass =
        node.align === 'center'
          ? 'text-center'
          : node.align === 'right'
            ? 'text-right'
            : 'text-left';

      const showEqualizer = alive && node.id === 'mp-track-title';
      const showTransitDot = alive && node.id === 'td-dep-1-plat';
      return (
        <span
          data-nid={node.id}
          {...interactiveProps(ctx, node)}
          style={{ color: resolveToneColor(palette, node.tone, lowContrast) }}
          className={`block min-w-0 ${variantClass} ${weightClass} ${alignClass} ${node.truncate ? 'truncate' : ''} ${relClass} ${missClass} ${sClass}`}
        >
          {showEqualizer || showTransitDot ? (
            <span className="inline-flex items-center gap-1.5 max-w-full">
              {showTransitDot ? (
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: palette.success }}
                  className="w-1.5 h-1.5 rounded-full animate-alive-pulse shrink-0"
                />
              ) : null}
              <span className={node.truncate ? 'truncate' : undefined}>{node.text}</span>
              {showEqualizer ? (
                <svg
                  aria-hidden="true"
                  width="14"
                  height="12"
                  viewBox="0 0 14 12"
                  className="shrink-0"
                  fill="none"
                >
                  <rect x="1" y="4" width="2.5" height="8" rx="1" fill={palette.success} className="animate-alive-bar" />
                  <rect x="5.5" y="1" width="2.5" height="11" rx="1" fill={palette.success} className="animate-alive-bar" style={{ animationDelay: '450ms' }} />
                  <rect x="10" y="3" width="2.5" height="9" rx="1" fill={palette.success} className="animate-alive-bar" style={{ animationDelay: '900ms' }} />
                </svg>
              ) : null}
            </span>
          ) : (
            node.text
          )}
          <SinOvalMark node={node} ctx={ctx} />
        </span>
      );
    }

    case 'button': {
      const noAffordance = hasFx(fx, 'fx-13');
      const tiny = hasFx(fx, 'fx-09');
      const variant = node.variant ?? 'primary';

      const bg = noAffordance
        ? 'transparent'
        : variant === 'primary'
          ? palette.accent
          : variant === 'danger'
            ? palette.danger
            : variant === 'secondary'
              ? palette.surfaceSubtle
              : 'transparent';
      const fg = noAffordance
        ? resolveToneColor(palette, 'primary', lowContrast)
        : variant === 'primary'
          ? palette.accentText
          : variant === 'danger'
            ? '#FFFFFF'
            : resolveToneColor(palette, 'primary', lowContrast);
      const border =
        noAffordance || variant === 'primary' || variant === 'danger' || variant === 'ghost'
          ? 'none'
          : `1px solid ${palette.border}`;

      const sizeClass =
        node.size === 'sm'
          ? 'py-1.5 px-2.5 text-[11px]'
          : node.size === 'lg'
            ? 'py-3 px-4 text-[13px]'
            : 'py-2.5 px-3.5 text-[12px]';

      return (
        <div
          data-nid={node.id}
          role="button"
          tabIndex={ctx.interactive ? 0 : undefined}
          style={{
            backgroundColor: bg,
            color: fg,
            border,
          }}
          className={`relative inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold select-none cursor-pointer ${
            node.fullWidth && !tiny ? 'w-full' : 'shrink-0 whitespace-nowrap'
          } ${sizeClass} ${node.disabled ? 'opacity-50' : ''} ${tapClass || 'kit-tappable'} ${missClass} ${sClass}`}
        >
          {node.icon ? <MockIcon name={node.icon} size={tiny ? 11 : 14} /> : null}
          {!tiny ? <span>{node.label}</span> : null}
          <SinOvalMark node={node} ctx={ctx} />
        </div>
      );
    }

    case 'icon': {
      const tiny = hasFx(fx, 'fx-09');
      const inconsistent = hasFx(fx, 'fx-14');
      const iconPx = tiny ? 11 : node.size === 'lg' ? 18 : node.size === 'md' ? 16 : node.size === 'xs' ? 12 : 14;
      const boxClass = tiny
        ? 'w-5 h-5'
        : node.size === 'lg'
          ? 'w-9 h-9'
          : node.size === 'md'
            ? 'w-8 h-8'
            : 'w-7 h-7';
      const bg =
        node.containerSurface === 'accent'
          ? palette.accentSoft
          : node.containerSurface === 'subtle'
            ? palette.surfaceSubtle
            : 'transparent';
      const fg = resolveToneColor(palette, node.tone ?? 'primary', lowContrast);

      const iconAlive = alive && node.id === 'rs-msg-driver';
      return (
        <span
          data-nid={node.id}
          {...interactiveProps(ctx, node, Boolean(node.interactive))}
          aria-label={node.label}
          style={{ backgroundColor: bg, color: fg }}
          className={`relative inline-flex items-center justify-center rounded-lg shrink-0 ${boxClass} ${
            node.interactive ? `cursor-pointer ${tapClass || 'kit-tappable'}` : ''
          } ${missClass} ${sClass}`}
        >
          <MockIcon
            name={node.name}
            size={iconPx}
            strokeWidth={inconsistent ? 3 : 1.9}
            fill={inconsistent ? fg : 'none'}
          />
          {iconAlive ? (
            <span
              aria-hidden="true"
              style={{ backgroundColor: palette.success }}
              className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full animate-alive-pulse"
            />
          ) : null}
          <SinOvalMark node={node} ctx={ctx} />
        </span>
      );
    }

    case 'image': {
      const broken = hasFx(fx, 'fx-04');
      const stretched = hasFx(fx, 'fx-05');
      const aspectClass =
        node.aspect === 'square'
          ? 'h-24'
          : node.aspect === 'banner'
            ? 'h-16'
            : node.aspect === 'tall'
              ? 'h-32'
              : 'h-24';

      return (
        <div
          data-nid={node.id}
          {...interactiveProps(ctx, node)}
          style={{
            border: `1px solid ${palette.border}`,
            backgroundColor: node.art === 'barcode' ? palette.surface : palette.surfaceSubtle,
          }}
          className={`relative w-full flex flex-col overflow-hidden ${RADIUS_CLASSES[node.radius ?? 'md']} ${missClass} ${sClass}`}
        >
          <div className={`w-full overflow-hidden ${aspectClass}`}>
            <ProductIllustration
              art={node.art}
              palette={palette}
              broken={broken}
              stretched={stretched}
              alive={alive}
            />
          </div>
          {node.caption ? (
            <div
              style={{ backgroundColor: palette.surface, color: palette.textSecondary, borderTop: `1px solid ${palette.border}` }}
              className="px-2.5 py-1 text-[10px] font-medium truncate"
            >
              {node.caption}
            </div>
          ) : null}
          <SinOvalMark node={node} ctx={ctx} />
        </div>
      );
    }

    case 'input': {
      const pulseCheck = alive && (node.id === 'sc-promo-input' || node.id === 'sf-email-input');
      return (
        <div
          data-nid={node.id}
          {...interactiveProps(ctx, node, true)}
          className={`relative space-y-1 ${tapClass} ${missClass} ${sClass}`}
        >
          {node.label ? (
            <div
              style={{ color: resolveToneColor(palette, 'secondary', lowContrast) }}
              className="text-[10.5px] font-semibold"
            >
              {node.label}
            </div>
          ) : null}
          <div
            style={{
              backgroundColor: palette.surface,
              border: `1px solid ${node.error ? palette.danger : palette.border}`,
              color: node.value ? palette.textPrimary : palette.textMuted,
            }}
            className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[11.5px]"
          >
            {node.leadingIcon ? (
              <MockIcon name={node.leadingIcon} size={13} color={palette.textMuted} />
            ) : null}
            <span className="flex-1 truncate">{node.value || node.placeholder || ''}</span>
            {node.trailingIcon ? (
              <MockIcon
                name={node.trailingIcon}
                size={13}
                color={pulseCheck ? palette.success : palette.textMuted}
                className={pulseCheck ? 'animate-alive-pulse' : ''}
              />
            ) : null}
          </div>
          {node.error ? (
            <div style={{ color: palette.danger }} className="text-[10px] font-medium">
              {node.error}
            </div>
          ) : null}
          <SinOvalMark node={node} ctx={ctx} />
        </div>
      );
    }

    case 'chip': {
      const tone = node.tone ?? 'neutral';
      const bg =
        node.active || tone === 'accent'
          ? palette.accentSoft
          : palette.surfaceSubtle;
      const fg = lowContrast
        ? palette.lowContrastText
        : tone === 'danger'
          ? palette.danger
          : tone === 'success'
            ? palette.success
            : tone === 'warning'
              ? palette.warning
              : tone === 'accent' || node.active
                ? palette.accent
                : palette.textSecondary;

      const liveDotChip =
        alive &&
        (node.id === 'fc-chip-eta' ||
          node.id === 'bp-status-chip' ||
          node.id === 'wd-aqi-chip' ||
          node.id === 'td-live-chip' ||
          node.id === 'ce-confirmed-chip' ||
          node.id === 'se-chip-match');
      const heartPulse = alive && node.id === 'fs-hr-chip';

      return (
        <span
          data-nid={node.id}
          {...interactiveProps(ctx, node, true)}
          style={{
            backgroundColor: bg,
            color: fg,
            border: `1px solid ${node.active ? palette.accent : palette.border}`,
          }}
          className={`relative inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold whitespace-nowrap ${tapClass} ${missClass} ${sClass}`}
        >
          {liveDotChip ? (
            <span
              aria-hidden="true"
              style={{ backgroundColor: fg }}
              className="w-1.5 h-1.5 rounded-full animate-alive-pulse shrink-0"
            />
          ) : null}
          {node.icon ? (
            <MockIcon
              name={node.icon}
              size={11}
              className={heartPulse ? 'animate-alive-pulse' : ''}
            />
          ) : null}
          <span>{node.label}</span>
          <SinOvalMark node={node} ctx={ctx} />
        </span>
      );
    }

    case 'avatar': {
      const box =
        node.size === 'lg' ? 'w-10 h-10 text-xs' : node.size === 'sm' ? 'w-6 h-6 text-[9.5px]' : 'w-8 h-8 text-[11px]';
      const pulseOnline =
        alive &&
        node.status === 'online' &&
        (node.id === 'bt-recipient-avatar' ||
          node.id === 'ce-guest-1-av' ||
          node.id === 'ct-msg-1-av' ||
          node.id === 'ps-avatar');
      return (
        <div
          data-nid={node.id}
          {...interactiveProps(ctx, node)}
          style={{
            backgroundColor: palette.accentSoft,
            color: palette.accent,
            border: `1px solid ${palette.border}`,
          }}
          className={`relative inline-flex items-center justify-center rounded-full font-bold shrink-0 ${box} ${missClass} ${sClass}`}
        >
          <span>{node.initials}</span>
          {node.status && node.status !== 'none' ? (
            <span
              style={{
                backgroundColor: node.status === 'online' ? palette.success : palette.textMuted,
                border: `1.5px solid ${palette.surface}`,
              }}
              className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ${
                pulseOnline ? 'animate-alive-pulse' : ''
              }`}
            />
          ) : null}
          <SinOvalMark node={node} ctx={ctx} />
        </div>
      );
    }

    case 'divider': {
      return (
        <div
          data-nid={node.id}
          className={`relative flex items-center gap-2 py-0.5 ${sClass}`}
        >
          <span
            style={{
              borderTop: `1px ${node.dashed ? 'dashed' : 'solid'} ${palette.border}`,
            }}
            className="flex-1"
          />
          {node.label ? (
            <span
              style={{ color: palette.textMuted }}
              className="text-[9.5px] font-semibold uppercase tracking-wider shrink-0"
            >
              {node.label}
            </span>
          ) : null}
          {node.label ? (
            <span
              style={{
                borderTop: `1px ${node.dashed ? 'dashed' : 'solid'} ${palette.border}`,
              }}
              className="flex-1"
            />
          ) : null}
          <SinOvalMark node={node} ctx={ctx} />
        </div>
      );
    }

    case 'spacer': {
      return <div data-nid={node.id} className={`${SPACER_CLASSES[node.size ?? 'sm']} ${relClass}`} />;
    }

    case 'toggle': {
      return (
        <div
          data-nid={node.id}
          {...interactiveProps(ctx, node, true)}
          aria-checked={node.checked}
          className={`relative flex items-center justify-between gap-3 py-0.5 ${tapClass} ${missClass} ${sClass}`}
        >
          <div className="min-w-0">
            <div
              style={{ color: resolveToneColor(palette, 'primary', lowContrast) }}
              className="text-[12px] font-medium leading-tight"
            >
              {node.label}
            </div>
            {node.description ? (
              <div
                style={{ color: resolveToneColor(palette, 'secondary', lowContrast) }}
                className="text-[10px] leading-tight mt-0.5"
              >
                {node.description}
              </div>
            ) : null}
          </div>
          <span
            style={{
              backgroundColor: node.checked ? palette.accent : palette.surfaceSubtle,
              border: `1px solid ${node.checked ? palette.accent : palette.border}`,
            }}
            className="relative inline-flex items-center w-9 h-5 rounded-full p-0.5 shrink-0"
          >
            <span
              style={{
                backgroundColor: node.checked ? palette.accentText : palette.textMuted,
              }}
              className={`w-3.5 h-3.5 rounded-full transition-transform ${
                node.checked ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </span>
          <SinOvalMark node={node} ctx={ctx} />
        </div>
      );
    }

    case 'progress': {
      const max = node.max ?? 100;
      const pct = Math.max(0, Math.min(100, Math.round((node.value / max) * 100)));
      const barColor =
        node.tone === 'success'
          ? palette.success
          : node.tone === 'warning'
            ? palette.warning
            : palette.accent;
      const liveProgress = alive && (node.id === 'sc-shipping-progress' || node.id === 'sf-progress');

      return (
        <div data-nid={node.id} className={`relative space-y-1.5 ${missClass} ${sClass}`}>
          {(node.label || node.valueLabel) ? (
            <div className="flex items-center justify-between text-[10.5px]">
              <span style={{ color: resolveToneColor(palette, 'secondary', lowContrast) }}>
                {node.label}
              </span>
              <span
                style={{ color: resolveToneColor(palette, 'primary', lowContrast) }}
                className="font-spec font-bold inline-flex items-center gap-1.5"
              >
                {liveProgress ? (
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: barColor }}
                    className="w-1.5 h-1.5 rounded-full animate-alive-pulse"
                  />
                ) : null}
                <span>{node.valueLabel ?? `${pct}%`}</span>
              </span>
            </div>
          ) : null}
          <div
            style={{ backgroundColor: palette.surfaceSubtle }}
            className="h-2 w-full rounded-full overflow-hidden"
          >
            <div style={{ width: `${pct}%`, backgroundColor: barColor }} className="h-full rounded-full" />
          </div>
          <SinOvalMark node={node} ctx={ctx} />
        </div>
      );
    }

    case 'tabs': {
      return (
        <div
          data-nid={node.id}
          {...interactiveProps(ctx, node, true)}
          style={{
            backgroundColor: palette.surfaceSubtle,
            border: `1px solid ${palette.border}`,
          }}
          className={`relative grid grid-flow-col auto-cols-fr gap-1 rounded-lg p-1 ${tapClass} ${missClass} ${sClass}`}
        >
          {node.items.map((item) => {
            const active = item.id === node.activeId;
            return (
              <div
                key={item.id}
                style={{
                  backgroundColor: active ? palette.surface : 'transparent',
                  color: active ? palette.textPrimary : resolveToneColor(palette, 'secondary', lowContrast),
                }}
                className="flex items-center justify-center gap-1 rounded-md py-1 px-2 text-[10.5px] font-semibold truncate"
              >
                {item.icon ? <MockIcon name={item.icon} size={11} /> : null}
                <span className="truncate">{item.label}</span>
              </div>
            );
          })}
          <SinOvalMark node={node} ctx={ctx} />
        </div>
      );
    }
  }
}
