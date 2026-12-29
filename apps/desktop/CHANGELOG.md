# Changelog

## [0.86.1](https://github.com/silo-code/silo/compare/silo-v0.86.0...silo-v0.86.1) (2026-12-29)


### Bug Fixes

* **agents:** bump the Claude ACP adapter past a retired model ([#699](https://github.com/silo-code/silo/issues/699)) ([88338a2](https://github.com/silo-code/silo/commit/88338a2fdfe44898ac3c3b7bfd17df804d214337))

## [0.86.0](https://github.com/silo-code/silo/compare/silo-v0.85.0...silo-v0.86.0) (2026-12-11)


### Features

* **agents-chat-panel:** add /handoff, the composer's first prompt macro ([#698](https://github.com/silo-code/silo/issues/698)) ([218b028](https://github.com/silo-code/silo/commit/218b0287470006541ebfa13166ab41541b9f6b79))
* **agents-chat-panel:** rich blocks an agent draws with render_ui (RFC 0067) ([#695](https://github.com/silo-code/silo/issues/695)) ([5aa79e1](https://github.com/silo-code/silo/commit/5aa79e17e34791c266a9d2ace1a4b0fec91f2e96))
* **agents:** add silo_handoff, an agent tool that seeds a new Chat tab ([#697](https://github.com/silo-code/silo/issues/697)) ([4be6781](https://github.com/silo-code/silo/commit/4be6781e6d239789dc037fca38e1e51236a988d9))
* **agents:** serve Silo-owned tools to Chat agents over MCP ([#691](https://github.com/silo-code/silo/issues/691)) ([e8f230c](https://github.com/silo-code/silo/commit/e8f230c83ec9085a67e42479dcc9d62b801fb2fa))

## [0.85.0](https://github.com/silo-code/silo/compare/silo-v0.84.0...silo-v0.85.0) (2026-12-07)


### Features

* **agents-chat-panel:** accept a draft pushed into an open tab ([#689](https://github.com/silo-code/silo/issues/689)) ([9506b9f](https://github.com/silo-code/silo/commit/9506b9fd01e22f24042a2c272fe70823e8da777d))


### Bug Fixes

* **menus:** dismiss a menu opened over a webview panel ([#688](https://github.com/silo-code/silo/issues/688)) ([d8d205b](https://github.com/silo-code/silo/commit/d8d205b4de04e9f32c337276c86e0aaa23c4a289))

## [0.84.0](https://github.com/silo-code/silo/compare/silo-v0.83.0...silo-v0.84.0) (2026-12-07)


### Features

* **sdk:** unify link context menus on one "link" surface ([#685](https://github.com/silo-code/silo/issues/685)) ([0416198](https://github.com/silo-code/silo/commit/04161984c983928c129aece8c04f9aeb64c6700d))

## [0.83.0](https://github.com/silo-code/silo/compare/silo-v0.82.1...silo-v0.83.0) (2026-12-04)


### Features

* **webview:** report new-window requests so panels can open them externally ([#680](https://github.com/silo-code/silo/issues/680)) ([bc10e8f](https://github.com/silo-code/silo/commit/bc10e8f01889429b38b4b1d3b8e21cec3205af4c))

## [0.82.1](https://github.com/silo-code/silo/compare/silo-v0.82.0...silo-v0.82.1) (2026-12-03)


### Bug Fixes

* **git-explorer,watch:** one notification per worktree, and no UI freeze in large repos ([#676](https://github.com/silo-code/silo/issues/676)) ([894af80](https://github.com/silo-code/silo/commit/894af8096424f226ee595e269abf4657d9a51348))

## [0.82.0](https://github.com/silo-code/silo/compare/silo-v0.81.1...silo-v0.82.0) (2026-11-09)


### Features

* **agents-chat-panel,terminal:** link file paths that contain spaces ([#673](https://github.com/silo-code/silo/issues/673)) ([0005000](https://github.com/silo-code/silo/commit/0005000591e8665b62cabf6fd54769918a2d1012))

## [0.81.1](https://github.com/silo-code/silo/compare/silo-v0.81.0...silo-v0.81.1) (2026-11-08)


### Performance Improvements

* **agents:** stop persisting the raw protocol frame in the chat journal ([#670](https://github.com/silo-code/silo/issues/670)) ([b4dc5cc](https://github.com/silo-code/silo/commit/b4dc5cc14297ea8a8bb95578d97761c6f14c842b)), closes [#665](https://github.com/silo-code/silo/issues/665)

## [0.81.0](https://github.com/silo-code/silo/compare/silo-v0.80.0...silo-v0.81.0) (2026-11-07)


### Features

* **sdk:** side panel tab icons with per-tab display ([#667](https://github.com/silo-code/silo/issues/667)) ([96f634e](https://github.com/silo-code/silo/commit/96f634ea3162c38da2e013a4d8da3ddf8a95fde8))

## [0.80.0](https://github.com/silo-code/silo/compare/silo-v0.79.0...silo-v0.80.0) (2026-11-03)


### Features

* **agents-chat-panel:** collapse a long user prompt behind Show more ([#661](https://github.com/silo-code/silo/issues/661)) ([21da1f1](https://github.com/silo-code/silo/commit/21da1f14c854fb8b96192bd354134b4de8955baa))


### Bug Fixes

* **agents-chat-panel:** focus the composer after a file drop ([#663](https://github.com/silo-code/silo/issues/663)) ([e887f4b](https://github.com/silo-code/silo/commit/e887f4b3f48225ce927192ae69de10451f267d02))
* **agents-chat-panel:** unblock the prompt bubble's copy row and sharpen the Prompt Rail ([#664](https://github.com/silo-code/silo/issues/664)) ([f29f775](https://github.com/silo-code/silo/commit/f29f775a2db2b8fab44f3512eae79561a20fed4a))

## [0.79.0](https://github.com/silo-code/silo/compare/silo-v0.78.2...silo-v0.79.0) (2026-10-27)


### Features

* **agents-chat-panel:** add a Prompt Rail for jumping back to an earlier prompt ([#659](https://github.com/silo-code/silo/issues/659)) ([6e172ca](https://github.com/silo-code/silo/commit/6e172cac0a0c6c43f82ee29fff523f4b170f8b2e))

## [0.78.2](https://github.com/silo-code/silo/compare/silo-v0.78.1...silo-v0.78.2) (2026-10-26)


### Bug Fixes

* **agents:** follow the mode a plan approval leaves the session in ([#656](https://github.com/silo-code/silo/issues/656)) ([e66f89b](https://github.com/silo-code/silo/commit/e66f89b829a645bab149f0d68b5ee83edfb80e9b))

## [0.78.1](https://github.com/silo-code/silo/compare/silo-v0.78.0...silo-v0.78.1) (2026-10-22)


### Bug Fixes

* **agents-chat-panel:** make Clear actually reset the tab title ([#651](https://github.com/silo-code/silo/issues/651)) ([f543aae](https://github.com/silo-code/silo/commit/f543aae991c5ace14393ce6abfabf0066e59e847))
* **agents:** reap agent processes on window reload and workspace close ([#655](https://github.com/silo-code/silo/issues/655)) ([922cc8c](https://github.com/silo-code/silo/commit/922cc8ce4ddf190ed2bc9a14f10f0ed4a8c2c0d6))
* **panels:** keep a hovered tab's close button off its indicator glyph ([#652](https://github.com/silo-code/silo/issues/652)) ([e03a8bc](https://github.com/silo-code/silo/commit/e03a8bcd7a10dae5a88849b4fe082c38c6203c14))


### Performance Improvements

* **repo:** scope the pre-commit test gate to the packages a commit touches ([#654](https://github.com/silo-code/silo/issues/654)) ([e89cdfa](https://github.com/silo-code/silo/commit/e89cdfa57fcb5b539a0f587d46c23e327233b40a))

## [0.78.0](https://github.com/silo-code/silo/compare/silo-v0.77.0...silo-v0.78.0) (2026-10-20)


### Features

* **agents-chat-panel:** give a fenced code block a gutter with wrap and copy ([#649](https://github.com/silo-code/silo/issues/649)) ([5d0615a](https://github.com/silo-code/silo/commit/5d0615a3f0754812f8c70478416726fe1346d393))
* **agents-chat-panel:** put the question card in tabs and show what you answered ([#647](https://github.com/silo-code/silo/issues/647)) ([e7e8c42](https://github.com/silo-code/silo/commit/e7e8c424fa169d33c657dd22d7d51785e6c47160))


### Bug Fixes

* **agents-chat-panel:** let the profile pill use the room the composer has ([#650](https://github.com/silo-code/silo/issues/650)) ([0e523a6](https://github.com/silo-code/silo/commit/0e523a6bf324fba5851eacd08bd36d02f9b74ba1))
* **agents:** end a chat turn whose end frame carries no origin marker ([#648](https://github.com/silo-code/silo/issues/648)) ([7baf054](https://github.com/silo-code/silo/commit/7baf054e8fe8f7ce0f4659db6fc160656bfdbd84))
* **agents:** keep an unanswered question on the record across a reload ([#643](https://github.com/silo-code/silo/issues/643)) ([5501bb6](https://github.com/silo-code/silo/commit/5501bb648aa57b1073997dd1696a127253ed3466)), closes [#642](https://github.com/silo-code/silo/issues/642)

## [0.77.0](https://github.com/silo-code/silo/compare/silo-v0.76.0...silo-v0.77.0) (2026-10-18)


### Features

* **sidedock:** show the Silo wordmark at the head of the left dock's tabs ([#641](https://github.com/silo-code/silo/issues/641)) ([539e955](https://github.com/silo-code/silo/commit/539e955ba2db8404ab895caa29fc5232b61cbb7c))


### Bug Fixes

* **dock:** let an inactive tab's title use the full tab width ([#639](https://github.com/silo-code/silo/issues/639)) ([267e638](https://github.com/silo-code/silo/commit/267e6388a3a5e55bdf586b0b8fdd98f07db814bc))

## [0.76.0](https://github.com/silo-code/silo/compare/silo-v0.75.0...silo-v0.76.0) (2026-10-17)


### Features

* **dock:** make the tab highlight an inset chip, lighter on the active tab ([#637](https://github.com/silo-code/silo/issues/637)) ([ca9df2f](https://github.com/silo-code/silo/commit/ca9df2f8f4b1eccef93d53bd4de63a917c3fb8f6))
* **dock:** tab-highlight veil, an "info" color, and a reliable panel workspace id ([#635](https://github.com/silo-code/silo/issues/635)) ([e4c09d3](https://github.com/silo-code/silo/commit/e4c09d33a86fc5a7e010a42495bef1e4463f1d96))
* **sdk:** panel/editor focus, active-panel state, and the split toolbar control ([#633](https://github.com/silo-code/silo/issues/633)) ([74f5219](https://github.com/silo-code/silo/commit/74f52198bbf2d7b7daf26c1728e8e24ffe04e0cc))


### Bug Fixes

* **agents-chat-panel:** don't let a blank thought chunk break a tool-call group ([#631](https://github.com/silo-code/silo/issues/631)) ([983f0ab](https://github.com/silo-code/silo/commit/983f0abd72444def5f00a4e713f54b82af56c54d))
* **agents:** show the waiting glyph for a blocked agent parked in Ready ([#629](https://github.com/silo-code/silo/issues/629)) ([c09bc62](https://github.com/silo-code/silo/commit/c09bc621bc2cfc335bd9d6fc2c286b0e748ff36a))

## [0.75.0](https://github.com/silo-code/silo/compare/silo-v0.74.0...silo-v0.75.0) (2026-10-14)


### Features

* **agents:** parse an elicitation schema into questions and answers ([#625](https://github.com/silo-code/silo/issues/625)) ([3ffd36d](https://github.com/silo-code/silo/commit/3ffd36dc1bf4f7ff076efd5dea6d1af81dc76529))
* **agents:** surface an agent's questions on ctx.agents.sessions ([#626](https://github.com/silo-code/silo/issues/626)) ([cd33a44](https://github.com/silo-code/silo/commit/cd33a4410187c28a9625ef77a5c28cc122bbea49))


### Bug Fixes

* **agents:** generalize the blocked tab tooltip to any user answer ([#621](https://github.com/silo-code/silo/issues/621)) ([1d004c1](https://github.com/silo-code/silo/commit/1d004c16ffde9f6188cef20502070721581ff3f7))

## [0.74.0](https://github.com/silo-code/silo/compare/silo-v0.73.0...silo-v0.74.0) (2026-10-14)


### Features

* **agents-chat-panel:** make the composer control row responsive ([#616](https://github.com/silo-code/silo/issues/616)) ([809346b](https://github.com/silo-code/silo/commit/809346b5849e0d535cdb89a698382b934e695839))


### Bug Fixes

* **acp:** kill an agent's whole process group, not just its own pid ([#620](https://github.com/silo-code/silo/issues/620)) ([6b98d69](https://github.com/silo-code/silo/commit/6b98d69600d18b4d6434082f68f3b8645b59208d))

## [0.73.0](https://github.com/silo-code/silo/compare/silo-v0.72.3...silo-v0.73.0) (2026-10-09)


### Features

* **agents-chat-panel:** show delegated subagent work in the transcript ([#608](https://github.com/silo-code/silo/issues/608)) ([5b42f3f](https://github.com/silo-code/silo/commit/5b42f3f71de4000237403991f009c437d9084535))
* **agents:** add AgentInfo.idleSince, a durable "when did this stop" stamp ([#603](https://github.com/silo-code/silo/issues/603)) ([569bb6b](https://github.com/silo-code/silo/commit/569bb6b4fb3090212df575ce74b848539a10705c))
* **agents:** route delegated subagent updates by sessionId (RFC 0057) ([#610](https://github.com/silo-code/silo/issues/610)) ([980e0cd](https://github.com/silo-code/silo/commit/980e0cd1c417c5408411c386eea11f4c3e32af8b))
* **agents:** show backgrounded shells in the transcript (RFC 0058) ([#613](https://github.com/silo-code/silo/issues/613)) ([6b22c56](https://github.com/silo-code/silo/commit/6b22c5690f08463d58aa66bef4c685051159c699))
* **workspaces:** keep the open-workspace menu open after deleting a workspace ([#606](https://github.com/silo-code/silo/issues/606)) ([a2106c5](https://github.com/silo-code/silo/commit/a2106c52d998f91d21c2d3d7775e8160795843a8))


### Bug Fixes

* **agents-chat-panel:** return focus to composer after a config pick ([#607](https://github.com/silo-code/silo/issues/607)) ([79a274d](https://github.com/silo-code/silo/commit/79a274d7b312e657336c28b9e00095833159d922))
* **agents:** track turns the agent starts on its own ([#598](https://github.com/silo-code/silo/issues/598)) ([f0a98a0](https://github.com/silo-code/silo/commit/f0a98a0ed2560517574ba9971032169cfcbd0a6b))
* **extension-host:** make the close-workspace dialog dismissible ([#612](https://github.com/silo-code/silo/issues/612)) ([8521059](https://github.com/silo-code/silo/commit/852105929a280ece43c6edc83624a272e5ddea74))
* **test:** survive Node 26's built-in localStorage global ([#604](https://github.com/silo-code/silo/issues/604)) ([08a6fd2](https://github.com/silo-code/silo/commit/08a6fd240eec6f5ee0621409bb94f37a5ebcffa9))

## [0.72.3](https://github.com/silo-code/silo/compare/silo-v0.72.2...silo-v0.72.3) (2026-10-05)


### Bug Fixes

* **macos:** drop the comment from Entitlements.plist so codesign parses it ([#596](https://github.com/silo-code/silo/issues/596)) ([2854551](https://github.com/silo-code/silo/commit/2854551a54c0f75d99a1d1a7903402fbea980276))

## [0.72.2](https://github.com/silo-code/silo/compare/silo-v0.72.1...silo-v0.72.2) (2026-10-05)


### Bug Fixes

* **macos:** entitle Silo for microphone, camera, and Apple Events ([#593](https://github.com/silo-code/silo/issues/593)) ([d880948](https://github.com/silo-code/silo/commit/d8809488321c6fe86416e2f9c76cef864f51a325))

## [0.72.1](https://github.com/silo-code/silo/compare/silo-v0.72.0...silo-v0.72.1) (2026-10-03)


### Bug Fixes

* **agents-chat-panel:** break a tool-call group on a failed call ([#590](https://github.com/silo-code/silo/issues/590)) ([6b10639](https://github.com/silo-code/silo/commit/6b106399729f96f0a5d8e5df60d9cb6a6e8b27c0))
* **agents-chat-panel:** make Home/End move the composer caret ([#588](https://github.com/silo-code/silo/issues/588)) ([a2a8fbd](https://github.com/silo-code/silo/commit/a2a8fbd4675be0eb22d45128fde5575b1085e561))
* **agents-chat-panel:** persist composer draft across restarts ([#592](https://github.com/silo-code/silo/issues/592)) ([1a06a7f](https://github.com/silo-code/silo/commit/1a06a7f0abd2db357e4ed42e75fb3822e95ee232))

## [0.72.0](https://github.com/silo-code/silo/compare/silo-v0.71.1...silo-v0.72.0) (2026-10-01)


### Features

* **terminal:** reap Windows session hosts on uninstall, and guard it in CI ([#584](https://github.com/silo-code/silo/issues/584)) ([03b10ad](https://github.com/silo-code/silo/commit/03b10adbfa98df8d58e0f7ea6fe1d42ff15574eb))
* **terminal:** run the Windows session host from a staged copy ([#583](https://github.com/silo-code/silo/issues/583)) ([7dca57f](https://github.com/silo-code/silo/commit/7dca57f1f1a15b2ee7cd0b3defa583a3d0c89f2f))
* **terminal:** sweep stale Windows session state on startup ([#586](https://github.com/silo-code/silo/issues/586)) ([732cebd](https://github.com/silo-code/silo/commit/732cebdd0997210e5528eff7772748fc8fafdf25))
* **terminal:** version the Windows session-host wire ([#585](https://github.com/silo-code/silo/issues/585)) ([460b754](https://github.com/silo-code/silo/commit/460b7543c6a23d8b74995b7bf2e2343423e66704))


### Bug Fixes

* **agents-chat-panel:** hide blank agent/thought transcript rows ([#580](https://github.com/silo-code/silo/issues/580)) ([a3bb732](https://github.com/silo-code/silo/commit/a3bb732b9b9f6325f7c5f32b6fcb6bbe398e4614))
* **agents-chat-panel:** stop linkified text from breaking copied lines ([#575](https://github.com/silo-code/silo/issues/575)) ([b2febff](https://github.com/silo-code/silo/commit/b2febffb42b90c2f516829fb617123648a136291))
* **terminal,agents-chat-panel:** link Windows paths whole ([#576](https://github.com/silo-code/silo/issues/576)) ([e06db3f](https://github.com/silo-code/silo/commit/e06db3f3b949041c862d71a509e998ad8df11034))
* **terminal,agents-chat-panel:** require a segment after a drive root ([#581](https://github.com/silo-code/silo/issues/581)) ([f0a34bb](https://github.com/silo-code/silo/commit/f0a34bbe4069cd26e46f0e8098871ed98c8da14c))

## [0.71.1](https://github.com/silo-code/silo/compare/silo-v0.71.0...silo-v0.71.1) (2026-09-30)


### Bug Fixes

* **acp:** suppress console window when spawning agent on Windows ([#570](https://github.com/silo-code/silo/issues/570)) ([cf8044a](https://github.com/silo-code/silo/commit/cf8044a10f21590dd585f745fc903da3c37850b4))

## [0.71.0](https://github.com/silo-code/silo/compare/silo-v0.70.0...silo-v0.71.0) (2026-09-25)


### Features

* **agents-chat-panel:** chromeless composer with an inset divider ([#567](https://github.com/silo-code/silo/issues/567)) ([14cf99e](https://github.com/silo-code/silo/commit/14cf99e5b84184f0672cfefd1bfa16eddee30704))
* **agents-chat-panel:** shimmer a running tool call's label instead of a badge ([#565](https://github.com/silo-code/silo/issues/565)) ([bcf4fda](https://github.com/silo-code/silo/commit/bcf4fdac2f28cffe9e462f5f9230a8137a9532a9))
* **agents-chat-panel:** show a hover timestamp and copy action on user messages ([#568](https://github.com/silo-code/silo/issues/568)) ([bf21a17](https://github.com/silo-code/silo/commit/bf21a17db2d38e6b4e7008503e366cc754d5c06a))


### Bug Fixes

* **agents-chat-panel:** stop edit tool rows from also being expandable ([#564](https://github.com/silo-code/silo/issues/564)) ([279aa73](https://github.com/silo-code/silo/commit/279aa73d4008f11eb5b383b67c778bda1de36733))

## [0.70.0](https://github.com/silo-code/silo/compare/silo-v0.69.1...silo-v0.70.0) (2026-09-24)


### Features

* **agents-chat-panel:** show agent brand icon in the profile picker ([#553](https://github.com/silo-code/silo/issues/553)) ([057e564](https://github.com/silo-code/silo/commit/057e564b8cb8b75297cf11a99a3781c65651e3f7))
* **agents-chat-panel:** show context-window usage as a Context option ([#556](https://github.com/silo-code/silo/issues/556)) ([5b6aa52](https://github.com/silo-code/silo/commit/5b6aa52e0fda16f9d8f9d6de10f6df37d3034feb))
* **agents:** report where an agent session is working via AgentInfo.cwd (RFC 0052) ([#559](https://github.com/silo-code/silo/issues/559)) ([f743d84](https://github.com/silo-code/silo/commit/f743d8400c091115d236e4628bd88d38484b2494))
* **agents:** resume a previous session via ACP session/list (RFC 0051) ([#558](https://github.com/silo-code/silo/issues/558)) ([4a44da3](https://github.com/silo-code/silo/commit/4a44da36915caa28cee8daff2176fbedfc40fd9b))
* **agents:** warn before closing or updating cancels a running chat agent ([#563](https://github.com/silo-code/silo/issues/563)) ([a6df5bd](https://github.com/silo-code/silo/commit/a6df5bd267a213c8b141f801b89c1b1eac6a9c6f))


### Bug Fixes

* **agents-chat-panel:** clear the transcript immediately on Clear ([#561](https://github.com/silo-code/silo/issues/561)) ([762ce30](https://github.com/silo-code/silo/commit/762ce30f462577e2af2daba3bf622de6e7745d67))
* **git-explorer:** open files with non-ASCII or quote-triggering names ([#560](https://github.com/silo-code/silo/issues/560)) ([8f450fc](https://github.com/silo-code/silo/commit/8f450fc4f9d70489b4a93db36c53cbb4bbfc5112))

## [0.69.1](https://github.com/silo-code/silo/compare/silo-v0.69.0...silo-v0.69.1) (2026-09-18)


### Performance Improvements

* **agents-chat-panel:** keep a tail mounted, stand a spacer in for the head ([#551](https://github.com/silo-code/silo/issues/551)) ([c742407](https://github.com/silo-code/silo/commit/c7424072b6b8b578fd7a7d2d54f7288eea888cff))

## [0.69.0](https://github.com/silo-code/silo/compare/silo-v0.68.0...silo-v0.69.0) (2026-09-17)


### Features

* **sdk:** publish usePanelEntryFocus and DockPanelApi.onDidRequestFocus ([#546](https://github.com/silo-code/silo/issues/546)) ([5fba63e](https://github.com/silo-code/silo/commit/5fba63ebd8143e15209c0056e41789b23a3e13a6))


### Bug Fixes

* **extension-host:** stop wiping panel scroll on workspace switch ([#544](https://github.com/silo-code/silo/issues/544)) ([e1f7228](https://github.com/silo-code/silo/commit/e1f72288d07ff8527df2388a26bba6160229bec0))


### Performance Improvements

* **agents-chat-panel:** drop an idle transcript's rows from the render tree ([#549](https://github.com/silo-code/silo/issues/549)) ([3ec8c6a](https://github.com/silo-code/silo/commit/3ec8c6a832cd0958a06f15354679565b2cf64755))

## [0.68.0](https://github.com/silo-code/silo/compare/silo-v0.67.0...silo-v0.68.0) (2026-09-16)


### Features

* **agents-chat-panel:** clear is a session reset, confirmed before it runs ([#538](https://github.com/silo-code/silo/issues/538)) ([b66e7f2](https://github.com/silo-code/silo/commit/b66e7f208a3eba35fce0e54e867dde5fd0a2c747))
* **dock-panels:** add ctx.panels tab adornments and DockPanelRecord.panelId ([#533](https://github.com/silo-code/silo/issues/533)) ([94b52a7](https://github.com/silo-code/silo/commit/94b52a7e390843ffc42f87b7b4cadb6c1be1553d))
* **dock-panels:** generic dock-panel tabs — rename, tab menu, working folder ([#525](https://github.com/silo-code/silo/issues/525)) ([0d3f0ca](https://github.com/silo-code/silo/commit/0d3f0ca345ab80c06a173b5259a77f893f8ed928))


### Bug Fixes

* **agents-chat-panel:** abort in-flight ACP handshake on panel close ([#526](https://github.com/silo-code/silo/issues/526)) ([7fde611](https://github.com/silo-code/silo/commit/7fde611d52d67575219c165f54af60654d7876bc))
* **agents-chat-panel:** shift-drop from file explorer stages an attachment ([#542](https://github.com/silo-code/silo/issues/542)) ([8237e3c](https://github.com/silo-code/silo/commit/8237e3c85cbb172d4e757d2a58d31e1d020d9e9b))
* **agents-chat-panel:** tab also selects the highlighted palette entry ([#541](https://github.com/silo-code/silo/issues/541)) ([69593c6](https://github.com/silo-code/silo/commit/69593c6432c18a85614e188e91134106d9c55deb))
* **agents:** only beep on permission block if turn is genuinely pending ([#531](https://github.com/silo-code/silo/issues/531)) ([f6f8c61](https://github.com/silo-code/silo/commit/f6f8c61f7eccf1f86771989f8b0e7e5ceb4e6cab))
* **agents:** treat metadata-only journal as empty on restore ([#529](https://github.com/silo-code/silo/issues/529)) ([da39c64](https://github.com/silo-code/silo/commit/da39c642a014c79e36082b409a89c9fca4d8c3d2))

## [0.67.0](https://github.com/silo-code/silo/compare/silo-v0.66.1...silo-v0.67.0) (2026-09-15)


### Features

* **agents-chat-panel:** polish composer and transcript rendering ([#522](https://github.com/silo-code/silo/issues/522)) ([aa21ada](https://github.com/silo-code/silo/commit/aa21ada748c2052133c8a25ccb1392787c0067da))

## [0.66.1](https://github.com/silo-code/silo/compare/silo-v0.66.0...silo-v0.66.1) (2026-09-14)


### Bug Fixes

* **agents:** resolve Chat agents against the login-shell PATH ([#520](https://github.com/silo-code/silo/issues/520)) ([4d3d47a](https://github.com/silo-code/silo/commit/4d3d47ace97fee221f240e4e5237ca92a7977dff))

## [0.66.0](https://github.com/silo-code/silo/compare/silo-v0.65.0...silo-v0.66.0) (2026-09-12)


### Features

* **agents:** add OMP as a standalone catalog agent (RFC 0037) ([#507](https://github.com/silo-code/silo/issues/507)) ([69e84d0](https://github.com/silo-code/silo/commit/69e84d0bee12a99986969ad1c1f9c6165765e5a7))
* **agents:** Agent Sessions over ACP (RFC 0038 phases 1-3) ([741ab45](https://github.com/silo-code/silo/commit/741ab459e4e367d37d4aba34db1fd024509d3cd4))
* **agents:** author Chat profiles, and reach parity at the edges ([5fd0eb5](https://github.com/silo-code/silo/commit/5fd0eb5fd49e6095ec9e5773e50755cdf750f92d))
* **agents:** chat sessions survive a restart (RFC 0042 phase 1) ([17a24eb](https://github.com/silo-code/silo/commit/17a24eb76ba78f750d4218f795b2a34a5d4413ce))
* **agents:** Found on this machine, and the New Agent entry points ([6e35c31](https://github.com/silo-code/silo/commit/6e35c31341b8f2df4efe11827e768fd490091fab))
* **agents:** host-drawn panel chrome (RFC 0039) ([61c852f](https://github.com/silo-code/silo/commit/61c852f42e3864e00e9f33b8dabc71dda3637045))
* **agents:** key agent chrome on the Agent Session, not the terminal ([7e324eb](https://github.com/silo-code/silo/commit/7e324ebd35b30e3d09d0d540b4afbc7974876ab2))
* **agents:** redesign the chat transcript and composer ([7fe18db](https://github.com/silo-code/silo/commit/7fe18dbbd5de55a6a2aa8989c63e4dcbb8eaa3d1))
* **agents:** session config defaults on a Chat profile ([14e301c](https://github.com/silo-code/silo/commit/14e301c5e1474d477c86a751998e10576c803cc0))
* **agents:** split older agents out of the Workspace view ([#513](https://github.com/silo-code/silo/issues/513)) ([64b6c6a](https://github.com/silo-code/silo/commit/64b6c6a9642881427fa88360ab8b75cd92762e36))
* **sdk:** DockPanelRecord — recorded panels reopen on restart (RFC 0041) ([09c3192](https://github.com/silo-code/silo/commit/09c31920757df50dab43dc3e3af2a48f577839e6))
* **sdk:** resolve panel visibility as DockPanelProps.onScreen ([16d8e3f](https://github.com/silo-code/silo/commit/16d8e3f3cfa3d89db860ee209aaa4ad916be8732))


### Bug Fixes

* **agents:** keep chat transcript scroll across tab and workspace switches ([c39af93](https://github.com/silo-code/silo/commit/c39af932e2f7eac5754ad60acac516ba4746d9f0))
* **terminal:** refit when returning to a backgrounded workspace ([8440e0f](https://github.com/silo-code/silo/commit/8440e0f298e0c24fbc54d589b761d546c1613a7b))

## [0.65.0](https://github.com/silo-code/silo/compare/silo-v0.64.0...silo-v0.65.0) (2026-09-04)


### Features

* **git-explorer:** branches modal keyboard nav + folder switcher ([#503](https://github.com/silo-code/silo/issues/503)) ([4b1d8ce](https://github.com/silo-code/silo/commit/4b1d8ce957c51ea45f7cd2a2884ff8a58900c78f))
* **navigator:** add panelId to NavigatorViewProps ([#505](https://github.com/silo-code/silo/issues/505)) ([e012d9d](https://github.com/silo-code/silo/commit/e012d9d7f38c10d73068ff8de5b82cfad1900898))

## [0.64.0](https://github.com/silo-code/silo/compare/silo-v0.63.0...silo-v0.64.0) (2026-09-04)


### Features

* **agents:** deliver an opening prompt on launch, publish ctx.agents.profiles ([#498](https://github.com/silo-code/silo/issues/498)) ([195caca](https://github.com/silo-code/silo/commit/195caca96ea412ad7227b3b584692397de17a336))
* **cli:** add a Control API return channel for the `silo` command (RFC 0034) ([#499](https://github.com/silo-code/silo/issues/499)) ([eba8531](https://github.com/silo-code/silo/commit/eba85314dd8b7e25f15c1ae2dd388f84b12faa71))
* **navigator:** restore the active-workspace background fill ([#494](https://github.com/silo-code/silo/issues/494)) ([a3a70e1](https://github.com/silo-code/silo/commit/a3a70e1ccf8d7a20702956535e28426a6aff7f11))


### Bug Fixes

* **agents:** pulse the Agents navigator activity dots on first view ([#495](https://github.com/silo-code/silo/issues/495)) ([65bcc80](https://github.com/silo-code/silo/commit/65bcc80b78b2a13f0b90ec601ac51c065107d167))
* **terminal:** reap the PTY a cancelled init spawned ([#492](https://github.com/silo-code/silo/issues/492)) ([8808c98](https://github.com/silo-code/silo/commit/8808c98bedcf7cca9e070f03370b682a32135b76))
* **terminal:** tag reattach replay on the wire (RFC 0036) ([#502](https://github.com/silo-code/silo/issues/502)) ([18e498e](https://github.com/silo-code/silo/commit/18e498e256af20653ec856bbdd845bcf7d177757))

## [0.63.0](https://github.com/silo-code/silo/compare/silo-v0.62.0...silo-v0.63.0) (2026-09-02)


### Features

* **navigator:** bold the active row's label in the View List ([#489](https://github.com/silo-code/silo/issues/489)) ([32106dc](https://github.com/silo-code/silo/commit/32106dcee032172fdd3d480629edc9d22b606444))
* **navigator:** move the Add-workspace "+" onto the Workspaces row ([#486](https://github.com/silo-code/silo/issues/486)) ([0fa6c26](https://github.com/silo-code/silo/commit/0fa6c261e2f0246648f9db88beae1709b7db1300))
* **navigator:** rework active-workspace and colored-group visuals ([#488](https://github.com/silo-code/silo/issues/488)) ([d944103](https://github.com/silo-code/silo/commit/d944103a6c9383916a4077f1dffa465c1138b478))

## [0.62.0](https://github.com/silo-code/silo/compare/silo-v0.61.0...silo-v0.62.0) (2026-09-02)


### Features

* **agents:** Agent Profiles phase 2 — addressing a profile by name (RFC 0033) ([#483](https://github.com/silo-code/silo/issues/483)) ([76b49c9](https://github.com/silo-code/silo/commit/76b49c90121dfd68671672abd4d643b6c7505823))

## [0.61.0](https://github.com/silo-code/silo/compare/silo-v0.60.0...silo-v0.61.0) (2026-09-02)


### Features

* **sdk:** ctx.storage cross-workspace directory resolution ([#481](https://github.com/silo-code/silo/issues/481)) ([0c9ec86](https://github.com/silo-code/silo/commit/0c9ec86e4185cdf77a9c5e1c25cc791228adf0e6))


### Bug Fixes

* **agents:** detect installed agents by install location, not PATH ([#477](https://github.com/silo-code/silo/issues/477)) ([e390db6](https://github.com/silo-code/silo/commit/e390db60f231d0b5fee34a672521fc6db66d2b12))

## [0.60.0](https://github.com/silo-code/silo/compare/silo-v0.59.0...silo-v0.60.0) (2026-09-01)


### Features

* **agents:** Agent Profiles phase 1 (RFC 0033) ([#471](https://github.com/silo-code/silo/issues/471)) ([61cb90f](https://github.com/silo-code/silo/commit/61cb90fa4a8a0345d12ce44a3bcb902f70183c25))


### Bug Fixes

* **agents:** stop the Hook Guard test flaking on EPIPE ([#468](https://github.com/silo-code/silo/issues/468)) ([d166516](https://github.com/silo-code/silo/commit/d166516ea606414d83ffc4638161eb76d3f7652d))
* **extension-host:** recognize Windows absolute paths in ctx.files scoping ([#473](https://github.com/silo-code/silo/issues/473)) ([e1d84c2](https://github.com/silo-code/silo/commit/e1d84c2e0b8f8926b87b0501962980a8bdd18691))
* **extension-host:** stage URL/npm installs correctly for every tempDir shape ([#474](https://github.com/silo-code/silo/issues/474)) ([b18460a](https://github.com/silo-code/silo/commit/b18460afd8fb14c9e0ee5bc3dd4b558a57ca3756))
* **release:** resync release-please manifest after sdk 0.42.0 shipped ([#472](https://github.com/silo-code/silo/issues/472)) ([4f80968](https://github.com/silo-code/silo/commit/4f809687fe56f43c3d9e5646b4e34972d3712824))

## [0.59.0](https://github.com/silo-code/silo/compare/silo-v0.58.0...silo-v0.59.0) (2026-08-31)


### Features

* **agents:** repair drifted session hooks on app startup, not just Settings ([#462](https://github.com/silo-code/silo/issues/462)) ([6f8af16](https://github.com/silo-code/silo/commit/6f8af1608bfdc424d203405c625f03a3284b06fb))
* **sdk:** add ctx.storage.globalDir()/workspaceDir() (RFC 0032) ([#458](https://github.com/silo-code/silo/issues/458)) ([041b475](https://github.com/silo-code/silo/commit/041b475ebb9bfc1bd7bfb2bde362b5c07434e15f))


### Bug Fixes

* **agents:** gate the session-capture hook to Silo terminals only ([#461](https://github.com/silo-code/silo/issues/461)) ([5cc5085](https://github.com/silo-code/silo/commit/5cc5085345e35356ea8a1c64a29b43f1292dc838))

## [0.58.0](https://github.com/silo-code/silo/compare/silo-v0.57.0...silo-v0.58.0) (2026-08-28)


### Features

* **theme-presets:** add White theme and polish the picker ([#448](https://github.com/silo-code/silo/issues/448)) ([dba730f](https://github.com/silo-code/silo/commit/dba730fd58362b907c286c9fd772fb129e1e9342))


### Bug Fixes

* **agents:** stop auto-sorting Recent view by duration ([#450](https://github.com/silo-code/silo/issues/450)) ([a00b68c](https://github.com/silo-code/silo/commit/a00b68c6078fc7e8e9b19e49287c23c9d5e6d05b))
* **terminal:** stop sweep probes from false-exiting live sessions ([#451](https://github.com/silo-code/silo/issues/451)) ([0397c1b](https://github.com/silo-code/silo/commit/0397c1b1aeadd3626954775c8134da9d3f298b05))

## [0.57.0](https://github.com/silo-code/silo/compare/silo-v0.56.0...silo-v0.57.0) (2026-08-28)


### ⚠ BREAKING CHANGES

* **sdk:** SettingRow enabled/dependent for gated sub-settings ([#442](https://github.com/silo-code/silo/issues/442))

### Features

* **navigator:** view arrangement — reorder, disable, and a stacked mode ([#440](https://github.com/silo-code/silo/issues/440)) ([8b68e7b](https://github.com/silo-code/silo/commit/8b68e7b081e7cd64f385fc3ad50dd764b507921d))
* **sdk:** SettingRow enabled/dependent for gated sub-settings ([#442](https://github.com/silo-code/silo/issues/442)) ([d88b579](https://github.com/silo-code/silo/commit/d88b5796ad39e8c514af299805cfdbb72d570994))
* **settings:** host-own settings page titles ([#444](https://github.com/silo-code/silo/issues/444)) ([48ad9b4](https://github.com/silo-code/silo/commit/48ad9b46f7ea3e82fca5e666df97897c5d74b641))


### Bug Fixes

* **release:** keep breaking commits on 0.x until we choose v1 ([#445](https://github.com/silo-code/silo/issues/445)) ([a6dd8e5](https://github.com/silo-code/silo/commit/a6dd8e54086d610f26e734f7d60777101c585822))

## [0.56.0](https://github.com/silo-code/silo/compare/silo-v0.55.0...silo-v0.56.0) (2026-08-27)


### Features

* **agents:** add OpenCode's in-app brand icon ([#436](https://github.com/silo-code/silo/issues/436)) ([dd8334e](https://github.com/silo-code/silo/commit/dd8334eb72c7aac42c307fbfdb946ec0f1fed0ed))
* **terminal:** drop redundant agent-name prefix from tab titles when the icon already shows it ([#437](https://github.com/silo-code/silo/issues/437)) ([1b6f9a4](https://github.com/silo-code/silo/commit/1b6f9a4dad78e3c9774e01397cd3f3db4eb12218))

## [0.55.0](https://github.com/silo-code/silo/compare/silo-v0.54.0...silo-v0.55.0) (2026-08-26)


### Features

* **agents:** bundle Agent Monitor as built-in silo.agents ([#431](https://github.com/silo-code/silo/issues/431)) ([6b5e951](https://github.com/silo-code/silo/commit/6b5e951e3ef507e9643fbe176dcbd618d3afbcac))
* **agents:** catalog modularization, OpenCode support, real agent icons ([#435](https://github.com/silo-code/silo/issues/435)) ([0f78118](https://github.com/silo-code/silo/commit/0f78118b6a6e7dc98fbdc2b6d52bd45c7d2281d0))
* **git-explorer:** auto-refresh commits list and add manual refresh ([#433](https://github.com/silo-code/silo/issues/433)) ([635fbc4](https://github.com/silo-code/silo/commit/635fbc43435612c5d597a1227cb36277e614e4a5))

## [0.54.0](https://github.com/silo-code/silo/compare/silo-v0.53.0...silo-v0.54.0) (2026-08-25)


### Features

* **agents:** resolve the foreground process on Windows ([#416](https://github.com/silo-code/silo/issues/416)) ([066b55b](https://github.com/silo-code/silo/commit/066b55b437704555f54e04fa442b7e4cd59610d7))


### Bug Fixes

* **navigator:** drop view row font size by 1px ([#426](https://github.com/silo-code/silo/issues/426)) ([be2b36e](https://github.com/silo-code/silo/commit/be2b36ef147ec0ac234a37a301853bbff0126480))
* **terminal:** read clipboard via Tauri plugin for context-menu Paste ([#429](https://github.com/silo-code/silo/issues/429)) ([916d4cd](https://github.com/silo-code/silo/commit/916d4cd52c0fa441f7f119a7b1c56f59503f2f61))
* **terminal:** wire Cmd+K clear shortcut and persist buffer on clear ([#428](https://github.com/silo-code/silo/issues/428)) ([0df7363](https://github.com/silo-code/silo/commit/0df736378b136f91002d429cc69c5b9dfbd67f98))

## [0.53.0](https://github.com/silo-code/silo/compare/silo-v0.52.0...silo-v0.53.0) (2026-08-25)


### Features

* **sdk:** add openPanelSheet, homeDir, confirmWithDontShowAgain ([#423](https://github.com/silo-code/silo/issues/423)) ([2a942f2](https://github.com/silo-code/silo/commit/2a942f241c6e6f23981c2e0ee2a7ec86401121ae))
* **theming:** give form fields and primary buttons real contrast in dark themes ([#417](https://github.com/silo-code/silo/issues/417)) ([b942c5e](https://github.com/silo-code/silo/commit/b942c5eed732bf41ce25777673a5b1485988e9e9))


### Bug Fixes

* **sdk:** pin Badge font sizes to absolute chrome tokens ([#424](https://github.com/silo-code/silo/issues/424)) ([8fc4fa0](https://github.com/silo-code/silo/commit/8fc4fa09c36d8bdb060ba0396c4b270223723f51))
* **terminal:** persist mouse-reporting encoding so restore recovers it ([#422](https://github.com/silo-code/silo/issues/422)) ([1c6b533](https://github.com/silo-code/silo/commit/1c6b533efe67fe5d39fde2020d1d3d7d2678a579))
* **theming:** keep light theme input borders at the region seam ([#421](https://github.com/silo-code/silo/issues/421)) ([956c388](https://github.com/silo-code/silo/commit/956c388005a8a2fd8c11763727c3b8a24263e85c))

## [0.52.0](https://github.com/silo-code/silo/compare/silo-v0.51.0...silo-v0.52.0) (2026-08-24)


### Features

* **agents:** add pi with activity detection and exact resume ([#391](https://github.com/silo-code/silo/issues/391)) ([3ea854f](https://github.com/silo-code/silo/commit/3ea854f27bd10561582c43dd89aa5fc5f6a2620c))
* **settings:** rebuild Settings on a new app-sheet surface ([#410](https://github.com/silo-code/silo/issues/410)) ([855bd28](https://github.com/silo-code/silo/commit/855bd28636cccc9fca009138fdd50f27ebd6667c))
* **terminal:** tell every terminal which tab and workspace it is ([#406](https://github.com/silo-code/silo/issues/406)) ([8d20d02](https://github.com/silo-code/silo/commit/8d20d02312aa9bc50d5f5a2334a1f4b638ec4355))


### Bug Fixes

* **docs:** version the OG image filename so X serves the new card ([#403](https://github.com/silo-code/silo/issues/403)) ([37509d7](https://github.com/silo-code/silo/commit/37509d7107f4bc402d0e0ae3aa7c92735d9eed9b))
* **terminal:** resolve file links against terminal cwd ([#413](https://github.com/silo-code/silo/issues/413)) ([c9acd5e](https://github.com/silo-code/silo/commit/c9acd5e61c48c0b1e9d3b4f82baa602f1b164c70))
* **terminal:** start the output reader for OSC and exit subscribers ([#409](https://github.com/silo-code/silo/issues/409)) ([2621d58](https://github.com/silo-code/silo/commit/2621d588d5e51d2d263c609a164d461734740dd7))
* **workspaces:** close add-workspace menu after permanent delete ([#414](https://github.com/silo-code/silo/issues/414)) ([81e0ed8](https://github.com/silo-code/silo/commit/81e0ed85eccc7cd50c44898d4d9d93dada8eda08))


### Performance Improvements

* **git-explorer:** virtualize the changed-file list ([#415](https://github.com/silo-code/silo/issues/415)) ([7c1eea4](https://github.com/silo-code/silo/commit/7c1eea4b7215976dc2e64423439a8533300e5716))

## [0.51.0](https://github.com/silo-code/silo/compare/silo-v0.50.1...silo-v0.51.0) (2026-08-23)


### Features

* **git-explorer:** add a command for opening the Branches modal ([#398](https://github.com/silo-code/silo/issues/398)) ([a3d71ce](https://github.com/silo-code/silo/commit/a3d71ce8e4d4d0a6300f52384ab278ff49e3ad89))


### Bug Fixes

* **git:** treat a missing worktree cwd as no worktrees, not a raw error ([#402](https://github.com/silo-code/silo/issues/402)) ([08b1128](https://github.com/silo-code/silo/commit/08b112850e2e8efbe1421acb474c842daa6f6184))
* **keybindings:** dispatch user-assigned keys for commands with no default ([#395](https://github.com/silo-code/silo/issues/395)) ([ad01a83](https://github.com/silo-code/silo/commit/ad01a8300d2298a1d9c7f1063efb0457bcd83317))
* **layout:** ctx.log.show() actually selects the caller's Output channel ([#399](https://github.com/silo-code/silo/issues/399)) ([1ac907d](https://github.com/silo-code/silo/commit/1ac907d794a695dee4faea23e730214cffdaf7fe))

## [0.50.1](https://github.com/silo-code/silo/compare/silo-v0.50.0...silo-v0.50.1) (2026-08-23)


### Bug Fixes

* **layout:** keyboard region-entry skips a panel's own header chrome ([#392](https://github.com/silo-code/silo/issues/392)) ([200aa31](https://github.com/silo-code/silo/commit/200aa3172ce2187e4b02060893f1087e96457ade))
* **navigator:** hide view-header border when view list is hidden ([#394](https://github.com/silo-code/silo/issues/394)) ([cf8d963](https://github.com/silo-code/silo/commit/cf8d963fec9e3de4713d81fd82ac784737e1bd50))

## [0.50.0](https://github.com/silo-code/silo/compare/silo-v0.49.0...silo-v0.50.0) (2026-08-21)


### Features

* **desktop:** add optional UI freeze probe for Prod dogfood ([#387](https://github.com/silo-code/silo/issues/387)) ([46d141f](https://github.com/silo-code/silo/commit/46d141f6b89763b98c66b094a3ee42e1fdb30617))
* **docs:** replace the OG/Twitter card with a branded banner ([#386](https://github.com/silo-code/silo/issues/386)) ([52c93ad](https://github.com/silo-code/silo/commit/52c93ad79f9ca6edbc0cfa03335ee8c4f868cec8))
* **git:** publish GitAPI.remotes for forge-aware extensions ([#381](https://github.com/silo-code/silo/issues/381)) ([2799d55](https://github.com/silo-code/silo/commit/2799d557fdcad3683c1a642538e82f4df14c3ace))
* **navigator:** scale up the view list type, icons, and row padding ([#385](https://github.com/silo-code/silo/issues/385)) ([34b3b62](https://github.com/silo-code/silo/commit/34b3b62c9036fb9f2b5874269745f45e7dff08ce))
* **side-panels:** SideDock layout tree with free-form splits ([#388](https://github.com/silo-code/silo/issues/388)) ([a11492e](https://github.com/silo-code/silo/commit/a11492e50e9f12eb44412007a026ec3f101eec46))


### Bug Fixes

* **extensions:** don't offer an update the running host can't run ([#382](https://github.com/silo-code/silo/issues/382)) ([8f4f4e3](https://github.com/silo-code/silo/commit/8f4f4e3b968865605309ae7f9e19e109b5bbe37c))
* **terminal:** gate PROTO_VERSION app_boot log to unix, fix Windows release build ([#380](https://github.com/silo-code/silo/issues/380)) ([6e033ba](https://github.com/silo-code/silo/commit/6e033babd6200bea7832fe0040187eb0044be458))

## [0.49.0](https://github.com/silo-code/silo/compare/silo-v0.48.0...silo-v0.49.0) (2026-08-18)


### Features

* **git-explorer:** remove a locked worktree in one confirmation ([#372](https://github.com/silo-code/silo/issues/372)) ([7fd141f](https://github.com/silo-code/silo/commit/7fd141f94d17fe204fe593b16be4a4b4b73121e0))
* **terminal:** statusbar startup + session-host backpressure (phase 1–2) ([#368](https://github.com/silo-code/silo/issues/368)) ([87a340b](https://github.com/silo-code/silo/commit/87a340b6b52525c485a4a98c189d89e5b18d76a5))
* **website:** add agent trust band under hero demo ([#364](https://github.com/silo-code/silo/issues/364)) ([ef0b7a4](https://github.com/silo-code/silo/commit/ef0b7a4628d43614ddd6a293de73826de7a31182))
* **website:** update homepage demo's Navigator to the new view list ([#365](https://github.com/silo-code/silo/issues/365)) ([b9e4d1d](https://github.com/silo-code/silo/commit/b9e4d1d6fdad38001727c1fb3b86127422edd0d0))


### Bug Fixes

* **docs:** move the extension tutorial off the /guide/getting-started URL ([#369](https://github.com/silo-code/silo/issues/369)) ([ba91e37](https://github.com/silo-code/silo/commit/ba91e37020b5829174b3d579ce72926fcf59565e))
* **docs:** win the shell-vs-marketing CSS cascade on wide viewports ([#362](https://github.com/silo-code/silo/issues/362)) ([0555347](https://github.com/silo-code/silo/commit/05553478c7843b5c16e100195b4eb07cf6fd6fd7))
* **layout:** stop the peeked side panel hanging 36px below the column ([#367](https://github.com/silo-code/silo/issues/367)) ([3357962](https://github.com/silo-code/silo/commit/3357962ee1659aa8c6c62a57b8ff952a153adc87))

## [0.48.0](https://github.com/silo-code/silo/compare/silo-v0.47.0...silo-v0.48.0) (2026-08-14)


### Features

* **navigator:** list every view instead of hiding them in a dropdown ([#360](https://github.com/silo-code/silo/issues/360)) ([49b7478](https://github.com/silo-code/silo/commit/49b74781ac5e0c92fb280e8f0aa8f32a64cb8f80))


### Bug Fixes

* **layout:** sync side panel active tab on workspace switch ([#358](https://github.com/silo-code/silo/issues/358)) ([0730aa6](https://github.com/silo-code/silo/commit/0730aa6836265be8ff1ef9f2f7a9892333cc91db))

## [0.47.0](https://github.com/silo-code/silo/compare/silo-v0.46.1...silo-v0.47.0) (2026-08-13)


### Features

* **git:** publish a live GitAPI.watchRepo session (ADR 0037) ([#353](https://github.com/silo-code/silo/issues/353)) ([40b486c](https://github.com/silo-code/silo/commit/40b486c83750cf9bc2161b9f8f133085a143f436))


### Bug Fixes

* **docs:** eliminate homepage load flicker and defer story WebMs ([#350](https://github.com/silo-code/silo/issues/350)) ([bdc87cd](https://github.com/silo-code/silo/commit/bdc87cdb96df10363ce4fced110951148e54d73f))
* **macos:** declare NSLocalNetworkUsageDescription in Info.plist ([#357](https://github.com/silo-code/silo/issues/357)) ([6981149](https://github.com/silo-code/silo/commit/6981149f32d7ce40d0a2d497708e3873f67a3508))
* **terminal:** stop reattach from clobbering an agent tab's persisted title ([#352](https://github.com/silo-code/silo/issues/352)) ([b4804ae](https://github.com/silo-code/silo/commit/b4804ae6ea35ed17bb7a76abf1ff4f65d7be5ba5))

## [0.46.1](https://github.com/silo-code/silo/compare/silo-v0.46.0...silo-v0.46.1) (2026-08-12)


### Bug Fixes

* **updates:** re-check for stale handle before installing ([#348](https://github.com/silo-code/silo/issues/348)) ([8184825](https://github.com/silo-code/silo/commit/81848259412ff91b346c83965d03710d37804d25))

## [0.46.0](https://github.com/silo-code/silo/compare/silo-v0.45.0...silo-v0.46.0) (2026-08-12)


### Features

* **docs:** ship React marketing homepage as @silo-code/website ([#342](https://github.com/silo-code/silo/issues/342)) ([fd36921](https://github.com/silo-code/silo/commit/fd36921c4d18fea7a731510e0e55072cdc7134ba))


### Bug Fixes

* **agents:** detect Claude's new circle spinner and hide status glyphs in titles ([#345](https://github.com/silo-code/silo/issues/345)) ([a92f08c](https://github.com/silo-code/silo/commit/a92f08cc0522d6e35d8469dd8f22f66885790c13))
* **docs:** disambiguate homepage title and add sameAs for branded search ([#344](https://github.com/silo-code/silo/issues/344)) ([6c7609c](https://github.com/silo-code/silo/commit/6c7609cac556a3d2ca618452172db5f762ba32d3))
* **docs:** fix badge/theme-preset drift in silo-demos.css and add a sync check ([76f66b7](https://github.com/silo-code/silo/commit/76f66b723a7269829add00f94fa03c205efebbe9))
* **website:** resume feature videos on mobile Safari after they stop ([#347](https://github.com/silo-code/silo/issues/347)) ([544b1ed](https://github.com/silo-code/silo/commit/544b1ed6fcf441537d5c9de81de0e42deb640670))

## [0.45.0](https://github.com/silo-code/silo/compare/silo-v0.44.1...silo-v0.45.0) (2026-08-11)


### Features

* **git-explorer:** notify when a worktree is created or its folder goes missing ([#339](https://github.com/silo-code/silo/issues/339)) ([f65bd1c](https://github.com/silo-code/silo/commit/f65bd1ccc74d6531b6c54b37cec8823c30c481d0))
* **updates:** unify update UI, add in-app changelog and skip-version ([#341](https://github.com/silo-code/silo/issues/341)) ([fd19c10](https://github.com/silo-code/silo/commit/fd19c106342160cf8ab8d9e1bdc393692c6223ec))

## [0.44.1](https://github.com/silo-code/silo/compare/silo-v0.44.0...silo-v0.44.1) (2026-08-10)


### Bug Fixes

* **pty-host:** reap PTY sessions whose workspace no longer exists ([#336](https://github.com/silo-code/silo/issues/336)) ([a3337cd](https://github.com/silo-code/silo/commit/a3337cd22c3416d6b258f768383ad1f3e804f30b))
* **pty-host:** stop the maintenance sweep's timer from firing during CI ([#338](https://github.com/silo-code/silo/issues/338)) ([69817be](https://github.com/silo-code/silo/commit/69817be84904fdd5dfa9040f69c671c098acda2a))

## [0.44.0](https://github.com/silo-code/silo/compare/silo-v0.43.1...silo-v0.44.0) (2026-08-09)


### Features

* **docs:** show app and SDK changelogs on the docs site ([#335](https://github.com/silo-code/silo/issues/335)) ([7f51c06](https://github.com/silo-code/silo/commit/7f51c06374dce098a486fe7379c5cca0f43cf809))
* **layout:** add global side panel layout option ([#334](https://github.com/silo-code/silo/issues/334)) ([6beca68](https://github.com/silo-code/silo/commit/6beca6818075d5b7e04e346b533803e65d26f6df))


### Bug Fixes

* **file-explorer:** fix rename arrow-key focus loss and follow renamed file in open editors ([#332](https://github.com/silo-code/silo/issues/332)) ([87b64f4](https://github.com/silo-code/silo/commit/87b64f498c7a7d646475a1d38c3a0ed0f141e3bb)), closes [#327](https://github.com/silo-code/silo/issues/327)

## [0.43.1](https://github.com/silo-code/silo/compare/silo-v0.43.0...silo-v0.43.1) (2026-08-07)


### Bug Fixes

* **extension-host:** fix cross-workspace, split-dock, and window-refocus tab-focus bugs ([#328](https://github.com/silo-code/silo/issues/328)) ([e0edbff](https://github.com/silo-code/silo/commit/e0edbff758df146a287479a5d92e0e385b2bfca8))

## [0.43.0](https://github.com/silo-code/silo/compare/silo-v0.42.0...silo-v0.43.0) (2026-08-07)


### Features

* **layout:** give Laptop Mode its own layout and size side columns in px ([#323](https://github.com/silo-code/silo/issues/323)) ([b1f049d](https://github.com/silo-code/silo/commit/b1f049d8c7c84b42dd46ffb3be14a9e86c34b337))
* **navigator:** turn Workspaces panel into contributed Navigator views ([#325](https://github.com/silo-code/silo/issues/325)) ([0d3b7f8](https://github.com/silo-code/silo/commit/0d3b7f81b593bba68467a1a9652d201daa72eeed))

## [0.42.0](https://github.com/silo-code/silo/compare/silo-v0.41.0...silo-v0.42.0) (2026-08-04)


### Features

* **sdk:** add whole-tab highlight adornment API ([#317](https://github.com/silo-code/silo/issues/317)) ([b98dd86](https://github.com/silo-code/silo/commit/b98dd86c035c7c52bd9bb0cd1591d7b52e6997fa))


### Bug Fixes

* **extension-host:** make WorkspaceDock the sole authority on its active panel ([#321](https://github.com/silo-code/silo/issues/321)) ([9492fdd](https://github.com/silo-code/silo/commit/9492fdd01ba544dee684f12fd5dad258051e1771)), closes [#320](https://github.com/silo-code/silo/issues/320)

## [0.41.0](https://github.com/silo-code/silo/compare/silo-v0.40.0...silo-v0.41.0) (2026-08-01)


### Features

* **agent-inspector:** add show-all-terminals checkbox ([#313](https://github.com/silo-code/silo/issues/313)) ([8946f8b](https://github.com/silo-code/silo/commit/8946f8b4a9e76d27dec4428eabaf1047905a8ff5))
* **update-server:** add analytics proxy in front of the updater endpoint ([#315](https://github.com/silo-code/silo/issues/315)) ([aef477e](https://github.com/silo-code/silo/commit/aef477ebe2bfde765cb82d36a18215c04d6c1b81))


### Bug Fixes

* **terminal:** detect delimited file paths that contain spaces ([#316](https://github.com/silo-code/silo/issues/316)) ([1a5d0bd](https://github.com/silo-code/silo/commit/1a5d0bd6eb7e1660b8cdfa9d88796773d881ecf3))

## [0.40.0](https://github.com/silo-code/silo/compare/silo-v0.39.0...silo-v0.40.0) (2026-07-31)


### Features

* **sdk:** add Activity chrome and tab adornment APIs ([#310](https://github.com/silo-code/silo/issues/310)) ([78a82ae](https://github.com/silo-code/silo/commit/78a82ae2ea9866b176e03ba47c3064c7e35d6297))

## [0.39.0](https://github.com/silo-code/silo/compare/silo-v0.38.0...silo-v0.39.0) (2026-07-30)


### Features

* **agents:** ctx.agents surface with multi-agent detection, resume, and reboot recovery ([#299](https://github.com/silo-code/silo/issues/299)) ([d125828](https://github.com/silo-code/silo/commit/d1258287b8478cee4ac502407d481bd658150845))
* **docs:** add a favicon ([#297](https://github.com/silo-code/silo/issues/297)) ([e419a8d](https://github.com/silo-code/silo/commit/e419a8d3825965c095eea32ee1531893119c38ac))
* **docs:** show a live GitHub star count in the nav ([#296](https://github.com/silo-code/silo/issues/296)) ([050e46c](https://github.com/silo-code/silo/commit/050e46c22e13f370f7b07029b04bbdea03854dc6))


### Bug Fixes

* **docs:** round the favicon's corners ([#298](https://github.com/silo-code/silo/issues/298)) ([79965e8](https://github.com/silo-code/silo/commit/79965e8dca626a789a555cfd9f16db13266e7c48))
* **git-explorer:** keep the UI responsive when removing multiple worktrees ([#294](https://github.com/silo-code/silo/issues/294)) ([d130181](https://github.com/silo-code/silo/commit/d130181c3a531767bbbf1d23faf639d22cc82135))

## [0.38.0](https://github.com/silo-code/silo/compare/silo-v0.37.0...silo-v0.38.0) (2026-07-27)


### Features

* **workspaces:** notify when a workspace's extra folder is gone from disk ([#293](https://github.com/silo-code/silo/issues/293)) ([a05431d](https://github.com/silo-code/silo/commit/a05431d57afe4421c893780fe683bac5a2ab764f))


### Bug Fixes

* **git-explorer:** don't mislabel unrelated workspace folders as missing worktrees ([#289](https://github.com/silo-code/silo/issues/289)) ([391774e](https://github.com/silo-code/silo/commit/391774ef39b5abe0bb9b97aa555e9e9b8cff01d7))
* **git-explorer:** handle a workspace folder that no longer exists on disk ([#292](https://github.com/silo-code/silo/issues/292)) ([213bb99](https://github.com/silo-code/silo/commit/213bb99cf6e36fb7fc8dcde272f892f615c44b2e))
* **git-explorer:** treat removing an already-gone worktree as success ([#291](https://github.com/silo-code/silo/issues/291)) ([22b08de](https://github.com/silo-code/silo/commit/22b08de4bc44cd45d6ef39cc26716a95f38205f3))

## [0.37.0](https://github.com/silo-code/silo/compare/silo-v0.36.1...silo-v0.37.0) (2026-07-25)


### Features

* **file-explorer:** add worktree badge, icon-button parity, and bug fixes ([#285](https://github.com/silo-code/silo/issues/285)) ([e9e1ae5](https://github.com/silo-code/silo/commit/e9e1ae5cead3ad6e61964e92e7e968d21281e715))
* **git-explorer:** make "View Commits" a full-panel takeover ([#287](https://github.com/silo-code/silo/issues/287)) ([39f2ae6](https://github.com/silo-code/silo/commit/39f2ae683fa720aede0abf4aca852746ea29e9ee))

## [0.36.1](https://github.com/silo-code/silo/compare/silo-v0.36.0...silo-v0.36.1) (2026-07-24)


### Bug Fixes

* **git-explorer:** scope "View Commits" to the branch, add exact total ([#283](https://github.com/silo-code/silo/issues/283)) ([44956f7](https://github.com/silo-code/silo/commit/44956f7b4888389dccfa281a56fa1fb8c9117e74))

## [0.36.0](https://github.com/silo-code/silo/compare/silo-v0.35.0...silo-v0.36.0) (2026-07-24)


### Features

* **git-explorer:** add "View Commits" drill-down to the git panel ([#282](https://github.com/silo-code/silo/issues/282)) ([31e04a2](https://github.com/silo-code/silo/commit/31e04a2c59c143eb51a0f54fc333ed767e2cc4db))
* **layout:** add Laptop Mode — auto-hide side panels on a small screen ([#280](https://github.com/silo-code/silo/issues/280)) ([6d25170](https://github.com/silo-code/silo/commit/6d2517059b2b420eed0fa927235624c168c6fa3f))

## [0.35.0](https://github.com/silo-code/silo/compare/silo-v0.34.1...silo-v0.35.0) (2026-07-22)


### Features

* **terminals:** add terminal/link context-menu contribution surface ([#277](https://github.com/silo-code/silo/issues/277)) ([d1277b2](https://github.com/silo-code/silo/commit/d1277b2b10795132e4abcc86281ab22a0b34491d))

## [0.34.1](https://github.com/silo-code/silo/compare/silo-v0.34.0...silo-v0.34.1) (2026-07-21)


### Bug Fixes

* **markdown-preview:** render unsaved buffer instead of disk-only ([#271](https://github.com/silo-code/silo/issues/271)) ([2ae1db9](https://github.com/silo-code/silo/commit/2ae1db908cd9e6ce7180b1cb6b2050d3cae38860)), closes [#270](https://github.com/silo-code/silo/issues/270)
* **terminal:** unify link click/hover/right-click behavior across link types ([#275](https://github.com/silo-code/silo/issues/275)) ([fe15d25](https://github.com/silo-code/silo/commit/fe15d2587294c0d43416c3d2f21fa6b6f6ef3257))

## [0.34.0](https://github.com/silo-code/silo/compare/silo-v0.33.1...silo-v0.34.0) (2026-07-19)


### Features

* **keybindings:** edit shortcuts in Settings without opening JSON ([#269](https://github.com/silo-code/silo/issues/269)) ([3e4f1c7](https://github.com/silo-code/silo/commit/3e4f1c7389a7e085e03b96e86877621c53509add))
* **sdk:** modal design system — component kit, host tokens, and migrations (RFC 0016) ([#265](https://github.com/silo-code/silo/issues/265)) ([30c48f7](https://github.com/silo-code/silo/commit/30c48f7a6b0564185e68afe0a169233cb66cc6f6))

## [0.33.1](https://github.com/silo-code/silo/compare/silo-v0.33.0...silo-v0.33.1) (2026-07-18)


### Bug Fixes

* **diff:** scope git diffs to the file's workspace root ([#262](https://github.com/silo-code/silo/issues/262)) ([b5e2bef](https://github.com/silo-code/silo/commit/b5e2beff89c601be5d75bbd4fdba1c5a95e2c214))
* **modal:** don't forward dismiss events as showModal results ([#261](https://github.com/silo-code/silo/issues/261)) ([81b1bb5](https://github.com/silo-code/silo/commit/81b1bb58e9bdf1eadaf4c2b83867155262dd282b))

## [0.33.0](https://github.com/silo-code/silo/compare/silo-v0.32.0...silo-v0.33.0) (2026-07-17)


### Features

* **git-explorer:** pending remove feedback for worktrees ([#259](https://github.com/silo-code/silo/issues/259)) ([cf2c0ac](https://github.com/silo-code/silo/commit/cf2c0ac7f27091dab0645f985079142ec2a9aaaa))
* **git-explorer:** surface worktree manager from the Git header ([#260](https://github.com/silo-code/silo/issues/260)) ([070d259](https://github.com/silo-code/silo/commit/070d2596b0ba45a05c7d9da16219c74afe8553a6))
* **workspaces:** polish properties modal and related surfaces ([#256](https://github.com/silo-code/silo/issues/256)) ([019bb71](https://github.com/silo-code/silo/commit/019bb71ce216393b0401b8e17267953a3c345a88))

## [0.32.0](https://github.com/silo-code/silo/compare/silo-v0.31.0...silo-v0.32.0) (2026-07-17)


### Features

* **extension-host:** dispatch workspace context-menu contributions (RFC 0013) ([#252](https://github.com/silo-code/silo/issues/252)) ([763e5ee](https://github.com/silo-code/silo/commit/763e5ee970e14d218d7c612e0343087d47c3a15e)), closes [#244](https://github.com/silo-code/silo/issues/244)
* **extensions-core:** workspace properties modal redesign (RFC 0015) ([#253](https://github.com/silo-code/silo/issues/253)) ([573f8c7](https://github.com/silo-code/silo/commit/573f8c75475aab6404bebeffbe7dd6fa17af82c9))
* **sdk:** context-menu contribution types + registerContextMenuItem (RFC 0013) ([#249](https://github.com/silo-code/silo/issues/249)) ([0e28e7a](https://github.com/silo-code/silo/commit/0e28e7a2eaa6cd22cf706a025e44fd44b2fad909))
* **sdk:** workspace property page types + registerPropertyPage (RFC 0015) ([#251](https://github.com/silo-code/silo/issues/251)) ([5ef6439](https://github.com/silo-code/silo/commit/5ef6439114f4462f831b5dd01989a346aa2f6363)), closes [#243](https://github.com/silo-code/silo/issues/243)
* **terminals:** log PTY create/delete + a periodic per-workspace census ([#238](https://github.com/silo-code/silo/issues/238)) ([57d960d](https://github.com/silo-code/silo/commit/57d960d4e970bd0e7f2503b2d62b776bbdd9f4ee))
* **workspaces:** educational close/delete popups with a "don't show again" checkbox ([#237](https://github.com/silo-code/silo/issues/237)) ([ae7b9f1](https://github.com/silo-code/silo/commit/ae7b9f12ee9c9d814129a6d9daef6894621c8b1a))


### Bug Fixes

* **git:** commit-msg hook PATH + unreadable commit-error modal ([#240](https://github.com/silo-code/silo/issues/240)) ([0a0da18](https://github.com/silo-code/silo/commit/0a0da18bc9536a52cc153b98f6877e13b06bc593))
* **terminals:** keep PTYs on soft-close; reap them on workspace delete ([#234](https://github.com/silo-code/silo/issues/234)) ([b135229](https://github.com/silo-code/silo/commit/b135229ff78810e0911b3b88aa883111b228300c))

## [0.31.0](https://github.com/silo-code/silo/compare/silo-v0.30.0...silo-v0.31.0) (2026-07-15)


### Features

* **extensions:** nudge new users to the Extensions settings panel ([#232](https://github.com/silo-code/silo/issues/232)) ([4add02f](https://github.com/silo-code/silo/commit/4add02f5f7c3a041fb800a57345d59b0fa4de1ae))
* **workspaces:** align empty-state open menu with groups and blended mark ([#231](https://github.com/silo-code/silo/issues/231)) ([b678380](https://github.com/silo-code/silo/commit/b678380c576f6897a9a07bc83ddd95736e90c596))

## [0.30.0](https://github.com/silo-code/silo/compare/silo-v0.29.2...silo-v0.30.0) (2026-07-15)


### Features

* **editor:** add per-tab word wrap / minimap toggle to context menu ([#226](https://github.com/silo-code/silo/issues/226)) ([e50633b](https://github.com/silo-code/silo/commit/e50633ba33a7f4f1f52caafcd70d043a66ff50fd))
* **extensions:** surface pending extension updates in status bar, settings rail, and app menu ([#224](https://github.com/silo-code/silo/issues/224)) ([00e5911](https://github.com/silo-code/silo/commit/00e5911ff1c154f4b4cbda9e26f0276caf4e310c))


### Bug Fixes

* **release:** scope npm publish steps to their own package ([#227](https://github.com/silo-code/silo/issues/227)) ([b3d8a44](https://github.com/silo-code/silo/commit/b3d8a4490e6a9397b743ad8dd7c5fafb3ee70c0a))
* **workspaces:** tighten badge styling and stop over-truncating names ([#222](https://github.com/silo-code/silo/issues/222)) ([81b52d8](https://github.com/silo-code/silo/commit/81b52d86acdedccae5390e6927487f92f7b08495))

## [0.29.2](https://github.com/silo-code/silo/compare/silo-v0.29.1...silo-v0.29.2) (2026-07-15)


### Bug Fixes

* **release:** reconcile release-please manifest with the manual sdk 0.26.0 bump ([#218](https://github.com/silo-code/silo/issues/218)) ([f3787c6](https://github.com/silo-code/silo/commit/f3787c6b990cd50267a6497aba25d6db25a018a4))

## [0.29.1](https://github.com/silo-code/silo/compare/silo-v0.29.0...silo-v0.29.1) (2026-07-14)


### Bug Fixes

* **processes:** correct getState() docs, avoid redundant allWorkspaces scan ([#213](https://github.com/silo-code/silo/issues/213)) ([1fdcef3](https://github.com/silo-code/silo/commit/1fdcef3d5602e35dcb757837e85de11ef7846240))

## [0.29.0](https://github.com/silo-code/silo/compare/silo-v0.28.0...silo-v0.29.0) (2026-07-14)


### Features

* **dock:** show a tooltip with the full tab name when the label is truncated ([#208](https://github.com/silo-code/silo/issues/208)) ([978b3b4](https://github.com/silo-code/silo/commit/978b3b43f3c5f42bba35dfc9acb983ba254eb300))
* **processes:** host-built process trees via enableStats({ trees: true }) ([#212](https://github.com/silo-code/silo/issues/212)) ([812b41a](https://github.com/silo-code/silo/commit/812b41a51387a66bf2434eebc51b9f3ad1a4d174))
* **settings:** align Extensions & Shortcuts chrome with the shared button/modal system ([#211](https://github.com/silo-code/silo/issues/211)) ([a976705](https://github.com/silo-code/silo/commit/a9767055c9650f24dc0bd3d81cd3dc4fb97bf844))

## [0.28.0](https://github.com/silo-code/silo/compare/silo-v0.27.0...silo-v0.28.0) (2026-07-13)


### Features

* **git:** add worktree manager to the Git panel ([#207](https://github.com/silo-code/silo/issues/207)) ([2081e26](https://github.com/silo-code/silo/commit/2081e26414db8f1cf25d24e144797387527ce503))


### Bug Fixes

* **dock:** shrink editor/terminal tabs to fit instead of scrolling ([#205](https://github.com/silo-code/silo/issues/205)) ([e89949e](https://github.com/silo-code/silo/commit/e89949ee7a5f4f20fff5e2847d829cd35c48612d))
* **registry:** give the update-available badge a warn color and capitalized label ([#204](https://github.com/silo-code/silo/issues/204)) ([9756e71](https://github.com/silo-code/silo/commit/9756e713f1db3cc11c4fc4814b16fe0cdfcacb77))
* **workspaces:** desync busy status dots across workspaces ([#206](https://github.com/silo-code/silo/issues/206)) ([28aa17f](https://github.com/silo-code/silo/commit/28aa17f071776b99c016e62125796ac4dde8ff3c))
* **workspaces:** make busy status indicator more noticeable ([#202](https://github.com/silo-code/silo/issues/202)) ([e83ab9f](https://github.com/silo-code/silo/commit/e83ab9f6cbb775cda37e1a8d739f749452be89c7))

## [0.27.0](https://github.com/silo-code/silo/compare/silo-v0.26.0...silo-v0.27.0) (2026-07-13)


### Features

* **registry:** app-side extension registry — browse, install, update (RFC 0014 P1) ([#199](https://github.com/silo-code/silo/issues/199)) ([759c37b](https://github.com/silo-code/silo/commit/759c37bd1db0d1902874d5a37340ad5e8c6a7661))


### Bug Fixes

* **extensions:** show registry display name in detail view, add browse row actions ([#201](https://github.com/silo-code/silo/issues/201)) ([87da69c](https://github.com/silo-code/silo/commit/87da69c48882dca92e0ba0f7d79bd8b734d0834d))

## [0.26.0](https://github.com/silo-code/silo/compare/silo-v0.25.0...silo-v0.26.0) (2026-07-13)


### Features

* **extensions:** track install source, support updates, revamp settings UI ([#187](https://github.com/silo-code/silo/issues/187)) ([e151617](https://github.com/silo-code/silo/commit/e1516178fc8c1e9ed37da9791bdd4ce96a15dea3))
* **webview:** cross-origin iframe bridge + public SDK surface ([#189](https://github.com/silo-code/silo/issues/189)) ([fcf585a](https://github.com/silo-code/silo/commit/fcf585acd4899a7361e873518224eefcb3b87c82))


### Bug Fixes

* **context7:** trim description under 200 chars, exclude CLAUDE.md ([36ff1b2](https://github.com/silo-code/silo/commit/36ff1b2b06ca05751f2c7537638e7a54f5ed50bc))
* **release:** bump create-silo-extension past its already-published version ([#194](https://github.com/silo-code/silo/issues/194)) ([0a28b95](https://github.com/silo-code/silo/commit/0a28b952e767c2002ffdc2b1a2ba99b5ee1e8413))
* **skills:** harden verifier-gui against wrong-instance attach and eval timeouts ([605212b](https://github.com/silo-code/silo/commit/605212b8981efb82eb525c15b819a517a10d7d4a))
* **webview-bridge:** re-handshake reliability, contentWindow instability, dock focus, sticky headers ([#191](https://github.com/silo-code/silo/issues/191)) ([fc58f28](https://github.com/silo-code/silo/commit/fc58f2833b4ef7a4dc50c2d5d11902e4fff83333))
* **webview-bridge:** security gate, Windows origin, pending-RPC cleanup, permission re-check ([#193](https://github.com/silo-code/silo/issues/193)) ([578f39b](https://github.com/silo-code/silo/commit/578f39b0f44ceca7dd623ee879c31601a7182591))

## [0.25.0](https://github.com/silo-code/silo/compare/silo-v0.24.0...silo-v0.25.0) (2026-07-09)


### Features

* **agent-monitor:** flag restored status as unconfirmed after a long gap ([89a9b3d](https://github.com/silo-code/silo/commit/89a9b3dc288f243d761debf0cf5bfe6752182220))
* **agent-monitor:** persist per-terminal status across app restarts ([fd2a2f7](https://github.com/silo-code/silo/commit/fd2a2f797c3d667b939cb3e8617be160ee3df8b8))
* **dock:** add maximize/restore toggle for center dock groups ([#186](https://github.com/silo-code/silo/issues/186)) ([5e705e3](https://github.com/silo-code/silo/commit/5e705e3466204d4cb73061d63a81d16aa74be717)), closes [#141](https://github.com/silo-code/silo/issues/141)
* **markdown-preview:** render mermaid fenced code blocks as diagrams ([#185](https://github.com/silo-code/silo/issues/185)) ([f263f71](https://github.com/silo-code/silo/commit/f263f71a651646fdd768730aa58056cbbe7986f9))


### Bug Fixes

* **git-explorer:** persist per-repo collapse state across workspace switches ([#182](https://github.com/silo-code/silo/issues/182)) ([22cbd0f](https://github.com/silo-code/silo/commit/22cbd0f763d399cd57ec8b2c71202f67c8190bca))
* **markdown-preview:** persist scroll position across workspace switches ([#184](https://github.com/silo-code/silo/issues/184)) ([4fdc588](https://github.com/silo-code/silo/commit/4fdc588fd9c73d2d6dd14dfd67bb2aadc77c5917))
* **sdk:** rewrite extensionless relative imports in the published dist ([#181](https://github.com/silo-code/silo/issues/181)) ([4f910ae](https://github.com/silo-code/silo/commit/4f910aefae3f90256800fab537f8a94b1c519d92))

## [0.24.0](https://github.com/silo-code/silo/compare/silo-v0.23.1...silo-v0.24.0) (2026-07-06)


### Features

* **agent-monitor:** needs-attention settings, timer-demotion fixes, and status polish ([60679a2](https://github.com/silo-code/silo/commit/60679a2b62c1949a82e1364f685802f025e36dfe))

## [0.23.1](https://github.com/silo-code/silo/compare/silo-v0.23.0...silo-v0.23.1) (2026-07-06)


### Bug Fixes

* **extension-host:** prevent double Tauri event bridge via setupInProgress guard ([5d8b6ae](https://github.com/silo-code/silo/commit/5d8b6ae61a612949a7a4d45260f2bf9069bb3c85))

## [0.23.0](https://github.com/silo-code/silo/compare/silo-v0.22.0...silo-v0.23.0) (2026-07-06)


### Features

* **examples:** agent-monitor — at-a-glance agent status in the Workspaces panel ([#169](https://github.com/silo-code/silo/issues/169)) ([ea74226](https://github.com/silo-code/silo/commit/ea74226832b2bb40fb811aa76d450276e6456bc4))
* **sdk:** add ctx.terminals.subscribeOutput for raw PTY output access ([#174](https://github.com/silo-code/silo/issues/174)) ([8a16a9e](https://github.com/silo-code/silo/commit/8a16a9e4b1f4fab61af6d5feefcee168c7a6d461))


### Bug Fixes

* **agent-monitor:** debounce ✳ idle signal with subscribeOutput ([#176](https://github.com/silo-code/silo/issues/176)) ([b05d907](https://github.com/silo-code/silo/commit/b05d9074e2500dd03216ce56fe89cc2df0f749a7))
* **agent-monitor:** re-subscribe OSC when terminal PTY spawns after initial poll timeout ([8171835](https://github.com/silo-code/silo/commit/8171835badb55e5c255b926893d3a380736e858e))
* **agent-monitor:** sync built bundle to both silo and silo-dev install paths ([199b3d4](https://github.com/silo-code/silo/commit/199b3d4338b0e9faf4481047caf8c63b15a05608))

## [0.22.0](https://github.com/silo-code/silo/compare/silo-v0.21.1...silo-v0.22.0) (2026-07-05)


### Features

* **sdk:** add non-breaking Part B surface (docs, terminal, fs, exec, search, net) ([#168](https://github.com/silo-code/silo/issues/168)) ([ec2ab1c](https://github.com/silo-code/silo/commit/ec2ab1c1ee0c9daafbfa93b97a20d839989a7e49))
* **workspaces:** close and restore workspace groups ([#170](https://github.com/silo-code/silo/issues/170)) ([1727d91](https://github.com/silo-code/silo/commit/1727d916a78a4b81d107becc0d2b709cf91f719a))

## [0.21.1](https://github.com/silo-code/silo/compare/silo-v0.21.0...silo-v0.21.1) (2026-07-02)


### Bug Fixes

* **ci:** use MSI-compatible numeric version for nightly builds ([ecf3f4c](https://github.com/silo-code/silo/commit/ecf3f4c15dde5280be6921bae712ce8d6839388d))
* two-tone status bar icons (settings gear + output) to match panel toggles ([#166](https://github.com/silo-code/silo/issues/166)) ([a236455](https://github.com/silo-code/silo/commit/a236455033a9b443f731b89cb417e28ad78de1d2))
* use RUNNER_TEMP for cross-platform nightly config path ([#164](https://github.com/silo-code/silo/issues/164)) ([c283993](https://github.com/silo-code/silo/commit/c28399388b880f3c3d9d7b1784574f958d9a9d72))

## [0.21.0](https://github.com/silo-code/silo/compare/silo-v0.20.0...silo-v0.21.0) (2026-07-02)


### Features

* add Dark preset text/border contrast overrides ([#159](https://github.com/silo-code/silo/issues/159)) ([b5d79cf](https://github.com/silo-code/silo/commit/b5d79cfe18ce5e87dad60157d79bff0eb51af3e6))
* add nightly release channel alongside stable ([#154](https://github.com/silo-code/silo/issues/154)) ([7f7adfe](https://github.com/silo-code/silo/commit/7f7adfe46bca1b7170d8b5d5a13eb546b349c64a))
* **file-explorer:** persist scroll position and per-root selection across workspace switches ([#158](https://github.com/silo-code/silo/issues/158)) ([5219de1](https://github.com/silo-code/silo/commit/5219de179440f6563097b7ee14b42d5109cdbb0e))
* **sdk:** breaking-change cleanup batch + active-terminal tracking ([#161](https://github.com/silo-code/silo/issues/161)) ([421ea20](https://github.com/silo-code/silo/commit/421ea20897e551a7898a057599c4b56954fef586))


### Bug Fixes

* improve workspace group text contrast on light themes ([#156](https://github.com/silo-code/silo/issues/156)) ([5cff9d6](https://github.com/silo-code/silo/commit/5cff9d68d279a596e3f3adf63ddaace35b8bf170))
* remove .git from file watch skip list for git panel auto-refresh ([348f1d7](https://github.com/silo-code/silo/commit/348f1d77f6b062c21cdb390410551296b4c0a372))
* two-tone gear settings icon and simplify commit placeholder ([#160](https://github.com/silo-code/silo/issues/160)) ([762f9ab](https://github.com/silo-code/silo/commit/762f9abb67d494e9c4c24327babaccf9ee1e191b))
* use cross-platform temp dir for nightly config merge ([#163](https://github.com/silo-code/silo/issues/163)) ([5c76202](https://github.com/silo-code/silo/commit/5c762027fc11799065a0edb5d8fcafad48117f78))

## [0.20.0](https://github.com/silo-code/silo/compare/silo-v0.19.0...silo-v0.20.0) (2026-07-01)


### Features

* **markdown-preview:** render HTML and load local images via blob URLs ([#150](https://github.com/silo-code/silo/issues/150)) ([9d06948](https://github.com/silo-code/silo/commit/9d069484e5170877a314aaf7d054184a9a5c528b))
* **workspaces:** groups ([#153](https://github.com/silo-code/silo/issues/153)) ([ec05f89](https://github.com/silo-code/silo/commit/ec05f892dcf308ca8ac555fc434de1a6ac752c1d))


### Bug Fixes

* **errors:** add global error capture and harden JSON serialization ([#151](https://github.com/silo-code/silo/issues/151)) ([b35870a](https://github.com/silo-code/silo/commit/b35870aa6d98f49ef889daf2059eb5e329a4dcdd))
* **modals:** increase sm/md/lg modal widths ([#152](https://github.com/silo-code/silo/issues/152)) ([4bb5b39](https://github.com/silo-code/silo/commit/4bb5b398bb3deb946cac707b09758d7318f730ea))
* **workspaces:** tighten ws-badge line-height ([#147](https://github.com/silo-code/silo/issues/147)) ([ec0fde3](https://github.com/silo-code/silo/commit/ec0fde32d9ee5a1298b55c1b7f973969461dfcbf))

## [0.19.0](https://github.com/silo-code/silo/compare/silo-v0.18.0...silo-v0.19.0) (2026-06-29)


### Features

* **output:** add Output panel with ctx.log API and grouped channel selector ([#142](https://github.com/silo-code/silo/issues/142)) ([52d1848](https://github.com/silo-code/silo/commit/52d184872c00b165ce8cc94297f5bedb80ada839))
* **output:** row selection, copy, context menu, channel persistence, and outputLogs RPC ([#145](https://github.com/silo-code/silo/issues/145)) ([cc1272b](https://github.com/silo-code/silo/commit/cc1272b557b40637da1d9f0010393635fdf532be))

## [0.18.0](https://github.com/silo-code/silo/compare/silo-v0.17.0...silo-v0.18.0) (2026-06-29)


### Features

* add Help menu with About, Updates, and links on all platforms ([#132](https://github.com/silo-code/silo/issues/132)) ([5198393](https://github.com/silo-code/silo/commit/519839313a88113eccea1cbff43881e4dde73237))
* **docs:** replace demo GIF with MP4 video ([3d077f7](https://github.com/silo-code/silo/commit/3d077f7201067f270c9f82b4a43049b1850fa016))
* **readme:** add play button overlay to demo thumbnail ([9c45ac8](https://github.com/silo-code/silo/commit/9c45ac808fc1c72ed5108a25b7dc896bc20ce3e4))
* **readme:** replace GIF with linked video thumbnail ([da3dedb](https://github.com/silo-code/silo/commit/da3dedbf4a9f47016d42d127019f3af1f0fb5a84))
* store left/right panel collapse state per workspace ([#136](https://github.com/silo-code/silo/issues/136)) ([66b8645](https://github.com/silo-code/silo/commit/66b86457f2153b65c6bf9e401060986583ee1746))


### Bug Fixes

* **focus:** restore correct panel focus and cursor position on workspace switch ([#137](https://github.com/silo-code/silo/issues/137)) ([b33b918](https://github.com/silo-code/silo/commit/b33b9185ffa26e6eaa6570227dc887a95b30c370))

## [0.17.0](https://github.com/silo-code/silo/compare/silo-v0.16.0...silo-v0.17.0) (2026-06-28)


### Features

* warn on engine version mismatch at install time and in extensions list ([#129](https://github.com/silo-code/silo/issues/129)) ([a0d62eb](https://github.com/silo-code/silo/commit/a0d62eb00716843303f716e885369a157d26956d))

## [0.16.0](https://github.com/silo-code/silo/compare/silo-v0.15.0...silo-v0.16.0) (2026-06-28)


### Features

* add ctx.processes (workspace process observability) ([#124](https://github.com/silo-code/silo/issues/124)) ([0565004](https://github.com/silo-code/silo/commit/056500428ec47b2a68bbb614e082b82c6bb355f3))
* add ctx.system (OS, arch, Silo version) to extension context ([#127](https://github.com/silo-code/silo/issues/127)) ([9ac6e32](https://github.com/silo-code/silo/commit/9ac6e3212605237e111d88405c17d9a3460d2836))
* make side-panel visibility per-workspace ([#121](https://github.com/silo-code/silo/issues/121)) ([1836be5](https://github.com/silo-code/silo/commit/1836be518052db11e40838f7b22e57b8b087b8d9))

## [0.15.0](https://github.com/silo-code/silo/compare/silo-v0.14.0...silo-v0.15.0) (2026-06-28)


### Features

* add ctx.storage (global + workspace scopes) ([#118](https://github.com/silo-code/silo/issues/118)) ([7dc8122](https://github.com/silo-code/silo/commit/7dc81225b69df709d565824c1c2af826878a010c))

## [0.14.0](https://github.com/silo-code/silo/compare/silo-v0.13.0...silo-v0.14.0) (2026-06-26)


### Features

* **terminal:** add configurable scroll speed settings ([#104](https://github.com/silo-code/silo/issues/104)) ([bd69f9e](https://github.com/silo-code/silo/commit/bd69f9ecedeaf5f5a75569e769cf3f107fc5cb95))
* **terminal:** auto-recover terminals after reboot with buffer replay ([#98](https://github.com/silo-code/silo/issues/98)) ([b3a25ee](https://github.com/silo-code/silo/commit/b3a25ee2ff517f8f3cc0ca14b9b07b52f0969abe))
* **terminal:** font family and size settings ([#101](https://github.com/silo-code/silo/issues/101)) ([3773b8f](https://github.com/silo-code/silo/commit/3773b8fc8b2a96915d80a0c02166a943331303c4))
* **workspaces:** add extension badge API, replace uptime with badges ([#102](https://github.com/silo-code/silo/issues/102)) ([e8ab637](https://github.com/silo-code/silo/commit/e8ab6375240278dcc6b6f6fe169f96dde4eafcd7))


### Bug Fixes

* **git:** left-align branch name in single-root panel ([#105](https://github.com/silo-code/silo/issues/105)) ([96f4c58](https://github.com/silo-code/silo/commit/96f4c588a99b72bb7b2158a7006c64b2b708f90a))
* **terminal:** disable bell sound on copy/BEL sequences ([#100](https://github.com/silo-code/silo/issues/100)) ([7f92102](https://github.com/silo-code/silo/commit/7f92102e9edf05f0c3bea2f55bfaae9aaaadb0da))

## [0.13.0](https://github.com/silo-code/silo/compare/silo-v0.12.0...silo-v0.13.0) (2026-06-26)


### Features

* **terminal:** add configurable scroll speed settings ([#104](https://github.com/silo-code/silo/issues/104)) ([bd69f9e](https://github.com/silo-code/silo/commit/bd69f9ecedeaf5f5a75569e769cf3f107fc5cb95))
* **terminal:** auto-recover terminals after reboot with buffer replay ([#98](https://github.com/silo-code/silo/issues/98)) ([b3a25ee](https://github.com/silo-code/silo/commit/b3a25ee2ff517f8f3cc0ca14b9b07b52f0969abe))
* **terminal:** font family and size settings ([#101](https://github.com/silo-code/silo/issues/101)) ([3773b8f](https://github.com/silo-code/silo/commit/3773b8fc8b2a96915d80a0c02166a943331303c4))
* **workspaces:** add extension badge API, replace uptime with badges ([#102](https://github.com/silo-code/silo/issues/102)) ([e8ab637](https://github.com/silo-code/silo/commit/e8ab6375240278dcc6b6f6fe169f96dde4eafcd7))
* **workspaces:** add registerSection API for extension-contributed workspace row components ([#95](https://github.com/silo-code/silo/issues/95)) ([2c42024](https://github.com/silo-code/silo/commit/2c42024712d8c1a5506f27369393453ea5bbfb27))


### Bug Fixes

* **git:** left-align branch name in single-root panel ([#105](https://github.com/silo-code/silo/issues/105)) ([96f4c58](https://github.com/silo-code/silo/commit/96f4c588a99b72bb7b2158a7006c64b2b708f90a))
* **git:** truncate branch name in single-root mode ([#93](https://github.com/silo-code/silo/issues/93)) ([9eed912](https://github.com/silo-code/silo/commit/9eed912fd860016c441c77f4f9d6545ff5d266e5))
* **terminal:** disable bell sound on copy/BEL sequences ([#100](https://github.com/silo-code/silo/issues/100)) ([7f92102](https://github.com/silo-code/silo/commit/7f92102e9edf05f0c3bea2f55bfaae9aaaadb0da))

## [0.13.0](https://github.com/silo-code/silo/compare/silo-v0.12.0...silo-v0.13.0) (2026-06-26)


### Features

* **terminal:** auto-recover terminals after reboot with buffer replay ([#98](https://github.com/silo-code/silo/issues/98)) ([b3a25ee](https://github.com/silo-code/silo/commit/b3a25ee2ff517f8f3cc0ca14b9b07b52f0969abe))
* **workspaces:** add registerSection API for extension-contributed workspace row components ([#95](https://github.com/silo-code/silo/issues/95)) ([2c42024](https://github.com/silo-code/silo/commit/2c42024712d8c1a5506f27369393453ea5bbfb27))


### Bug Fixes

* **git:** truncate branch name in single-root mode ([#93](https://github.com/silo-code/silo/issues/93)) ([9eed912](https://github.com/silo-code/silo/commit/9eed912fd860016c441c77f4f9d6545ff5d266e5))

## [0.13.0](https://github.com/silo-code/silo/compare/silo-v0.12.0...silo-v0.13.0) (2026-06-25)


### Features

* **workspaces:** add registerSection API for extension-contributed workspace row components ([#95](https://github.com/silo-code/silo/issues/95)) ([2c42024](https://github.com/silo-code/silo/commit/2c42024712d8c1a5506f27369393453ea5bbfb27))


### Bug Fixes

* **git:** truncate branch name in single-root mode ([#93](https://github.com/silo-code/silo/issues/93)) ([9eed912](https://github.com/silo-code/silo/commit/9eed912fd860016c441c77f4f9d6545ff5d266e5))

## [0.12.0](https://github.com/silo-code/silo/compare/silo-v0.11.0...silo-v0.12.0) (2026-06-25)


### Features

* **terminal-monitor:** auto-detect agent status via OSC sequences ([#89](https://github.com/silo-code/silo/issues/89)) ([ec80887](https://github.com/silo-code/silo/commit/ec80887dba5a669682d7b3b67e0debd4245f59db))


### Bug Fixes

* **git:** split multi-root header into two rows with truncation ([#92](https://github.com/silo-code/silo/issues/92)) ([0e2ea33](https://github.com/silo-code/silo/commit/0e2ea3369301ebaff949d34b58217dc016c21da1))

## [0.11.0](https://github.com/silo-code/silo/compare/silo-v0.10.0...silo-v0.11.0) (2026-06-25)


### Features

* **terminal:** add Windows ConPTY backend ([#85](https://github.com/silo-code/silo/issues/85)) ([1751a3f](https://github.com/silo-code/silo/commit/1751a3f7153c54b6d18180ce907859217109c9bb))
* **windows:** sync caption bar and title-bar theme with app colors ([#86](https://github.com/silo-code/silo/issues/86)) ([28a6db7](https://github.com/silo-code/silo/commit/28a6db7f7604f0dcdb7ba48d9e4bfd5f138eadc8))


### Bug Fixes

* **windows:** normalize path separators to forward slashes throughout ([#83](https://github.com/silo-code/silo/issues/83)) ([8ad0860](https://github.com/silo-code/silo/commit/8ad08605b0b1737852759478eb499f34fe7a575a))

## [0.10.0](https://github.com/silo-code/silo/compare/silo-v0.9.0...silo-v0.10.0) (2026-06-24)


### Features

* **ci:** enable Linux and Windows release builds; mark as experimental ([a4d73dc](https://github.com/silo-code/silo/commit/a4d73dcafb6da36bc83d686b955ad3ae773409c5))
* **dnd:** handle multi-file drops in terminal, editor, and file tree ([#77](https://github.com/silo-code/silo/issues/77)) ([79994af](https://github.com/silo-code/silo/commit/79994afcaa2a233f2b8e5a6ff098b8b675e59d68))
* **dnd:** native Finder file drag-and-drop via WKWebView swizzle ([#76](https://github.com/silo-code/silo/issues/76)) ([1fe952e](https://github.com/silo-code/silo/commit/1fe952e84c723d715e27fad38df00ecf95310fbc))
* **extensions:** add dev-only reload button for installed extensions ([#69](https://github.com/silo-code/silo/issues/69)) ([a08953f](https://github.com/silo-code/silo/commit/a08953fdf3047d1d824f4c354da143a03c17caee))
* **sdk:** workspace & terminal decoration APIs + terminal-monitor example ([#70](https://github.com/silo-code/silo/issues/70)) ([910e8a4](https://github.com/silo-code/silo/commit/910e8a40d68551eef7c2595e37d8cdc49d76aeb3))
* **search:** multi-folder workspace search ([#80](https://github.com/silo-code/silo/issues/80)) ([8d5c588](https://github.com/silo-code/silo/commit/8d5c588cc5cc3c523008085c1467bd4724421c9b))
* **settings:** move Keyboard Shortcuts to first in settings rail ([#71](https://github.com/silo-code/silo/issues/71)) ([bd6cd62](https://github.com/silo-code/silo/commit/bd6cd6204d16afc9cdccfc8e9dea7caad198e72c))


### Bug Fixes

* **layout:** remove 36px titlebar gap on Linux and Windows ([#72](https://github.com/silo-code/silo/issues/72)) ([00f51ed](https://github.com/silo-code/silo/commit/00f51ed442c0eb49ffa4ceabf00ba016cc4f7d40))

## [0.9.0](https://github.com/silo-code/silo/compare/silo-v0.8.0...silo-v0.9.0) (2026-06-21)


### Features

* **extensions:** add Built-in badge to extension list items ([#63](https://github.com/silo-code/silo/issues/63)) ([36ffb6a](https://github.com/silo-code/silo/commit/36ffb6aa7f33a3d0f955db6792ddc1f5273e0486))
* **markdown-preview:** render frontmatter as a styled metadata block ([#65](https://github.com/silo-code/silo/issues/65)) ([22331a6](https://github.com/silo-code/silo/commit/22331a6b31335a4c3f0bfcfd923940bedcd1c7a8))
* **web-viewer:** local web viewer extension + ctx.net HTTP client ([#61](https://github.com/silo-code/silo/issues/61)) ([319a31c](https://github.com/silo-code/silo/commit/319a31c051b0220c7543c29cc56162f9e04e8495))


### Bug Fixes

* **markdown-preview:** use border-strong token so dividers are visible in dark theme ([#64](https://github.com/silo-code/silo/issues/64)) ([6abcf12](https://github.com/silo-code/silo/commit/6abcf12466da3ea45d66e83e5876d81b7f43f305)), closes [#59](https://github.com/silo-code/silo/issues/59)
* **release:** scope installer trigger to app only; correct SDK manifest ([b4ca2f1](https://github.com/silo-code/silo/commit/b4ca2f1351e5e343e5eb969db17365487a29102e))

## [0.8.0](https://github.com/silo-code/silo/compare/silo-v0.7.1...silo-v0.8.0) (2026-06-19)


### Features

* **error-handling:** error boundaries to prevent blank screen on render errors ([#55](https://github.com/silo-code/silo/issues/55)) ([198f8c0](https://github.com/silo-code/silo/commit/198f8c0219ad18ef1549c39a4a2f7d01772799cd))
* **sdk:** promote Tooltip to public SDK surface (0.7.0) ([#58](https://github.com/silo-code/silo/issues/58)) ([042dedc](https://github.com/silo-code/silo/commit/042dedc2ff2fe1912c8cc26c6608b1191804f9a5))

## [0.7.1](https://github.com/silo-code/silo/compare/silo-v0.7.0...silo-v0.7.1) (2026-06-19)


### Bug Fixes

* **icon:** align CFBundleIconFile with AppIcon naming to match macOS 26 convention ([7386484](https://github.com/silo-code/silo/commit/73864841dd89e684cf4a8a3e8b4449e08f8eca3f))
* **icon:** white background with black text for dock visibility ([9c80ca7](https://github.com/silo-code/silo/commit/9c80ca75c41c72d6889ba8b43fd79b1c2e8c08ed))
* **modal:** disable auto-capitalize/correct/spellcheck on prompt input ([14bc1d9](https://github.com/silo-code/silo/commit/14bc1d99db448b43ba4893eea1ba99dcbffef3b2))

## [0.7.0](https://github.com/silo-code/silo/compare/silo-v0.6.4...silo-v0.7.0) (2026-06-18)


### Features

* **icon:** add Liquid Glass .icon + Assets.car for macOS Tahoe squircle jail fix ([bde52a5](https://github.com/silo-code/silo/commit/bde52a5f2a8f29c6a17f073e4c52281137a67b95))
* **icon:** add Liquid Glass Assets.car for dev build (squircle jail fix) ([8a4be34](https://github.com/silo-code/silo/commit/8a4be34ce0abd348b5c53b1a3ce74361bc8f1362))


### Bug Fixes

* **icon:** remove infoPlistValues (not in Tauri v2 schema), recompile dev Assets.car as AppIcon ([57d709b](https://github.com/silo-code/silo/commit/57d709b5a550a2e19a459b66078724f9097f97cc))
* **icon:** restore dev badge on dev icon source with squircle format ([a36d906](https://github.com/silo-code/silo/commit/a36d906e96f9214b44352207656e47a32acbd1d2))

## [0.6.4](https://github.com/silo-code/silo/compare/silo-v0.6.3...silo-v0.6.4) (2026-06-18)


### Bug Fixes

* **icon:** use squircle-masked source with transparent corners for correct dock size ([aaae589](https://github.com/silo-code/silo/commit/aaae5899dc8868e08da63c8a7e6e3a44081b46a6))

## [0.6.3](https://github.com/silo-code/silo/compare/silo-v0.6.2...silo-v0.6.3) (2026-06-18)


### Bug Fixes

* **icon:** use fully opaque icon source, let macOS apply squircle mask ([90d0c53](https://github.com/silo-code/silo/commit/90d0c5340b48cbc462f29b95fa2d4b6c1a3ec271))

## [0.6.2](https://github.com/silo-code/silo/compare/silo-v0.6.1...silo-v0.6.2) (2026-06-18)


### Bug Fixes

* **icon:** refine prod icon — edge-to-edge squircle with balanced text padding ([a8fd60e](https://github.com/silo-code/silo/commit/a8fd60ee13f218e249fb826c04384f949f2ccd18))

## [0.6.1](https://github.com/silo-code/silo/compare/silo-v0.6.0...silo-v0.6.1) (2026-06-18)


### Bug Fixes

* **icon:** fix prod icon transparency, sizing, and corner radius ([2599832](https://github.com/silo-code/silo/commit/2599832cdfe0a4704968bad81197ffa4939de796))
* **tooltip:** dismiss tooltip on pointer down ([#48](https://github.com/silo-code/silo/issues/48)) ([66812bd](https://github.com/silo-code/silo/commit/66812bd0937df76357f79c27edef721baf30d204))

## [0.6.0](https://github.com/silo-code/silo/compare/silo-v0.5.0...silo-v0.6.0) (2026-06-18)


### Features

* **extensions:** silo install/uninstall CLI, npx scaffold, npm/URL install, sharing guide ([#45](https://github.com/silo-code/silo/issues/45)) ([ce00181](https://github.com/silo-code/silo/commit/ce00181cfff08a5db56596d89c096ecbaf4d8bf5))


### Bug Fixes

* **ci:** retry DMG upload on 404 to handle parallel-job race condition ([692b3e5](https://github.com/silo-code/silo/commit/692b3e559b817e545b04909f76bd4b03c9879ae3))

## [0.5.0](https://github.com/silo-code/silo/compare/silo-v0.4.0...silo-v0.5.0) (2026-06-17)


### Features

* **editor:** show strikethrough tab when an open file is deleted ([#33](https://github.com/silo-code/silo/issues/33)) ([ff83468](https://github.com/silo-code/silo/commit/ff83468a27ae6a2c8b8e19b0ef9f116067b2aa35))
* **file-search:** focus without selection, per-workspace state, badge contrast ([#36](https://github.com/silo-code/silo/issues/36)) ([a7f5beb](https://github.com/silo-code/silo/commit/a7f5beb680eebab210357b7865f569bf6db4c4ae))
* **statusbar:** custom tooltips on all status bar items + kbd-badge accelerators ([#37](https://github.com/silo-code/silo/issues/37)) ([bef147b](https://github.com/silo-code/silo/commit/bef147b6f77516f449aef3b28d2746bed56294b4))
* **tabs:** restyle overflow menu to match Silo context menus ([#35](https://github.com/silo-code/silo/issues/35)) ([5b47e78](https://github.com/silo-code/silo/commit/5b47e780d849755d8274b2ad739ea2c0c9c872e9))

## [0.4.0](https://github.com/silo-code/silo/compare/silo-v0.3.0...silo-v0.4.0) (2026-06-16)


### Features

* **cli:** `silo <path>` opens/activates a workspace or file from the terminal ([#32](https://github.com/silo-code/silo/issues/32)) ([171a879](https://github.com/silo-code/silo/commit/171a879d583bbc70122c5298161f85acf7675454))
* **focus:** app-wide keyboard focus ring for standalone controls ([#25](https://github.com/silo-code/silo/issues/25)) ([edd58a1](https://github.com/silo-code/silo/commit/edd58a1454128f72ba42280c32139f8c7fa16986))
* **git:** Git panel branch management + keyboard tab navigation ([#23](https://github.com/silo-code/silo/issues/23)) ([8087570](https://github.com/silo-code/silo/commit/8087570b0ae199909663f9b490645c49a59c9267))
* **git:** pull button + background autofetch in the Git panel ([#24](https://github.com/silo-code/silo/issues/24)) ([4e89b74](https://github.com/silo-code/silo/commit/4e89b7497c09330049f181328d32e5a580ef5ccb))
* **git:** rework the panel header — publish button, click-to-sync, ⋯ menu ([#26](https://github.com/silo-code/silo/issues/26)) ([f2da2e1](https://github.com/silo-code/silo/commit/f2da2e13831aa0eefebad2cefe5177e49817e78b))
* **search:** file-search side panel + ctx.search ([#29](https://github.com/silo-code/silo/issues/29)) ([184ae98](https://github.com/silo-code/silo/commit/184ae986cb5ae42c65f196bc76c77bebeb4d9ad4))
* Switch-branches modal — close button + keyboard list navigation ([#27](https://github.com/silo-code/silo/issues/27)) ([5d968d1](https://github.com/silo-code/silo/commit/5d968d155bba11f9b42261c32f259f0588c0ee6d))
* **updates:** add core.updates status-bar update indicator ([#20](https://github.com/silo-code/silo/issues/20)) ([b7e97c8](https://github.com/silo-code/silo/commit/b7e97c8f72c923f89fc483c1ed9da2a0e0cbcd78))


### Bug Fixes

* **focus:** round the keyboard focus ring + stop edge clipping ([#28](https://github.com/silo-code/silo/issues/28)) ([28899b4](https://github.com/silo-code/silo/commit/28899b4f5d4656d1b036efb8b70d8b5102985456))

## [0.3.0](https://github.com/silo-code/silo/compare/silo-v0.2.0...silo-v0.3.0) (2026-06-12)


### Features

* **side-dock:** toggle side-panel visibility from the tab context menu ([#19](https://github.com/silo-code/silo/issues/19)) ([db56c70](https://github.com/silo-code/silo/commit/db56c706a470dade7346897dd3ee9bf5bbd8cb75))
* **terminal:** find/search overlay (Cmd+F) ([#15](https://github.com/silo-code/silo/issues/15)) ([900a678](https://github.com/silo-code/silo/commit/900a6784d24782e5a2c9799867dc2038e55c6d5c))


### Bug Fixes

* **release:** sync Cargo.lock to released version + stop it drifting each release ([#18](https://github.com/silo-code/silo/issues/18)) ([0173abf](https://github.com/silo-code/silo/commit/0173abfaf2b53a810b217edb1e31d6852987e809))
* **ui:** tighten terminal breadcrumb gap and fix tab + menu alignment ([#17](https://github.com/silo-code/silo/issues/17)) ([0f5a135](https://github.com/silo-code/silo/commit/0f5a135b52fdfb1fab94e8beaec189775cf35f3c))

## [0.2.0](https://github.com/silo-code/silo/compare/silo-v0.1.0...silo-v0.2.0) (2026-06-11)


### Features

* **editor:** persist unsaved edits across restart (hot exit) ([#10](https://github.com/silo-code/silo/issues/10)) ([fd00c2b](https://github.com/silo-code/silo/commit/fd00c2b403fce0720a48af2d3332da6125a168d7))
* **extensions:** list first-party built-ins (branded, disable-only) ([13f5ee7](https://github.com/silo-code/silo/commit/13f5ee742e7a79f37c6f5795109e57bdfa65ef64))
* **layout:** make side-dock visibility and widths global, not per-workspace ([#7](https://github.com/silo-code/silo/issues/7)) ([6daa05f](https://github.com/silo-code/silo/commit/6daa05fe66c0b8904e45ea18832cab2c9cfda39e))
* **layout:** roomier caption bar + double-click to zoom ([#11](https://github.com/silo-code/silo/issues/11)) ([56b3e4c](https://github.com/silo-code/silo/commit/56b3e4cfd40314a34e726ce986f077f10a3076b4))
* **storage:** per-workspace files in an identity-keyed config root ([#6](https://github.com/silo-code/silo/issues/6)) ([f088170](https://github.com/silo-code/silo/commit/f088170cc5d8c454d6ed6d1bccad1eee2d90254a))


### Bug Fixes

* **ci:** root release-please at repo root so all commits count ([#9](https://github.com/silo-code/silo/issues/9)) ([4bf6b4e](https://github.com/silo-code/silo/commit/4bf6b4e4a4a83312b8a395147dc852455279ca95))
* **docs:** update documentation links to silo.dev and improve pre-commit pnpm resolution ([#4](https://github.com/silo-code/silo/issues/4)) ([b280ce3](https://github.com/silo-code/silo/commit/b280ce38b1e196b011afd964d24da351376fd542))
* **editor:** free Cmd+Alt+[/] for side-dock toggles when Monaco has focus ([#8](https://github.com/silo-code/silo/issues/8)) ([8100fe2](https://github.com/silo-code/silo/commit/8100fe2459fca9035eac59b20d58678a04b665a4))
* **layout:** match side-dock resize border to center dock ([#5](https://github.com/silo-code/silo/issues/5)) ([f45a599](https://github.com/silo-code/silo/commit/f45a599f72618c193d16bd16490fbe4438de968e))
* **terminal:** store runtime state in app-data dir, not ~/.app-editor ([#3](https://github.com/silo-code/silo/issues/3)) ([e5f80f9](https://github.com/silo-code/silo/commit/e5f80f91fda0187089e14ca1a8f799662fd09d69))
* **themes:** meld active tab into content for Gruvbox/Tokyo ([#12](https://github.com/silo-code/silo/issues/12)) ([f065393](https://github.com/silo-code/silo/commit/f065393e2727b8a7623c085f469f40d735f32df5))

## 0.1.0 (2026-06-10)

Initial public release.

Silo is a local-first, terminal-first code editor built to run many workspaces at
once and switch between them instantly without losing state — each workspace keeps
its terminals, panels, and layout alive in the background. Built with Tauri, React,
and TypeScript around a small stable core and a public extension SDK
([`@silo-code/sdk`](https://www.npmjs.com/package/@silo-code/sdk)); first-party
features (editor, terminal, git, themes, file explorer) ship as extensions on the
same primitives third-party extensions use.
