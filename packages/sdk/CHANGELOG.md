# @silo-code/sdk

## [0.66.0](https://github.com/silo-code/silo/compare/sdk-v0.65.0...sdk-v0.66.0) (2026-12-11)


### Features

* **agents-chat-panel:** rich blocks an agent draws with render_ui (RFC 0067) ([#695](https://github.com/silo-code/silo/issues/695)) ([5aa79e1](https://github.com/silo-code/silo/commit/5aa79e17e34791c266a9d2ace1a4b0fec91f2e96))

## [0.65.0](https://github.com/silo-code/silo/compare/sdk-v0.64.0...sdk-v0.65.0) (2026-12-07)


### Features

* **sdk:** unify link context menus on one "link" surface ([#685](https://github.com/silo-code/silo/issues/685)) ([0416198](https://github.com/silo-code/silo/commit/04161984c983928c129aece8c04f9aeb64c6700d))

## [0.64.0](https://github.com/silo-code/silo/compare/sdk-v0.63.2...sdk-v0.64.0) (2026-12-04)


### Features

* **webview:** report new-window requests so panels can open them externally ([#680](https://github.com/silo-code/silo/issues/680)) ([bc10e8f](https://github.com/silo-code/silo/commit/bc10e8f01889429b38b4b1d3b8e21cec3205af4c))

## [0.63.2](https://github.com/silo-code/silo/compare/sdk-v0.63.1...sdk-v0.63.2) (2026-12-03)


### Bug Fixes

* **git-explorer,watch:** one notification per worktree, and no UI freeze in large repos ([#676](https://github.com/silo-code/silo/issues/676)) ([894af80](https://github.com/silo-code/silo/commit/894af8096424f226ee595e269abf4657d9a51348))

## [0.63.1](https://github.com/silo-code/silo/compare/sdk-v0.63.0...sdk-v0.63.1) (2026-11-08)


### Performance Improvements

* **agents:** stop persisting the raw protocol frame in the chat journal ([#670](https://github.com/silo-code/silo/issues/670)) ([b4dc5cc](https://github.com/silo-code/silo/commit/b4dc5cc14297ea8a8bb95578d97761c6f14c842b)), closes [#665](https://github.com/silo-code/silo/issues/665)

## [0.63.0](https://github.com/silo-code/silo/compare/sdk-v0.62.1...sdk-v0.63.0) (2026-11-07)


### Features

* **sdk:** side panel tab icons with per-tab display ([#667](https://github.com/silo-code/silo/issues/667)) ([96f634e](https://github.com/silo-code/silo/commit/96f634ea3162c38da2e013a4d8da3ddf8a95fde8))

## [0.62.1](https://github.com/silo-code/silo/compare/sdk-v0.62.0...sdk-v0.62.1) (2026-10-26)


### Bug Fixes

* **agents:** follow the mode a plan approval leaves the session in ([#656](https://github.com/silo-code/silo/issues/656)) ([e66f89b](https://github.com/silo-code/silo/commit/e66f89b829a645bab149f0d68b5ee83edfb80e9b))

## [0.62.0](https://github.com/silo-code/silo/compare/sdk-v0.61.0...sdk-v0.62.0) (2026-10-20)


### Features

* **agents-chat-panel:** put the question card in tabs and show what you answered ([#647](https://github.com/silo-code/silo/issues/647)) ([e7e8c42](https://github.com/silo-code/silo/commit/e7e8c424fa169d33c657dd22d7d51785e6c47160))


### Bug Fixes

* **agents:** keep an unanswered question on the record across a reload ([#643](https://github.com/silo-code/silo/issues/643)) ([5501bb6](https://github.com/silo-code/silo/commit/5501bb648aa57b1073997dd1696a127253ed3466)), closes [#642](https://github.com/silo-code/silo/issues/642)

## [0.61.0](https://github.com/silo-code/silo/compare/sdk-v0.60.0...sdk-v0.61.0) (2026-10-17)


### Features

* **dock:** make the tab highlight an inset chip, lighter on the active tab ([#637](https://github.com/silo-code/silo/issues/637)) ([ca9df2f](https://github.com/silo-code/silo/commit/ca9df2f8f4b1eccef93d53bd4de63a917c3fb8f6))

## [0.60.0](https://github.com/silo-code/silo/compare/sdk-v0.59.0...sdk-v0.60.0) (2026-10-17)


### Features

* **dock:** tab-highlight veil, an "info" color, and a reliable panel workspace id ([#635](https://github.com/silo-code/silo/issues/635)) ([e4c09d3](https://github.com/silo-code/silo/commit/e4c09d33a86fc5a7e010a42495bef1e4463f1d96))

## [0.59.0](https://github.com/silo-code/silo/compare/sdk-v0.58.0...sdk-v0.59.0) (2026-10-17)


### Features

* **sdk:** panel/editor focus, active-panel state, and the split toolbar control ([#633](https://github.com/silo-code/silo/issues/633)) ([74f5219](https://github.com/silo-code/silo/commit/74f52198bbf2d7b7daf26c1728e8e24ffe04e0cc))

## [0.58.0](https://github.com/silo-code/silo/compare/sdk-v0.57.0...sdk-v0.58.0) (2026-10-14)


### Features

* **agents:** surface an agent's questions on ctx.agents.sessions ([#626](https://github.com/silo-code/silo/issues/626)) ([cd33a44](https://github.com/silo-code/silo/commit/cd33a4410187c28a9625ef77a5c28cc122bbea49))

## [0.57.0](https://github.com/silo-code/silo/compare/sdk-v0.56.0...sdk-v0.57.0) (2026-10-09)


### Features

* **agents:** show backgrounded shells in the transcript (RFC 0058) ([#613](https://github.com/silo-code/silo/issues/613)) ([6b22c56](https://github.com/silo-code/silo/commit/6b22c5690f08463d58aa66bef4c685051159c699))

## [0.56.0](https://github.com/silo-code/silo/compare/sdk-v0.55.0...sdk-v0.56.0) (2026-10-08)


### Features

* **agents:** route delegated subagent updates by sessionId (RFC 0057) ([#610](https://github.com/silo-code/silo/issues/610)) ([980e0cd](https://github.com/silo-code/silo/commit/980e0cd1c417c5408411c386eea11f4c3e32af8b))

## [0.55.0](https://github.com/silo-code/silo/compare/sdk-v0.54.0...sdk-v0.55.0) (2026-10-07)


### Features

* **agents-chat-panel:** show delegated subagent work in the transcript ([#608](https://github.com/silo-code/silo/issues/608)) ([5b42f3f](https://github.com/silo-code/silo/commit/5b42f3f71de4000237403991f009c437d9084535))
* **agents:** add AgentInfo.idleSince, a durable "when did this stop" stamp ([#603](https://github.com/silo-code/silo/issues/603)) ([569bb6b](https://github.com/silo-code/silo/commit/569bb6b4fb3090212df575ce74b848539a10705c))

## [0.54.0](https://github.com/silo-code/silo/compare/sdk-v0.53.0...sdk-v0.54.0) (2026-09-25)


### Features

* **agents-chat-panel:** show a hover timestamp and copy action on user messages ([#568](https://github.com/silo-code/silo/issues/568)) ([bf21a17](https://github.com/silo-code/silo/commit/bf21a17db2d38e6b4e7008503e366cc754d5c06a))

## [0.53.0](https://github.com/silo-code/silo/compare/sdk-v0.52.0...sdk-v0.53.0) (2026-09-24)


### Features

* **agents-chat-panel:** show agent brand icon in the profile picker ([#553](https://github.com/silo-code/silo/issues/553)) ([057e564](https://github.com/silo-code/silo/commit/057e564b8cb8b75297cf11a99a3781c65651e3f7))
* **agents-chat-panel:** show context-window usage as a Context option ([#556](https://github.com/silo-code/silo/issues/556)) ([5b6aa52](https://github.com/silo-code/silo/commit/5b6aa52e0fda16f9d8f9d6de10f6df37d3034feb))
* **agents:** report where an agent session is working via AgentInfo.cwd (RFC 0052) ([#559](https://github.com/silo-code/silo/issues/559)) ([f743d84](https://github.com/silo-code/silo/commit/f743d8400c091115d236e4628bd88d38484b2494))
* **agents:** resume a previous session via ACP session/list (RFC 0051) ([#558](https://github.com/silo-code/silo/issues/558)) ([4a44da3](https://github.com/silo-code/silo/commit/4a44da36915caa28cee8daff2176fbedfc40fd9b))


### Bug Fixes

* **git-explorer:** open files with non-ASCII or quote-triggering names ([#560](https://github.com/silo-code/silo/issues/560)) ([8f450fc](https://github.com/silo-code/silo/commit/8f450fc4f9d70489b4a93db36c53cbb4bbfc5112))

## [0.52.0](https://github.com/silo-code/silo/compare/sdk-v0.51.0...sdk-v0.52.0) (2026-09-17)


### Features

* **sdk:** publish usePanelEntryFocus and DockPanelApi.onDidRequestFocus ([#546](https://github.com/silo-code/silo/issues/546)) ([5fba63e](https://github.com/silo-code/silo/commit/5fba63ebd8143e15209c0056e41789b23a3e13a6))

## [0.51.0](https://github.com/silo-code/silo/compare/sdk-v0.50.0...sdk-v0.51.0) (2026-09-16)


### Features

* **agents-chat-panel:** clear is a session reset, confirmed before it runs ([#538](https://github.com/silo-code/silo/issues/538)) ([b66e7f2](https://github.com/silo-code/silo/commit/b66e7f208a3eba35fce0e54e867dde5fd0a2c747))

## [0.50.0](https://github.com/silo-code/silo/compare/sdk-v0.49.0...sdk-v0.50.0) (2026-09-15)


### Features

* **dock-panels:** add ctx.panels tab adornments and DockPanelRecord.panelId ([#533](https://github.com/silo-code/silo/issues/533)) ([94b52a7](https://github.com/silo-code/silo/commit/94b52a7e390843ffc42f87b7b4cadb6c1be1553d))

## [0.49.0](https://github.com/silo-code/silo/compare/sdk-v0.48.0...sdk-v0.49.0) (2026-09-15)


### Features

* **dock-panels:** generic dock-panel tabs — rename, tab menu, working folder ([#525](https://github.com/silo-code/silo/issues/525)) ([0d3f0ca](https://github.com/silo-code/silo/commit/0d3f0ca345ab80c06a173b5259a77f893f8ed928))


### Bug Fixes

* **agents-chat-panel:** abort in-flight ACP handshake on panel close ([#526](https://github.com/silo-code/silo/issues/526)) ([7fde611](https://github.com/silo-code/silo/commit/7fde611d52d67575219c165f54af60654d7876bc))

## [0.48.0](https://github.com/silo-code/silo/compare/sdk-v0.47.0...sdk-v0.48.0) (2026-09-15)


### Features

* **agents-chat-panel:** polish composer and transcript rendering ([#522](https://github.com/silo-code/silo/issues/522)) ([aa21ada](https://github.com/silo-code/silo/commit/aa21ada748c2052133c8a25ccb1392787c0067da))

## [0.47.0](https://github.com/silo-code/silo/compare/sdk-v0.46.0...sdk-v0.47.0) (2026-09-14)


### Features

* **agents:** Agent Sessions over ACP (RFC 0038 phases 1-3) ([741ab45](https://github.com/silo-code/silo/commit/741ab459e4e367d37d4aba34db1fd024509d3cd4))
* **agents:** author Chat profiles, and reach parity at the edges ([5fd0eb5](https://github.com/silo-code/silo/commit/5fd0eb5fd49e6095ec9e5773e50755cdf750f92d))
* **agents:** chat sessions survive a restart (RFC 0042 phase 1) ([17a24eb](https://github.com/silo-code/silo/commit/17a24eb76ba78f750d4218f795b2a34a5d4413ce))
* **agents:** host-drawn panel chrome (RFC 0039) ([61c852f](https://github.com/silo-code/silo/commit/61c852f42e3864e00e9f33b8dabc71dda3637045))
* **agents:** key agent chrome on the Agent Session, not the terminal ([7e324eb](https://github.com/silo-code/silo/commit/7e324ebd35b30e3d09d0d540b4afbc7974876ab2))
* **agents:** redesign the chat transcript and composer ([7fe18db](https://github.com/silo-code/silo/commit/7fe18dbbd5de55a6a2aa8989c63e4dcbb8eaa3d1))
* **sdk:** DockPanelRecord — recorded panels reopen on restart (RFC 0041) ([09c3192](https://github.com/silo-code/silo/commit/09c31920757df50dab43dc3e3af2a48f577839e6))
* **sdk:** resolve panel visibility as DockPanelProps.onScreen ([16d8e3f](https://github.com/silo-code/silo/commit/16d8e3f3cfa3d89db860ee209aaa4ad916be8732))

## [0.46.0](https://github.com/silo-code/silo/compare/sdk-v0.45.0...sdk-v0.46.0) (2026-09-04)


### Features

* **navigator:** add panelId to NavigatorViewProps ([#505](https://github.com/silo-code/silo/issues/505)) ([e012d9d](https://github.com/silo-code/silo/commit/e012d9d7f38c10d73068ff8de5b82cfad1900898))

## [0.45.0](https://github.com/silo-code/silo/compare/sdk-v0.44.0...sdk-v0.45.0) (2026-09-04)


### Features

* **agents:** deliver an opening prompt on launch, publish ctx.agents.profiles ([#498](https://github.com/silo-code/silo/issues/498)) ([195caca](https://github.com/silo-code/silo/commit/195caca96ea412ad7227b3b584692397de17a336))


### Bug Fixes

* **agents:** pulse the Agents navigator activity dots on first view ([#495](https://github.com/silo-code/silo/issues/495)) ([65bcc80](https://github.com/silo-code/silo/commit/65bcc80b78b2a13f0b90ec601ac51c065107d167))

## [0.44.0](https://github.com/silo-code/silo/compare/sdk-v0.43.0...sdk-v0.44.0) (2026-09-02)


### Features

* **sdk:** ctx.storage cross-workspace directory resolution ([#481](https://github.com/silo-code/silo/issues/481)) ([0c9ec86](https://github.com/silo-code/silo/commit/0c9ec86e4185cdf77a9c5e1c25cc791228adf0e6))

## [0.43.0](https://github.com/silo-code/silo/compare/sdk-v0.42.0...sdk-v0.43.0) (2026-09-01)


### Features

* **agents:** Agent Profiles phase 1 (RFC 0033) ([#471](https://github.com/silo-code/silo/issues/471)) ([61cb90f](https://github.com/silo-code/silo/commit/61cb90fa4a8a0345d12ce44a3bcb902f70183c25))

## [0.42.0](https://github.com/silo-code/silo/compare/sdk-v0.41.0...sdk-v0.42.0) (2026-08-31)


### Features

* **sdk:** add ctx.storage.globalDir()/workspaceDir() (RFC 0032) ([#458](https://github.com/silo-code/silo/issues/458)) ([041b475](https://github.com/silo-code/silo/commit/041b475ebb9bfc1bd7bfb2bde362b5c07434e15f))

## [0.41.0](https://github.com/silo-code/silo/compare/sdk-v0.40.2...sdk-v0.41.0) (2026-08-27)


### ⚠ BREAKING CHANGES

* **sdk:** SettingRow enabled/dependent for gated sub-settings ([#442](https://github.com/silo-code/silo/issues/442))

### Features

* **sdk:** SettingRow enabled/dependent for gated sub-settings ([#442](https://github.com/silo-code/silo/issues/442)) ([d88b579](https://github.com/silo-code/silo/commit/d88b5796ad39e8c514af299805cfdbb72d570994))
* **settings:** host-own settings page titles ([#444](https://github.com/silo-code/silo/issues/444)) ([48ad9b4](https://github.com/silo-code/silo/commit/48ad9b46f7ea3e82fca5e666df97897c5d74b641))

## [0.40.2](https://github.com/silo-code/silo/compare/sdk-v0.40.1...sdk-v0.40.2) (2026-08-25)


### Bug Fixes

* **terminal:** wire Cmd+K clear shortcut and persist buffer on clear ([#428](https://github.com/silo-code/silo/issues/428)) ([0df7363](https://github.com/silo-code/silo/commit/0df736378b136f91002d429cc69c5b9dfbd67f98))

## [0.40.1](https://github.com/silo-code/silo/compare/sdk-v0.40.0...sdk-v0.40.1) (2026-08-25)


### Bug Fixes

* **sdk:** pin Badge font sizes to absolute chrome tokens ([#424](https://github.com/silo-code/silo/issues/424)) ([8fc4fa0](https://github.com/silo-code/silo/commit/8fc4fa09c36d8bdb060ba0396c4b270223723f51))

## [0.40.0](https://github.com/silo-code/silo/compare/sdk-v0.39.0...sdk-v0.40.0) (2026-08-25)


### Features

* **sdk:** add openPanelSheet, homeDir, confirmWithDontShowAgain ([#423](https://github.com/silo-code/silo/issues/423)) ([2a942f2](https://github.com/silo-code/silo/commit/2a942f241c6e6f23981c2e0ee2a7ec86401121ae))
* **theming:** give form fields and primary buttons real contrast in dark themes ([#417](https://github.com/silo-code/silo/issues/417)) ([b942c5e](https://github.com/silo-code/silo/commit/b942c5eed732bf41ce25777673a5b1485988e9e9))

## [0.39.0](https://github.com/silo-code/silo/compare/sdk-v0.38.0...sdk-v0.39.0) (2026-08-24)


### Features

* **settings:** rebuild Settings on a new app-sheet surface ([#410](https://github.com/silo-code/silo/issues/410)) ([855bd28](https://github.com/silo-code/silo/commit/855bd28636cccc9fca009138fdd50f27ebd6667c))

## [0.38.0](https://github.com/silo-code/silo/compare/sdk-v0.37.1...sdk-v0.38.0) (2026-08-23)


### Features

* **terminal:** tell every terminal which tab and workspace it is ([#406](https://github.com/silo-code/silo/issues/406)) ([8d20d02](https://github.com/silo-code/silo/commit/8d20d02312aa9bc50d5f5a2334a1f4b638ec4355))

## [0.37.1](https://github.com/silo-code/silo/compare/sdk-v0.37.0...sdk-v0.37.1) (2026-08-23)


### Bug Fixes

* **layout:** ctx.log.show() actually selects the caller's Output channel ([#399](https://github.com/silo-code/silo/issues/399)) ([1ac907d](https://github.com/silo-code/silo/commit/1ac907d794a695dee4faea23e730214cffdaf7fe))

## [0.37.0](https://github.com/silo-code/silo/compare/sdk-v0.36.0...sdk-v0.37.0) (2026-08-21)


### Features

* **side-panels:** SideDock layout tree with free-form splits ([#388](https://github.com/silo-code/silo/issues/388)) ([a11492e](https://github.com/silo-code/silo/commit/a11492e50e9f12eb44412007a026ec3f101eec46))

## [0.36.0](https://github.com/silo-code/silo/compare/sdk-v0.35.1...sdk-v0.36.0) (2026-08-18)


### Features

* **terminal:** statusbar startup + session-host backpressure (phase 1–2) ([#368](https://github.com/silo-code/silo/issues/368)) ([87a340b](https://github.com/silo-code/silo/commit/87a340b6b52525c485a4a98c189d89e5b18d76a5))

## [0.35.1](https://github.com/silo-code/silo/compare/sdk-v0.35.0...sdk-v0.35.1) (2026-08-18)


### Bug Fixes

* **docs:** move the extension tutorial off the /guide/getting-started URL ([#369](https://github.com/silo-code/silo/issues/369)) ([ba91e37](https://github.com/silo-code/silo/commit/ba91e37020b5829174b3d579ce72926fcf59565e))

## [0.35.0](https://github.com/silo-code/silo/compare/sdk-v0.34.1...sdk-v0.35.0) (2026-08-14)


### Features

* **navigator:** list every view instead of hiding them in a dropdown ([#360](https://github.com/silo-code/silo/issues/360)) ([49b7478](https://github.com/silo-code/silo/commit/49b74781ac5e0c92fb280e8f0aa8f32a64cb8f80))

## [0.34.1](https://github.com/silo-code/silo/compare/sdk-v0.34.0...sdk-v0.34.1) (2026-08-12)


### Bug Fixes

* **agents:** detect Claude's new circle spinner and hide status glyphs in titles ([#345](https://github.com/silo-code/silo/issues/345)) ([a92f08c](https://github.com/silo-code/silo/commit/a92f08cc0522d6e35d8469dd8f22f66885790c13))

## [0.34.0](https://github.com/silo-code/silo/compare/sdk-v0.33.0...sdk-v0.34.0) (2026-08-06)


### Features

* **navigator:** turn Workspaces panel into contributed Navigator views ([#325](https://github.com/silo-code/silo/issues/325)) ([0d3b7f8](https://github.com/silo-code/silo/commit/0d3b7f81b593bba68467a1a9652d201daa72eeed))

## [0.33.0](https://github.com/silo-code/silo/compare/sdk-v0.32.0...sdk-v0.33.0) (2026-08-04)


### Features

* **sdk:** add whole-tab highlight adornment API ([#317](https://github.com/silo-code/silo/issues/317)) ([b98dd86](https://github.com/silo-code/silo/commit/b98dd86c035c7c52bd9bb0cd1591d7b52e6997fa))

## [0.32.0](https://github.com/silo-code/silo/compare/sdk-v0.31.0...sdk-v0.32.0) (2026-07-31)


### Features

* **sdk:** add Activity chrome and tab adornment APIs ([#310](https://github.com/silo-code/silo/issues/310)) ([78a82ae](https://github.com/silo-code/silo/commit/78a82ae2ea9866b176e03ba47c3064c7e35d6297))

## [0.31.0](https://github.com/silo-code/silo/compare/sdk-v0.30.0...sdk-v0.31.0) (2026-07-30)


### Features

* **agents:** ctx.agents surface with multi-agent detection, resume, and reboot recovery ([#299](https://github.com/silo-code/silo/issues/299)) ([d125828](https://github.com/silo-code/silo/commit/d1258287b8478cee4ac502407d481bd658150845))

## [0.30.0](https://github.com/silo-code/silo/compare/sdk-v0.29.1...sdk-v0.30.0) (2026-07-22)


### Features

* **terminals:** add terminal/link context-menu contribution surface ([#277](https://github.com/silo-code/silo/issues/277)) ([d1277b2](https://github.com/silo-code/silo/commit/d1277b2b10795132e4abcc86281ab22a0b34491d))

## [0.29.1](https://github.com/silo-code/silo/compare/sdk-v0.29.0...sdk-v0.29.1) (2026-07-20)


### Bug Fixes

* **markdown-preview:** render unsaved buffer instead of disk-only ([#271](https://github.com/silo-code/silo/issues/271)) ([2ae1db9](https://github.com/silo-code/silo/commit/2ae1db908cd9e6ce7180b1cb6b2050d3cae38860)), closes [#270](https://github.com/silo-code/silo/issues/270)

## [0.29.0](https://github.com/silo-code/silo/compare/sdk-v0.28.1...sdk-v0.29.0) (2026-07-19)


### Features

* **sdk:** modal design system — component kit, host tokens, and migrations (RFC 0016) ([#265](https://github.com/silo-code/silo/issues/265)) ([30c48f7](https://github.com/silo-code/silo/commit/30c48f7a6b0564185e68afe0a169233cb66cc6f6))

## [0.28.1](https://github.com/silo-code/silo/compare/sdk-v0.28.0...sdk-v0.28.1) (2026-07-18)


### Bug Fixes

* **diff:** scope git diffs to the file's workspace root ([#262](https://github.com/silo-code/silo/issues/262)) ([b5e2bef](https://github.com/silo-code/silo/commit/b5e2beff89c601be5d75bbd4fdba1c5a95e2c214))

## [0.28.0](https://github.com/silo-code/silo/compare/sdk-v0.27.1...sdk-v0.28.0) (2026-07-17)


### Features

* **sdk:** context-menu contribution types + registerContextMenuItem (RFC 0013) ([#249](https://github.com/silo-code/silo/issues/249)) ([0e28e7a](https://github.com/silo-code/silo/commit/0e28e7a2eaa6cd22cf706a025e44fd44b2fad909))
* **sdk:** workspace property page types + registerPropertyPage (RFC 0015) ([#251](https://github.com/silo-code/silo/issues/251)) ([5ef6439](https://github.com/silo-code/silo/commit/5ef6439114f4462f831b5dd01989a346aa2f6363)), closes [#243](https://github.com/silo-code/silo/issues/243)

## [0.27.1](https://github.com/silo-code/silo/compare/sdk-v0.27.0...sdk-v0.27.1) (2026-07-16)


### Bug Fixes

* **terminals:** keep PTYs on soft-close; reap them on workspace delete ([#234](https://github.com/silo-code/silo/issues/234)) ([b135229](https://github.com/silo-code/silo/commit/b135229ff78810e0911b3b88aa883111b228300c))

## [0.27.0](https://github.com/silo-code/silo/compare/sdk-v0.26.0...sdk-v0.27.0) (2026-07-15)


### Features

* **extensions:** surface pending extension updates in status bar, settings rail, and app menu ([#224](https://github.com/silo-code/silo/issues/224)) ([00e5911](https://github.com/silo-code/silo/commit/00e5911ff1c154f4b4cbda9e26f0276caf4e310c))

## 0.26.0

### Minor Changes

- 7dc8122: Add `ctx.storage` — persisted, per-extension key/value storage in two scopes
  (`ExtensionStorageScopes`): `global` (shared across all workspaces) and
  `workspace` (scoped to the active workspace). Both are `ExtensionStorage`
  namespaced to the extension id and usable from `activate()`.

  `ExtensionStorage` gains `keys()`, and `subscribe` is now namespace-scoped —
  it fires on a change within the namespace, on hydration, and (for `workspace`)
  when the active workspace changes.

- e444006: `ctx.processes` now reports which workspace each session belongs to and can
  aggregate across every loaded workspace, not just the active one:
  - New `ProcessInfo.workspaceId` field, kept in sync as a session's owning
    workspace changes (e.g. a terminal moves workspaces).
  - `getState({ allWorkspaces: true })` returns live sessions from every loaded
    workspace instead of just the active one.
  - `subscribe(listener, { allWorkspaces: true })` fires on changes anywhere,
    not just the active workspace.

## [0.25.1](https://github.com/silo-code/silo/compare/sdk-v0.25.0...sdk-v0.25.1) (2026-07-14)

### Bug Fixes

- **processes:** correct getState() docs, avoid redundant allWorkspaces scan ([#213](https://github.com/silo-code/silo/issues/213)) ([1fdcef3](https://github.com/silo-code/silo/commit/1fdcef3d5602e35dcb757837e85de11ef7846240))

## [0.25.0](https://github.com/silo-code/silo/compare/sdk-v0.24.0...sdk-v0.25.0) (2026-07-14)

### Features

- **dock:** show a tooltip with the full tab name when the label is truncated ([#208](https://github.com/silo-code/silo/issues/208)) ([978b3b4](https://github.com/silo-code/silo/commit/978b3b43f3c5f42bba35dfc9acb983ba254eb300))
- **processes:** host-built process trees via enableStats({ trees: true }) ([#212](https://github.com/silo-code/silo/issues/212)) ([812b41a](https://github.com/silo-code/silo/commit/812b41a51387a66bf2434eebc51b9f3ad1a4d174))

## [0.24.0](https://github.com/silo-code/silo/compare/sdk-v0.23.1...sdk-v0.24.0) (2026-07-12)

### Features

- **webview:** cross-origin iframe bridge + public SDK surface ([#189](https://github.com/silo-code/silo/issues/189)) ([fcf585a](https://github.com/silo-code/silo/commit/fcf585acd4899a7361e873518224eefcb3b87c82))

### Bug Fixes

- **webview-bridge:** re-handshake reliability, contentWindow instability, dock focus, sticky headers ([#191](https://github.com/silo-code/silo/issues/191)) ([fc58f28](https://github.com/silo-code/silo/commit/fc58f2833b4ef7a4dc50c2d5d11902e4fff83333))
- **webview-bridge:** security gate, Windows origin, pending-RPC cleanup, permission re-check ([#193](https://github.com/silo-code/silo/issues/193)) ([578f39b](https://github.com/silo-code/silo/commit/578f39b0f44ceca7dd623ee879c31601a7182591))

## [0.23.1](https://github.com/silo-code/silo/compare/sdk-v0.23.0...sdk-v0.23.1) (2026-07-07)

### Bug Fixes

- **sdk:** rewrite extensionless relative imports in the published dist ([#181](https://github.com/silo-code/silo/issues/181)) ([4f910ae](https://github.com/silo-code/silo/commit/4f910aefae3f90256800fab537f8a94b1c519d92))

## [0.23.0](https://github.com/silo-code/silo/compare/sdk-v0.22.0...sdk-v0.23.0) (2026-07-06)

### Features

- **sdk:** add ctx.terminals.subscribeOutput for raw PTY output access ([#174](https://github.com/silo-code/silo/issues/174)) ([8a16a9e](https://github.com/silo-code/silo/commit/8a16a9e4b1f4fab61af6d5feefcee168c7a6d461))

## [0.22.0](https://github.com/silo-code/silo/compare/sdk-v0.21.0...sdk-v0.22.0) (2026-07-05)

### Features

- **sdk:** add non-breaking Part B surface (docs, terminal, fs, exec, search, net) ([#168](https://github.com/silo-code/silo/issues/168)) ([ec2ab1c](https://github.com/silo-code/silo/commit/ec2ab1c1ee0c9daafbfa93b97a20d839989a7e49))

## [0.21.0](https://github.com/silo-code/silo/compare/sdk-v0.20.0...sdk-v0.21.0) (2026-07-02)

### Features

- **sdk:** breaking-change cleanup batch + active-terminal tracking ([#161](https://github.com/silo-code/silo/issues/161)) ([421ea20](https://github.com/silo-code/silo/commit/421ea20897e551a7898a057599c4b56954fef586))

## [0.20.0](https://github.com/silo-code/silo/compare/sdk-v0.19.1...sdk-v0.20.0) (2026-06-29)

### Features

- **output:** add Output panel with ctx.log API and grouped channel selector ([#142](https://github.com/silo-code/silo/issues/142)) ([52d1848](https://github.com/silo-code/silo/commit/52d184872c00b165ce8cc94297f5bedb80ada839))

## [0.19.1](https://github.com/silo-code/silo/compare/sdk-v0.19.0...sdk-v0.19.1) (2026-06-29)

### Bug Fixes

- **focus:** restore correct panel focus and cursor position on workspace switch ([#137](https://github.com/silo-code/silo/issues/137)) ([b33b918](https://github.com/silo-code/silo/commit/b33b9185ffa26e6eaa6570227dc887a95b30c370))

## [0.19.0](https://github.com/silo-code/silo/compare/sdk-v0.18.0...sdk-v0.19.0) (2026-06-28)

### Features

- add Help menu with About, Updates, and links on all platforms ([#132](https://github.com/silo-code/silo/issues/132)) ([5198393](https://github.com/silo-code/silo/commit/519839313a88113eccea1cbff43881e4dde73237))
- store left/right panel collapse state per workspace ([#136](https://github.com/silo-code/silo/issues/136)) ([66b8645](https://github.com/silo-code/silo/commit/66b86457f2153b65c6bf9e401060986583ee1746))

## [0.18.0](https://github.com/silo-code/silo/compare/sdk-v0.17.0...sdk-v0.18.0) (2026-06-28)

### Features

- add ctx.system (OS, arch, Silo version) to extension context ([#127](https://github.com/silo-code/silo/issues/127)) ([9ac6e32](https://github.com/silo-code/silo/commit/9ac6e3212605237e111d88405c17d9a3460d2836))

## [0.17.0](https://github.com/silo-code/silo/compare/sdk-v0.16.0...sdk-v0.17.0) (2026-06-28)

### Features

- add ctx.processes (workspace process observability) ([#124](https://github.com/silo-code/silo/issues/124)) ([0565004](https://github.com/silo-code/silo/commit/056500428ec47b2a68bbb614e082b82c6bb355f3))
- make side-panel visibility per-workspace ([#121](https://github.com/silo-code/silo/issues/121)) ([1836be5](https://github.com/silo-code/silo/commit/1836be518052db11e40838f7b22e57b8b087b8d9))

## [0.16.0](https://github.com/silo-code/silo/compare/sdk-v0.15.0...sdk-v0.16.0) (2026-06-28)

### Features

- add ctx.storage (global + workspace scopes) ([#118](https://github.com/silo-code/silo/issues/118)) ([7dc8122](https://github.com/silo-code/silo/commit/7dc81225b69df709d565824c1c2af826878a010c))

## [0.15.0](https://github.com/silo-code/silo/compare/sdk-v0.14.0...sdk-v0.15.0) (2026-06-26)

### Features

- **workspaces:** add extension badge API, replace uptime with badges ([#102](https://github.com/silo-code/silo/issues/102)) ([e8ab637](https://github.com/silo-code/silo/commit/e8ab6375240278dcc6b6f6fe169f96dde4eafcd7))

## [0.14.0](https://github.com/silo-code/silo/compare/sdk-v0.13.0...sdk-v0.14.0) (2026-06-26)

### Features

- **terminal:** auto-recover terminals after reboot with buffer replay ([#98](https://github.com/silo-code/silo/issues/98)) ([b3a25ee](https://github.com/silo-code/silo/commit/b3a25ee2ff517f8f3cc0ca14b9b07b52f0969abe))

## [0.13.0](https://github.com/silo-code/silo/compare/sdk-v0.12.0...sdk-v0.13.0) (2026-06-25)

### Features

- **workspaces:** add registerSection API for extension-contributed workspace row components ([#95](https://github.com/silo-code/silo/issues/95)) ([2c42024](https://github.com/silo-code/silo/commit/2c42024712d8c1a5506f27369393453ea5bbfb27))

## [0.12.0](https://github.com/silo-code/silo/compare/sdk-v0.11.0...sdk-v0.12.0) (2026-06-25)

### Features

- **terminal-monitor:** auto-detect agent status via OSC sequences ([#89](https://github.com/silo-code/silo/issues/89)) ([ec80887](https://github.com/silo-code/silo/commit/ec80887dba5a669682d7b3b67e0debd4245f59db))

## [0.11.0](https://github.com/silo-code/silo/compare/sdk-v0.10.1...sdk-v0.11.0) (2026-06-24)

### Features

- **search:** multi-folder workspace search ([#80](https://github.com/silo-code/silo/issues/80)) ([8d5c588](https://github.com/silo-code/silo/commit/8d5c588cc5cc3c523008085c1467bd4724421c9b))

## [0.10.1](https://github.com/silo-code/silo/compare/sdk-v0.10.0...sdk-v0.10.1) (2026-06-23)

### Bug Fixes

- **layout:** remove 36px titlebar gap on Linux and Windows ([#72](https://github.com/silo-code/silo/issues/72)) ([00f51ed](https://github.com/silo-code/silo/commit/00f51ed442c0eb49ffa4ceabf00ba016cc4f7d40))

## [0.10.0](https://github.com/silo-code/silo/compare/sdk-v0.9.0...sdk-v0.10.0) (2026-06-23)

### Features

- **sdk:** workspace & terminal decoration APIs + terminal-monitor example ([#70](https://github.com/silo-code/silo/issues/70)) ([910e8a4](https://github.com/silo-code/silo/commit/910e8a40d68551eef7c2595e37d8cdc49d76aeb3))
- **settings:** move Keyboard Shortcuts to first in settings rail ([#71](https://github.com/silo-code/silo/issues/71)) ([bd6cd62](https://github.com/silo-code/silo/commit/bd6cd6204d16afc9cdccfc8e9dea7caad198e72c))

## [0.9.0](https://github.com/silo-code/silo/compare/sdk-v0.8.0...sdk-v0.9.0) (2026-06-21)

### Features

- **extensions:** add Built-in badge to extension list items ([#63](https://github.com/silo-code/silo/issues/63)) ([36ffb6a](https://github.com/silo-code/silo/commit/36ffb6aa7f33a3d0f955db6792ddc1f5273e0486))
- **extensions:** list first-party built-ins (branded, disable-only) ([13f5ee7](https://github.com/silo-code/silo/commit/13f5ee742e7a79f37c6f5795109e57bdfa65ef64))
- **layout:** make side-dock visibility and widths global, not per-workspace ([#7](https://github.com/silo-code/silo/issues/7)) ([6daa05f](https://github.com/silo-code/silo/commit/6daa05fe66c0b8904e45ea18832cab2c9cfda39e))
- **sdk:** promote Tooltip to public SDK surface (0.7.0) ([#58](https://github.com/silo-code/silo/issues/58)) ([042dedc](https://github.com/silo-code/silo/commit/042dedc2ff2fe1912c8cc26c6608b1191804f9a5))
- **search:** file-search side panel + ctx.search ([#29](https://github.com/silo-code/silo/issues/29)) ([184ae98](https://github.com/silo-code/silo/commit/184ae986cb5ae42c65f196bc76c77bebeb4d9ad4))
- **statusbar:** custom tooltips on all status bar items + kbd-badge accelerators ([#37](https://github.com/silo-code/silo/issues/37)) ([bef147b](https://github.com/silo-code/silo/commit/bef147b6f77516f449aef3b28d2746bed56294b4))
- **web-viewer:** local web viewer extension + ctx.net HTTP client ([#61](https://github.com/silo-code/silo/issues/61)) ([319a31c](https://github.com/silo-code/silo/commit/319a31c051b0220c7543c29cc56162f9e04e8495))

### Bug Fixes

- **docs:** update documentation links to silo.dev and improve pre-commit pnpm resolution ([#4](https://github.com/silo-code/silo/issues/4)) ([b280ce3](https://github.com/silo-code/silo/commit/b280ce38b1e196b011afd964d24da351376fd542))

## 0.6.0

### Minor Changes

- 33c28ed: First publishable release of the public extension SDK. `@silo-code/sdk` now ships
  a real build (`dist/` with JS + bundled `.d.ts` declarations) so external
  extension authors can `npm i -D @silo-code/sdk` and compile against the types,
  with the example extensions consuming it as a real dependency.
