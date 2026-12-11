---
name: iphone-app
description: Make a real iPhone app (a native SwiftUI app, not a web page) on the person's own Mac - "make an iPhone app that...", "an iOS app", "an app for my phone" - build it for the iPhone simulator, fix its compile errors, run it and show a screenshot; change it and show it again; open it in the simulator for the person; put it on their iPhone. Works only in the Ola Mac app with the project on this Mac.
license: Proprietary
metadata:
  ola/version: "1"
  ola/specialists: "none"
  ola/evals: "none"
  ola/owner: "ola"
  ola/needs: "none"
  ola/mac: "yes"
  ola/cloud: "no, it needs Xcode, which runs only on a Mac"
---

# An iPhone app, on this Mac

One command does each step. Run it from the project folder with the shell, exactly as written:

    bash /opt/ola/skills/iphone-app/scripts/ola-ios.sh <step> <AppFolder>

| Step | What it does |
|---|---|
| `check` | Says whether this Mac can build iPhone apps. |
| `new "Name"` | Makes the folder `Name` (spaces taken out) from a template. Run it once per app. |
| `build Folder` | Builds the app. When the code is wrong it prints the first errors as `Sources/File.swift:LINE: message`. |
| `run Folder` | Builds, starts the iPhone simulator, opens the app and saves a screenshot. Prints the screenshot's path. |
| `open Folder` | Shows the simulator on the person's screen with the app open, so they can click through it. |
| `phone Folder` | Puts the app on the person's iPhone (see below). |

## Steps for a new app

1. `check`. If it prints a sentence about something missing (Xcode, a simulator, disk space), give the
   person that sentence and stop. Do not try to install anything yourself.
2. `new "<a short name for the app>"`.
3. Write the app in `<Folder>/Sources/`. Every `.swift` file there is built. `App.swift` starts the app
   and opens `ContentView`; leave it. Replace `ContentView.swift` with the first screen. Use SwiftUI only,
   iOS 17: `NavigationStack`, `List`, `NavigationLink(value:)` with `.navigationDestination`, `@State`,
   `@Observable` classes for data that changes, `Button`, `Text`, `Form`, `TextField`. No packages, no
   network, no other frameworks. Made-up data goes in a Swift array in the code.
4. `run Folder`. If it prints errors, open the file at that line, fix it, and `run` again. Keep going until
   it runs (most apps need 0 to 3 rounds). Do not ask the person about errors: they are yours to fix.
5. Answer in one or two sentences: what the app does, and "It builds and runs. Here is the first screen."
   with the screenshot's path. The app shows the picture under your answer.

A change ("make the button bigger"): edit the Swift file, `run Folder` again, and answer the same way with
the new screenshot's path. The screenshot is always the first screen: when the change is on another
screen, say so in one sentence ("The change is on the details screen; say open it in the simulator to
see it."). "Open it in the simulator": `open Folder`.

## Worked example

The person: "make an iPhone app with a list of club members; tapping one shows their phone number".

    bash /opt/ola/skills/iphone-app/scripts/ola-ios.sh check
    bash /opt/ola/skills/iphone-app/scripts/ola-ios.sh new "Club Members"

Then write `ClubMembers/Sources/ContentView.swift`:

```swift
import SwiftUI

struct Member: Identifiable, Hashable {
    let id = UUID()
    let name: String
    let phone: String
}

let members = [
    Member(name: "Ana Ruiz", phone: "555-0101"),
    Member(name: "Ben Okafor", phone: "555-0102"),
]

struct ContentView: View {
    var body: some View {
        NavigationStack {
            List(members) { m in
                NavigationLink(m.name, value: m)
            }
            .navigationTitle("Club Members")
            .navigationDestination(for: Member.self) { m in
                MemberView(member: m)
            }
        }
    }
}

struct MemberView: View {
    let member: Member
    var body: some View {
        Form {
            LabeledContent("Phone", value: member.phone)
        }
        .navigationTitle(member.name)
    }
}
```

    bash /opt/ola/skills/iphone-app/scripts/ola-ios.sh run ClubMembers

It printed `It builds and runs. Screenshot of the first screen: ClubMembers/screenshots/screen-1.png`.
The answer: "An app with your club's members; tap a name to see the phone number. It builds and runs.
Here is the first screen: ClubMembers/screenshots/screen-1.png"

## Fixing errors

- `cannot find 'X' in scope`: a name is misspelled or never declared. Declare it or use the right name.
- `type 'X' does not conform to protocol 'Hashable'` (or `Identifiable`): add it to the struct, as `Member` above.
- `extra argument` / `missing argument`: the call does not match the function or view; read its declaration.
- A view that "is too complex to type-check": split it into smaller views.
- "the app closed by itself right after it opened": something in the code crashes at start (a force unwrap
  `!` on nil, an index past the end). Fix it and run again.

## Put it on my phone

`phone Folder` builds the app for an iPhone, signed with the person's Apple team from Xcode's accounts,
and installs it on the iPhone plugged into this Mac. If it says more than one team is set up, ask the person
once, in plain words, which one to use ("Your Mac has two Apple teams, ABCDE12345 and FGHIJ67890: which
one should sign the app?"), then run `phone Folder TEAM`. Every other message it prints is a sentence for
the person: give it to them as it is.
