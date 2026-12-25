/** Path data of the playback icons, on a 24 × 24 grid. `play` and `pause` are filled, the others stroked. */
export const ICON_PATHS = {
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M8 5h3v14H8zM13 5h3v14h-3z',
  previous: 'M7 5v14M18 6l-8 6 8 6z',
  next: 'M17 5v14M6 6l8 6-8 6z',
} as const;
