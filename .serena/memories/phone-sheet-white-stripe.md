# Sheet width

Files/threads sheets are **not** full-bleed. Width is `w-[86%] sm:max-w-sm` on the primitive (`data-[side=left|right]`) and on `file-sheet` / `thread-sheet`.

Do not set `w-full max-w-none` to hide the pale stripe. The stripe fix is overlay `bg-black/70` + portal into `[data-shell]`, not full width.
