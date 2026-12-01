# Game localization

Ratata uses Vue I18n for its Vue interface and Excalibur labels. The preferred
language is saved in the browser and shared with the server for speech translation.

Keep the Russian and English versions together in a domain catalog. UI copy lives
in `apps/frontend/src/shared/lib/i18n`. Shared authored messages live in
`contracts/src` and are registered by `authoredText.ts`. Select messages by stable
keys and use the same named placeholders in both versions.

Gameplay rules send IDs, quantities and message descriptors. For example, a
harvest receipt formats `authored.resource.itemReceived` with its quantity and
the `game.item.brushwood` label. The client formats both in the player's locale.
Store the receipt identity independently of its text and reuse it across
snapshots. Use the existing message resolver in both rendering layers.

Generated and shipped map objects refer to message keys in their Tiled properties.
Use the stable object ID for actions and keep geometry independent of the label.
The server checks disclosure before publishing private descriptions. Player
names, freeform speech and author-written scenario input remain user data.

`bun run check:i18n` checks message references in source and shipped maps and
detects literals at common Vue, canvas and server notice outputs. `bun run check`
also compiles both catalogs and checks placeholder parity. Run the relevant
headless Chromium scenarios manually when changing visible gameplay text.
