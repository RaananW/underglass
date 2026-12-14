---
"@underglass/core": patch
---

Fix custom Instrument parts refusing a glB or glTF with more than 4,096 nodes. The limit now grows with the number of nodes in the file.
