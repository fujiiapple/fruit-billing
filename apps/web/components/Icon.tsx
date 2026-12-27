const paths: Record<string,string> = {
  home:'M3 10l9-7 9 7v11H3z M9 21v-8h6v8',
  fruit:'M12 8c-7-4-10 1-9 6s4 8 7 7l2-1 2 1c4 1 7-4 7-9s-4-7-9-4z M12 8c0-3 1-5 5-6',
  plus:'M12 4v16 M4 12h16',
  bills:'M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6',
  chart:'M4 20h17 M7 16v-5 M12 16V5 M17 16V8',
  shop:'M3 10l3-7h12l3 7 M5 10v11h14V10 M9 21v-7h6v7 M3 10h18',
  search:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M15 15l6 6',
  moon:'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z',
  sun:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2',
  back:'M15 5l-7 7 7 7', check:'M4 12l5 5L20 6',
  down:'M12 3v12 M7 10l5 5 5-5 M4 18v3h16v-3',
  share:'M18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M6 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M9 11l6-4 M9 13l6 4',
  edit:'M4 20l4-1L20 7l-3-3L5 16z M14 7l3 3',
  close:'M6 6l12 12 M18 6L6 18',
  users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M22 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75',
  cash:'M2 6h20v12H2z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 12h.01 M18 12h.01',
  lock:'M7 11V7a5 5 0 0 1 10 0v4 M5 11h14v10H5z',
  logout:'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9'
};
export default function Icon({ name, size = 22 }: { name: string; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name] || ''}/></svg>;
}
