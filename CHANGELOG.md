# Changelog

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
