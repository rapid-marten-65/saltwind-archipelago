# Saltwind Archipelago — trade low, sail fast, outrun the storm

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/rapid-marten-65/saltwind-archipelago/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/rapid-marten-65/saltwind-archipelago/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

Built for the [make.fun best open world game bounty](https://make.fun/bounty/best-open-world-game-20261224-0000).

12 named islands / 5 biomes (jungle, volcano, ice, desert, crystal lighthouse) / 6 trade ports / 6 goods with real per-port price spreads / 9 delivery commissions / 4 upgrade lines x 3 tiers (sails, hull, cannons, hold) / 3 pirate AIs (chaser, orbiter, flagship) / day-night cycle + an eastern storm wall that pushes west every day / island discovery, minimap and full chart / 12 days to buy the treasure map and reach the Sunken Crown Reef.

A storybook-chart open-world sailing and trading game. Sail a free-roaming
3200x2400 archipelago, buy goods where they are cheap (rum at Rumrunner Cay,
saffron in the dunes, silk at Silkstrand), sell where they are dear, run
delivery commissions, upgrade your ship, fight pirate broadsides, and stay
ahead of the storm wall that eats the sea from the east, a day at a time.

- WASD / arrows — sail
- Shift — catch the wind (boost)
- E — dock and trade (1-6 buy, Shift+1-6 sell, Q/W/R/T upgrades, F treasure map, G repair)
- Space — broadside cannons
- M — full chart

Runs offline from `game/index.html` in a desktop browser. No assets, no
network requests; progress saves to localStorage. Entry program: `main.ts`
(Node 22) writes the dossier with the vendored make.fun library.
