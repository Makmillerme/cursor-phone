# Prompt invalid request and terminal black (2026-12-07)

session/set_config_option expects value as { value: "grok-4.7" }, not a bare string. The phone sent the catalog model, effort, and fast as strings before every prompt, so the agent returned Invalid params before the text or the photo was sent. grok-session.ts now sends the object form and still delivers the prompt if one option is rejected. currentValue objects are unwrapped when reading configOptions.

The terminal pane and xterm theme are #000000 again. The brown #14120b frame and the extra padding are gone. Line height is 1.2 so glyphs stay inside the cell. Page restarted, pid 20595.
