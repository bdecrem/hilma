# iphone-app

One line per change: the version, the date, what failed (the failure label, if a run showed it), what changed, which evals moved.

- 1, 2026-12-09: first version (Bart: "let's try it. add experimental support for this in the macos app"). A SwiftUI template (a hand-written Xcode project whose Sources folder is synchronized, so every .swift file in it is built), `ola-ios.sh` check / new / build / run / open / phone with short plain output (the first compile errors as file:line with the line of code), one worked example. Mac only; no evals in the sealed workspace (it has no Xcode); its own tests.
