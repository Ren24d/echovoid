// The one palette for the whole game. Five colors, no more: the dark map is
// the unknown the player charts, and the cyan echo is the only light in it.
export const PALETTE = {
  deep: '#0B1026',
  deepSoft: '#131A3A',
  echo: '#7DF9FF',
  amber: '#FFB454',
  bone: '#E8E6D9',
  danger: '#FF6B6B',
};

// Type tints are four extra hues beyond the five, authorized by the
// concept section 6: each planet type needs its own readable color, so the
// tint is a deliberate exception, not a drift from the palette.
export const TYPE_TINT = {
  garden: '#9FD8A8',
  forge: '#FF8A5C',
  ice: '#A8D8FF',
  relic: '#C9A8FF',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
