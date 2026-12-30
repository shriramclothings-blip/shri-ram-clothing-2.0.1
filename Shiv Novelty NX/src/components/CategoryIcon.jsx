import {
  Sparkles, Gem, Scissors, Home, ShoppingBag, Smartphone, Wrench, Star,
} from 'lucide-react';

const ICON_MAP = {
  sparkles: { Icon: Sparkles, bg: '#FDF2F4', color: '#9D174D' },
  gem: { Icon: Gem, bg: '#FEF7EC', color: '#B45309' },
  scissors: { Icon: Scissors, bg: '#F8F0FA', color: '#6B21A8' },
  home: { Icon: Home, bg: '#F3F4F6', color: '#1F2937' },
  'shopping-bag': { Icon: ShoppingBag, bg: '#FDF2F8', color: '#831843' },
  smartphone: { Icon: Smartphone, bg: '#EFF6FF', color: '#1E40AF' },
  wrench: { Icon: Wrench, bg: '#F4F4F5', color: '#27272A' },
  star: { Icon: Star, bg: '#F3F4F6', color: '#111827' },
};

const SLUG_MAP = {
  'beauty-personal-care': 'sparkles',
  'jewellery-imitation': 'gem',
  'hair-accessories': 'scissors',
  'daily-essentials': 'home',
  'general-accessories': 'shopping-bag',
  'electronics-gadgets': 'smartphone',
  'general-purpose-tools': 'wrench',
  'trending-featured': 'star',
};

export default function CategoryIcon({ icon, slug, size = 'md' }) {
  const key = icon || SLUG_MAP[slug] || 'star';
  const entry = ICON_MAP[key] || ICON_MAP.star;
  const Icon = entry.Icon;

  const sizeClass =
    size === 'lg' ? 'w-18 h-18 sm:w-20 sm:h-20' :
    size === 'sm' ? 'w-7 h-7' :
    size === 'xs' ? 'w-6 h-6' :
    'w-12 h-12';

  const iconSize =
    size === 'lg' ? 'w-8 h-8' :
    size === 'sm' ? 'w-3.5 h-3.5' :
    size === 'xs' ? 'w-3 h-3' :
    'w-5 h-5';

  return (
    <span
      className={`${sizeClass} rounded-full inline-flex items-center justify-center shrink-0 transition-transform duration-200`}
      style={{ backgroundColor: entry.bg, color: entry.color }}
    >
      <Icon className={iconSize} strokeWidth={1.8} />
    </span>
  );
}
