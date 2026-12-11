#!/usr/bin/env python3
"""The iphone-app skill's own tests. Anywhere (also inside the Linux workspace image): the template is whole,
`new` makes an app from it with the name filled in, the error filter turns an xcodebuild log into short
file:line lines with the code under each, and off a Mac `check` says in one sentence where iPhone apps are made.
On a Mac with Xcode, OLA_IOS_BUILD=1 also builds the template and a broken copy for real.
    python3 /opt/ola/skills/iphone-app/tests/test_iphone_app.py
"""
import os, platform, re, shutil, subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
SCRIPT = HERE / "scripts" / "ola-ios.sh"
results = []


def case(name, ok, detail=""):
    results.append(bool(ok))
    print(f"{'pass' if ok else 'FAIL'}  iphone-app: {name}" + (f"  ({detail})" if detail and not ok else ""))


def sh(args, cwd, env=None):
    return subprocess.run(["bash", str(SCRIPT), *args], cwd=cwd, capture_output=True, text=True, timeout=600, env={**os.environ, **(env or {})})


tpl = HERE / "assets" / "template"
pbx = (tpl / "App.xcodeproj" / "project.pbxproj").read_text()
case("the template has the project, the scheme, App.swift and ContentView.swift",
     all((tpl / p).exists() for p in ["App.xcodeproj/project.pbxproj", "App.xcodeproj/xcshareddata/xcschemes/App.xcscheme", "Sources/App.swift", "Sources/ContentView.swift"]))
case("the Sources folder is synchronized (new .swift files are built without touching the project)", "PBXFileSystemSynchronizedRootGroup" in pbx and "path = Sources" in pbx)
case("iOS 17, iPhone only, ENABLE_DEBUG_DYLIB=NO (Xcode 27 beta debug-dylib stubs open black)",
     "IPHONEOS_DEPLOYMENT_TARGET = 17.0" in pbx and pbx.count("ENABLE_DEBUG_DYLIB = NO") == 2 and "TARGETED_DEVICE_FAMILY = 1" in pbx)
ids = re.findall(r"\b(0A1A[0-9A-F]{20})\b", pbx)
case("every object id is 24 hex characters and the root object exists", ids and all(len(i) == 24 for i in ids) and "rootObject = 0A1A00000000000000000007" in pbx)

with tempfile.TemporaryDirectory() as d:
    r = sh(["new", "Repair Requests"], d)
    app = Path(d) / "RepairRequests"
    case("new makes RepairRequests/ from the name", r.returncode == 0 and (app / "App.xcodeproj").is_dir(), r.stdout + r.stderr)
    if app.exists():
        p = (app / "App.xcodeproj" / "project.pbxproj").read_text()
        case("the name and the bundle id are filled in", '"Repair Requests"' in p and "cx.ola.myapps.repairrequests" in p and "__" not in p)
        case("the first screen carries the name", '"Repair Requests"' in (app / "Sources" / "ContentView.swift").read_text())
        r2 = sh(["new", "Repair Requests"], d)
        case("new never writes over an app that is there", r2.returncode != 0 and "already exists" in r2.stdout)

# The error filter: a fake xcodebuild on PATH that fails with a real-looking log.
if platform.system() != "Darwin" or os.environ.get("OLA_IOS_BUILD") != "1":
    with tempfile.TemporaryDirectory() as d:
        sh(["new", "Fix Me"], d)
        app = (Path(d) / "FixMe").resolve()
        cv = app / "Sources" / "ContentView.swift"
        fake = Path(d) / "bin"
        fake.mkdir()
        log = "\n".join([f"{cv}:6:13: error: cannot find 'greeting' in scope", f"{cv}:6:13: error: cannot find 'greeting' in scope",
                         f"{cv}:7:18: error: value of type 'Text' has no member 'foo'", "** BUILD FAILED **"])
        for tool, body in [("xcodebuild", f"if [ \"$1\" = -version ]; then echo Xcode 27.0; exit 0; fi\ncat <<'X'\n{log}\nX\nexit 65"),
                           ("xcode-select", "echo /Applications/Xcode.app/Contents/Developer"),
                           ("xcrun", "case \"$*\" in *runtimes*) echo 'iOS 27.0 (27.0 - 24A1) - com.apple.CoreSimulator.SimRuntime.iOS-27-0';; *devices*) echo '    iPhone 17 Pro (44B15255-0A3E-47C7-92B4-C93EA04D4BDC) (Shutdown)';; esac"),
                           ("uname", "echo Darwin"), ("df", "echo h; echo x 1 1 999999999 1 /")]:
            (fake / tool).write_text("#!/bin/bash\n" + body + "\n")
            (fake / tool).chmod(0o755)
        r = sh(["build", "FixMe"], d, {"PATH": f"{fake}:{os.environ['PATH']}", "TMPDIR": d})
        out = r.stdout
        case("a failed build exits 1 and says to fix and run again", r.returncode == 1 and out.startswith("It does not build yet."), out)
        case("errors come as Sources/File.swift:LINE: message, each once", "- Sources/ContentView.swift:6: cannot find 'greeting' in scope" in out and out.count("greeting") == 1 and "- Sources/ContentView.swift:7: value of type 'Text' has no member 'foo'" in out, out)
        case("the line of code is under its error", "    .navigationTitle(" in out or "    Text(" in out, out)
        case("no absolute paths and no xcodebuild noise", str(app) not in out and "BUILD FAILED" not in out, out)

if platform.system() != "Darwin":
    with tempfile.TemporaryDirectory() as d:
        r = sh(["check"], d)
        case("off a Mac, check says in one sentence where iPhone apps are made", r.returncode == 2 and "Ola Mac app" in r.stdout and r.stdout.count("\n") == 1, r.stdout)
elif os.environ.get("OLA_IOS_BUILD") == "1":
    with tempfile.TemporaryDirectory() as d:
        sh(["new", "Built Here"], d)
        r = sh(["build", "BuiltHere"], d)
        case("the template builds for the simulator", r.returncode == 0 and "Built BuiltHere." in r.stdout, r.stdout[-400:])
        cv = Path(d) / "BuiltHere" / "Sources" / "ContentView.swift"
        cv.write_text(cv.read_text().replace('Text("Hello")', "Text(greeting)"))
        r = sh(["build", "BuiltHere"], d)
        case("a real compile error comes back as one short line", r.returncode == 1 and "- Sources/ContentView.swift:6: cannot find 'greeting' in scope" in r.stdout, r.stdout)

print(f"iphone-app: {sum(results)} of {len(results)} passed")
sys.exit(0 if all(results) else 1)
