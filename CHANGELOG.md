# Changelog

## [2.2.0](https://github.com/sondoannam/dummy-tools/compare/v2.1.1...v2.2.0) (2026-12-15)


### Features

* **claude:** let each profile choose what it shares ([df85f36](https://github.com/sondoannam/dummy-tools/commit/df85f36c769ea00641b606ae43a2145092f21dff))
* **claude:** lock the store, move it to schema 2 and undo applies ([7d01477](https://github.com/sondoannam/dummy-tools/commit/7d01477d360d23b41cb6595aa241b41ef1b503d2))
* **claude:** record each profile's usage from Claude Code's status line ([9598c4b](https://github.com/sondoannam/dummy-tools/commit/9598c4b07453cd6bee06a60a550c336ca552cdc1))
* **claude:** search conversations and read their first prompts ([f554602](https://github.com/sondoannam/dummy-tools/commit/f55460253e394c302e15bee65b4c68555ae33193))
* core for the desktop app (dummie rpc, store lock, schema 2, undo) ([756b813](https://github.com/sondoannam/dummy-tools/commit/756b81373381239c19cb58c16d495129cae8e502))
* **desktop:** add Graphite, Studio, Paper and High contrast themes ([9f075ad](https://github.com/sondoannam/dummy-tools/commit/9f075adf5b4c846433611d532291eec9bf42afc9))
* **desktop:** add the desktop UI on sample data ([7b209f0](https://github.com/sondoannam/dummy-tools/commit/7b209f05f448547aca6207945ca8fabad87256b7))
* **desktop:** add the Tauri shell around dummie rpc ([d8e9e8c](https://github.com/sondoannam/dummy-tools/commit/d8e9e8c2ac86e2c1874ba62df65d518bb9fa2892))
* **desktop:** app shell and screens on sample data (M1) ([6f04f8e](https://github.com/sondoannam/dummy-tools/commit/6f04f8e053f343a540e9b1f4c6ebbbbba397e98c))
* **desktop:** keep the app in the menu bar, one copy at a time ([1180c7a](https://github.com/sondoannam/dummy-tools/commit/1180c7ab6313fc0571e1d170d089a8837c26a3ee))
* **desktop:** menu bar app, login item and limit notifications (M5) ([6de0efb](https://github.com/sondoannam/dummy-tools/commit/6de0efbcdc345917f1bd8ba3a22f43ac38c0d153))
* **desktop:** notify when a limit runs high and wire the menu bar settings ([4ec6fa9](https://github.com/sondoannam/dummy-tools/commit/4ec6fa9ac805ee173c7ccf3c6e61c5485bfde4ab))
* **desktop:** open Claude Code in tabs inside the app ([8bd2005](https://github.com/sondoannam/dummy-tools/commit/8bd20058d9da9dfb5c6b969203ed9b1a68c14834))
* **desktop:** record usage per profile from the Usage screen ([8c24bd6](https://github.com/sondoannam/dummy-tools/commit/8c24bd6b180163d21456c9b5ee2e680cb53e4e72))
* **desktop:** run terminal tabs in pseudo-terminals ([c094c52](https://github.com/sondoannam/dummy-tools/commit/c094c525eb15963a80c532cbfb7eaa07d7ba3fb0))
* **desktop:** search conversations in the core and refresh on changes ([d7413e2](https://github.com/sondoannam/dummy-tools/commit/d7413e2eecc0fdcd91317ef6baf574920e1075b6))
* **desktop:** terminal tabs inside the app (M6) ([4c6dd04](https://github.com/sondoannam/dummy-tools/commit/4c6dd044028e4d35c7f976c40b944494b996cda2))
* **desktop:** use the real setup and profile methods ([0ea680e](https://github.com/sondoannam/dummy-tools/commit/0ea680ed9dc976211f9c3ca870cd7cd8fd4c0f4c))
* record each profile's usage limits (M4) ([453f8c2](https://github.com/sondoannam/dummy-tools/commit/453f8c2b7acc137683abf1b4b765be0a78843a65))
* **rpc:** add dummie rpc, a JSON-RPC server for the desktop app ([4640e05](https://github.com/sondoannam/dummy-tools/commit/4640e05cd96b1fdbb04d1db24f2f9f943739fd47))
* **rpc:** add strucview.tree method ([d23eb68](https://github.com/sondoannam/dummy-tools/commit/d23eb688b8f5d27cc07cd725a180470d919524b6))
* **rpc:** serve the line that points a shell at a profile ([ef5929a](https://github.com/sondoannam/dummy-tools/commit/ef5929af435b71518c47c7e4e407b851c1dc954b))
* **rpc:** serve the setup matrix, sharing changes and profile labels ([1eb4be8](https://github.com/sondoannam/dummy-tools/commit/1eb4be88ba40b3531cf00d2c9eed6ccc593475dc))
* **rpc:** serve usage, usage tracking and the shim ([a11c0fa](https://github.com/sondoannam/dummy-tools/commit/a11c0fa4a27eeb342612885baac51afb6ec6b4c4))
* **rpc:** watch Claude's files and serve conversation search and detail ([ccc7329](https://github.com/sondoannam/dummy-tools/commit/ccc732984c5661998d9ceaee0fcba1d8488b2366))
* search conversations and refresh the app when files change (desktop M3) ([05b83fa](https://github.com/sondoannam/dummy-tools/commit/05b83fa591aa8008257c9bea5a83fab849675b0f))
* selective sharing per profile and real Setup and Profiles screens (M2) ([180fc0a](https://github.com/sondoannam/dummy-tools/commit/180fc0a243d5ca85b612ab561e1ddc2d007f5cfb))


### Bug Fixes

* **claude:** start the standalone binary by itself in the shim ([4729b3b](https://github.com/sondoannam/dummy-tools/commit/4729b3b2aa3b5e4dd81354294f0a8b10023f33a5))
* **desktop:** answer ConPTY's cursor query on Windows ([5908a3c](https://github.com/sondoannam/dummy-tools/commit/5908a3c9fd42bb0b6eeace6451fe9648bbc2a2f0))
* **desktop:** make CI pass on Windows and without root modules ([45290b7](https://github.com/sondoannam/dummy-tools/commit/45290b7e4d3c5b3547154f3d2d0ba41b8ce49548))

## [2.1.1](https://github.com/sondoannam/dummy-tools/compare/v2.1.0...v2.1.1) (2026-12-15)


### Bug Fixes

* **cli:** make --debug and --quiet do what they say ([cbd25ea](https://github.com/sondoannam/dummy-tools/commit/cbd25ea0b5fb4a82f407b5d9c4595757e6eb2da3))
* **cli:** pass --debug and --quiet through dummie's own variables ([a733703](https://github.com/sondoannam/dummy-tools/commit/a733703df9f1e561304789f2af59de94edd9a01a))

## [2.1.0](https://github.com/sondoannam/dummy-tools/compare/v2.0.0...v2.1.0) (2026-12-14)


### Features

* **claude:** continue a conversation from another profile ([be695c0](https://github.com/sondoannam/dummy-tools/commit/be695c0c8f82339ef46ce31095f44939de9fdea8))


### Bug Fixes

* **claude:** tighten continue argument parsing and session titles ([a8b20a1](https://github.com/sondoannam/dummy-tools/commit/a8b20a126bb2c35ef509e30371194abed2fa9d47))

## [2.0.0](https://github.com/sondoannam/dummy-tools/compare/v1.6.0...v2.0.0) (2026-12-14)


### ⚠ BREAKING CHANGES

* `dummie translate`, `dummie browser-detect` and the `translateText` export are gone. Release as 2.0.0 (`npm version major`).

### Features

* add `dummie claude` to share one Claude Code setup across accounts ([c61d7c1](https://github.com/sondoannam/dummy-tools/commit/c61d7c13b08afe0349e3c05c08fbe38fd4ba0c61))
* remove the translate and browser-detect commands ([5d93d4b](https://github.com/sondoannam/dummy-tools/commit/5d93d4b63e8e237241329e431c77cf471a3a8fba))
* standalone binaries for Linux, macOS and Windows ([ad26a30](https://github.com/sondoannam/dummy-tools/commit/ad26a3089bd49da8dcbea6fd7672bd26853d6381))
* standalone binaries for Linux, macOS and Windows (phase 4) ([5df945b](https://github.com/sondoannam/dummy-tools/commit/5df945b488d49e6e32615c710c4facca1370c373))
* **strucview:** .gitignore, markdown/JSON output, clipboard and a config file ([81437da](https://github.com/sondoannam/dummy-tools/commit/81437dafcb58722d67aa9c91c732070d6a081ea1))


### Bug Fixes

* address review findings on prompts, skip paths and npm publishing ([fbb0ea0](https://github.com/sondoannam/dummy-tools/commit/fbb0ea038a8f7bbb3885e71f02835c2c6a69957d))
* **claude:** address review findings on profile sync ([f8f141f](https://github.com/sondoannam/dummy-tools/commit/f8f141f381715ddbe207b88a2b323c48333ca8bf))
* **claude:** keep skills/synced when skills/ is a relative link ([a825276](https://github.com/sondoannam/dummy-tools/commit/a82527671ed976411a899d031e014cf7d3d8400e))
* keep unfinished releases out of latest and tighten invariant checks ([1eeca85](https://github.com/sondoannam/dummy-tools/commit/1eeca858dc101b3c74b59d8446c4218671553d11))
* **strucview, translate:** fix 8 bugs and add vitest suite ([265ba69](https://github.com/sondoannam/dummy-tools/commit/265ba69b8df1934be3ac0257485272357eb33270))
