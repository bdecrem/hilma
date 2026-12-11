# iphone-app

One line per change: the version, the date, what failed (the failure label, if a run showed it), what changed, which evals moved.

- 1, 2026-12-09: first version (Bart: "let's try it. add experimental support for this in the macos app"). A SwiftUI template (a hand-written Xcode project whose Sources folder is synchronized, so every .swift file in it is built), `ola-ios.sh` check / new / build / run / open / phone with short plain output (the first compile errors as file:line with the line of code), one worked example. Mac only; no evals in the sealed workspace (it has no Xcode); its own tests.
- 2, 2026-12-11: "open" failed on Xcode 27, which has no Simulator.app (Bart: "it's saying some nonsense ... make it work"; Ola told him to install a simulator that was already running). `open` now shows the simulator in Xcode's Device Hub when Simulator.app is absent. `phone` signs with an installed profile for `<team>.cx.ola.myapps.*` when there is one, for a Mac whose Xcode has no Apple account ("No Accounts" on this iMac). A locked phone is reported as locked (the app is on it), not as an untrusted account.
