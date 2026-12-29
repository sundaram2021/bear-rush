// Small line icons share one coordinate system and inherit HUD contrast.
const paths = {
  sound: 'M11 4 5 9H2v6h3l6 5z M15 8q4 4 0 8 M18 5q7 7 0 14',
  mute: 'M11 4 5 9H2v6h3l6 5z M16 9l6 6 M22 9l-6 6',
  full: 'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',
  pause: 'M8 5v14 M16 5v14',
  book: 'M12 6q-4-3-10-1v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  settings:
    'M10 2h4l.6 2.5L17 6l2.6-.7 2 3.4L20 10.4v3.2l1.6 1.7-2 3.4L17 18l-2.4 1.5L14 22h-4l-.6-2.5L7 18l-2.6.7-2-3.4L4 13.6v-3.2L2.4 8.7l2-3.4L7 6l2.4-1.5z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  medal: 'M7 4h10v5a5 5 0 0 1-10 0z M7 6H3q0 7 6 6 M17 6h4q0 7-6 6 M12 14v5 M8 21h8 M10 19h4',
  peak: 'M1 20 10 4l5 8 2-4 6 12H1 M6 12l3 1 2-3 2 3 1-1 M15 12l3 5',
  heart: 'M12 21 3.6 12.6C-2 5 8 1 12 7c4-6 14-2 8.4 5.6Z',
  bolt: 'M14 2 4 14h7l-1 8 10-13h-7z',
  arrow: 'M3 12h18 M14 5l7 7-7 7',
  walk: 'M3 18Q5 6 12 9T21 5 M3 18a1.5 1.5 0 1 0 .1 0 M21 5a1.5 1.5 0 1 0 .1 0',
}
export const icon = (name: keyof typeof paths) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === 'pause' ? 4 : 1.8}" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`
