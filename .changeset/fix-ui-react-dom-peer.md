---
"@underglass/ui": patch
---

Declare `react-dom` as an optional peer dependency. The React Menu, Popover, Tooltip and dialog components import it, which failed under strict installs such as Yarn Plug'n'Play.
