# Terminal key bar pages

3 swipe/chevron panels (`pageCount=3`, track `w-[300%]`, slide `translateX(-page*100/3%)`):
1. Mods (Ctrl/Alt/Shift/Caps) + Copy/Paste + Esc/Tab/Bksp/Del/Enter
2. Nav: Home/↑/End/PgUp + ←/↓/→/PgDn
3. F1–F12

File: `web/components/terminal-key-bar.tsx`. Dots under bar match page count.