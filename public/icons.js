const shapes = {
  cloud: '<path d="M7 18h11a4 4 0 0 0 .5-8A6.5 6.5 0 0 0 6 9a4.6 4.6 0 0 0 1 9Z"/>',
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-7h6v7"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  folderPlus: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M12 11v6m-3-3h6"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3l-5.5 2.9 1-6.2L3 9.6l6.2-.9Z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/><circle cx="9" cy="7" r="4"/>',
  trash: '<path d="M3 6h18m-2 0-1 14H6L5 6m4 0V3h6v3m-5 4v6m4-6v6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M10 2h4l.7 3 2 .9 2.7-1.6 2.3 2.4-1.5 2.7.8 2.1 3 .7v3.4l-3 .7-.8 2 1.5 2.7-2.3 2.4-2.7-1.5-2 .8-.7 3h-4l-.7-3-2-.8-2.7 1.5-2.3-2.4 1.5-2.7-.8-2-3-.7v-3.4l3-.7.8-2.1L2 6.7l2.3-2.4L7 5.9l2.3-.9Z" transform="translate(2 1) scale(.83)"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  refresh: '<path d="M20 10a8 8 0 1 0 .1 4M20 4v6h-6"/>',
  upload: '<path d="M12 15V3m-4 4 4-4 4 4M4 15v5h16v-5"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  file: '<path d="M6 3h8l4 4v14H6Zm8 0v5h4m-9 5h6m-6 4h6"/>',
  sheet: '<path d="M6 3h8l4 4v14H6Zm8 0v5h4M9 12h6v6H9Zm0 3h6m-3-3v6"/>',
  slide: '<path d="M6 3h8l4 4v14H6Zm8 0v5h4M9 12h6v5H9Z"/>',
  image: '<rect x="4" y="4" width="16" height="16" rx="2"/><circle cx="9" cy="9" r="1.5"/><path d="m20 15-4-4-8 9"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  sort: '<path d="m8 4-3 3m3-3 3 3M8 4v15m8 1 3-3m-3 3-3-3m3 3V5"/>',
  x: '<path d="m6 6 12 12M6 18 18 6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/>',
  external: '<path d="M13 4h7v7m0-7-9 9m7 0v7H4V6h7"/>',
  edit: '<path d="m4 20 4-.8L20 7l-3-3L5 16Zm11-14 3 3"/>',
  move: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M8 14h8m-3-3 3 3-3 3"/>',
  link: '<path d="m9 15 6-6m-6-1 3-3a4 4 0 0 1 6 6l-3 3m-6-4-3 3a4 4 0 0 0 6 6l3-3"/>',
  drive: '<path d="M8 3h7l7 12-3.5 6H5.5L2 15Z"/><path d="m8 3 7 12m0-12L5.5 21M2 15h20"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  logout: '<path d="M10 17v4H4V3h6v4m-2 5h12m-4-4 4 4-4 4"/>'
}

export function icon(name) {
  if (name === 'googleDrive') {
    return '<svg aria-hidden="true" viewBox="0 0 24 24"><path fill="#00832d" d="M3 18.2 1.5 15.6 8.4 3.5h6L7 16.4l-1.5 2.7Z"/><path fill="#00ac47" d="m1.5 15.6 2.7 4.7h4l2.5-4.7H1.5Z"/><path fill="#ffba00" d="M8.4 3.5h6l8.1 14-6.2-1.9Z"/><path fill="#2684fc" d="M4.2 20.3h15.6l2.7-4.7H7Z"/><path fill="#ea4335" d="M18 15.6h4.5l-2.7 4.7Z"/><path fill="#0066da" d="m4.2 20.3 2.8-4.7h3.7l-2.5 4.7Z"/></svg>'
  }
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + (shapes[name] || '') + '</svg>'
}
