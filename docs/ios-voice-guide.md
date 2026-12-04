# Voice and audio in a native iPhone app: a field guide

For a developer adding voice to their own SwiftUI app. Every example comes from working code in
this repo (https://github.com/bdecrem/hilma), which ships several voice apps:

- **Dodo** (`apps/feynd/`): a learning app with two live voice engines.
- **Peri** (`apps/peri/`) and **Loci** (`apps/loci/`): OpenAI Realtime over WebRTC, with tool calls.
- **Dolly** (`apps/dolly/`): a daily spoken call on ElevenLabs.
- **Ola** (`apps/activist-ai/apple/`): voice meetings and voice notes with "Kit".
- **Token Surfers** (`apps/tokensurfers/`): hold-to-talk dictation.

Paths below are relative to the repo root. The server side is Next.js on Vercel, plus one small
Node WebSocket server on Railway.

---

## 1. Pick the approach

| You want | Use | Sample | Cost, latency, complexity |
|---|---|---|---|
| Dictation into a text field | `SFSpeechRecognizer` + `AVAudioEngine`, on the phone | `VoiceInput.swift` (Token Surfers) | Free. The first words show a few hundred ms in when recognition runs on-device. About 200 lines. No server. |
| A voice note you send somewhere | `AVAudioRecorder` to an .m4a, upload it, transcribe on the server | `KitNoteRecorder.swift` (Ola) | One transcription call per note (OpenAI `gpt-4o-transcribe` in our code). About 130 lines plus one route. |
| Play back TTS or any audio file | `AVPlayer` with a `.playback` session, Now Playing, remote commands | `AudioSummaryPlayer.swift` (Dodo) | Whatever your TTS costs. Simple. |
| A live two-way conversation, one model does everything | OpenAI Realtime over WebRTC | `WalkClient.swift` (Peri) | Speech to speech, full duplex, barge-in built in. The phone talks straight to OpenAI. Our server only mints a short-lived secret and runs tools. About 400 lines on the phone. |
| A live conversation where **your own LLM** (Claude here) writes every reply | ElevenLabs Speech Engine + its Swift SDK, plus a WebSocket bridge to your backend | `ElevenVoiceClient.swift` (Dodo, Dolly), `ElevenKitTransport.swift` (Ola) | A cascade, not full duplex: about 2 s from the end of your sentence to the first sound, measured. Barge-in stops the voice in about a second. Most moving parts: SDK, an engine config, a bridge server, a turn route. |
| A fully local voice (your own speech-to-text and TTS box) | `AVAudioEngine` with voice processing, plain HTTP to your own server | `LocalKitTransport.swift` (Ola) | No per-minute fees. You own VAD, echo, barge-in and playback. About 400 lines. |

If you only need one live option and are not tied to a particular LLM, start with OpenAI Realtime. It has
the fewest pieces. Pick ElevenLabs when the words must come from your own model and prompts.

---

## 2. The basics every option needs

### Info.plist keys

Our projects use XcodeGen, so the keys sit in `project.yml`. From
[apps/peri/project.yml](https://github.com/bdecrem/hilma/blob/main/apps/peri/project.yml):

```yaml
NSMicrophoneUsageDescription: Peri listens so you can review and learn by voice while you walk.
# keep the voice session alive with the screen locked
UIBackgroundModes:
  - audio
```

- `NSMicrophoneUsageDescription`: required for any mic use. Without it the app crashes on first access.
- `NSSpeechRecognitionUsageDescription`: only when you use `SFSpeechRecognizer`
  ([apps/tokensurfers/project.yml](https://github.com/bdecrem/hilma/blob/main/apps/tokensurfers/project.yml)).
- `UIBackgroundModes: [audio]`: keeps a live call going with the screen locked or another app in front.
  It is a plain Info.plist key; you do not have to add a capability in the developer portal
  ([apps/activist-ai/apple/project.yml](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/project.yml)).
- Dodo's notes say WebRTC links camera APIs, so `NSCameraUsageDescription` must be present or App Store
  processing fails, even if you never use the camera
  ([apps/feynd/CLAUDE.md](https://github.com/bdecrem/hilma/blob/main/apps/feynd/CLAUDE.md), "TestFlight upload").

### Asking for the microphone

Every client in the repo uses the iOS 17 API, `AVAudioApplication`, wrapped in a continuation:

```swift
let granted = await withCheckedContinuation { c in
  AVAudioApplication.requestRecordPermission { c.resume(returning: $0) }
}
guard granted else { state = .denied; return }
```

([KitNoteRecorder.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/iOS/Kit/KitNoteRecorder.swift))

Ask in context: when the user taps the mic, not at launch. If the answer is no, show one line and a button
that opens Settings (`UIApplication.openSettingsURLString`), as `KitMeetingScreen` does in
[KitViews.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/iOS/Kit/KitViews.swift).
Token Surfers checks `AVAudioApplication.shared.recordPermission` first so an already granted mic costs
nothing on the way to recording.

### AVAudioSession: category, mode, options

The session tells iOS what kind of audio app you are. These are the settings in our code:

| Use | Category | Mode | Options | Where |
|---|---|---|---|---|
| Live conversation over WebRTC | `.playAndRecord` | `.voiceChat` | `.defaultToSpeaker`, `.allowBluetoothHFP` | `WalkClient`, `LiveVoiceClient`, Loci `VoiceClient` |
| Live conversation on your own audio engine | `.playAndRecord` | `.voiceChat` | `.allowBluetooth` | `LocalKitTransport` |
| Recording a note | `.playAndRecord` | `.default` | `.allowBluetoothHFP`, `.defaultToSpeaker` | `KitNoteRecorder` |
| Dictation while game music plays | `.playAndRecord` | `.default` | `.mixWithOthers`, `.defaultToSpeaker`, `.allowBluetoothA2DP` | `SurfAudio.setRecording` |
| Listening to TTS / a summary | `.playback` | `.spokenAudio` | none | `AudioSummaryPlayer` |
| Game music and effects | `.ambient` | `.default` | `.mixWithOthers` | `SurfAudio` |

Why these:

- `.playAndRecord` is the only category that records and plays at once.
- `.voiceChat` turns on the system's voice processing (echo cancellation, gain control), as a phone call
  does. Without it the model hears itself through the speaker and interrupts itself.
- `.defaultToSpeaker`: without it `.playAndRecord` plays through the quiet earpiece.
- `.allowBluetoothHFP` lets AirPods and car kits carry both directions. (`.allowBluetooth` in
  `LocalKitTransport` is the older name for the same thing.)
- `.spokenAudio` lets the system treat the audio as speech (it pauses rather than ducks for other
  speech).

Activate it right before you need it and give the audio back when done:

```swift
let session = AVAudioSession.sharedInstance()
try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetoothHFP])
try session.setActive(true, options: [.notifyOthersOnDeactivation])
// ... the call ...
try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
```

([WalkClient.swift](https://github.com/bdecrem/hilma/blob/main/apps/peri/Peri/WalkClient.swift))

`.notifyOthersOnDeactivation` lets the user's podcast resume after your call.

### Speaker or earpiece

Ola's meeting screen has a Speaker / Phone toggle. On its own engine it overrides the output port, but
only when no headset is connected:

```swift
let s = AVAudioSession.sharedInstance()
let external = s.currentRoute.outputs.contains { ![.builtInReceiver, .builtInSpeaker].contains($0.portType) }
try s.overrideOutputAudioPort(on && !external ? .speaker : .none)
```

([LocalKitTransport.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/iOS/Kit/LocalKitTransport.swift))

On the ElevenLabs SDK, which runs on LiveKit, the same toggle is
`AudioManager.shared.isSpeakerOutputPreferred = on`
([ElevenKitTransport.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/iOS/Kit/ElevenKitTransport.swift)).

### Interruptions (phone calls, Siri, FaceTime)

Listen for `AVAudioSession.interruptionNotification`. What to do depends on the feature:

- **A recording**: stop and keep what was recorded (`KitNoteRecorder`).
- **A live call**: end it plainly ("A phone call ended the meeting.") and tell the server
  (`ElevenKitTransport`, `LocalKitTransport`, handled in
  [KitMeeting.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/OlaKit/Sources/OlaKit/KitMeeting.swift)).
- **Playback**: pause on `.began`, resume on `.ended` if the system sets `.shouldResume`:

```swift
case .ended:
  let optRaw = note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
  if AVAudioSession.InterruptionOptions(rawValue: optRaw).contains(.shouldResume) { self.resume() }
```

([AudioSummaryPlayer.swift](https://github.com/bdecrem/hilma/blob/main/apps/feynd/Feynd/AudioSummaryPlayer.swift))

### Route changes (AirPods in or out)

If you run your own `AVAudioEngine`, a route change can stop it. Restart it on
`.AVAudioEngineConfigurationChange`:

```swift
configChange = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
  MainActor.assumeIsolated { self?.restartEngine() }
}
```

([LocalKitTransport.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/iOS/Kit/LocalKitTransport.swift))

WebRTC manages its own audio unit. Dodo's GPT-Live client only logs `routeChangeNotification` with
the route, sample rate and latency, which is what you want when debugging on a device
([LiveVoiceClient.swift](https://github.com/bdecrem/hilma/blob/main/apps/feynd/Feynd/LiveVoiceClient.swift),
`observeAudioRoute`).

### Echo cancellation

- With WebRTC or the ElevenLabs SDK, the `.voiceChat` mode and the library's own audio stack handle it.
- With your own `AVAudioEngine`, turn voice processing on for the input node before you start:

```swift
try s.setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetooth])
try s.setActive(true)
// Echo cancellation: the phone takes its own speaker out of what the microphone hears.
try engine.inputNode.setVoiceProcessingEnabled(true)
```

Even with all this, echo leaks. Our first real ElevenLabs meeting transcribed the agent's own greeting
as the user's first line, so the server strips sentences that repeat the agent's last line
(`withoutEcho` in [src/lib/venture/phone.ts](https://github.com/bdecrem/hilma/blob/main/src/lib/venture/phone.ts)).

### Simulator vs. a real phone

- The iOS simulator's microphone is digitally silent in our setup. A simulator drill proves the
  protocol (connect, the agent speaks, audio arrives, close, transcript upload), never the listening
  side ([apps/feynd/CLAUDE.md](https://github.com/bdecrem/hilma/blob/main/apps/feynd/CLAUDE.md)).
- `SFSpeechRecognizer` failed to initialize in the iOS 27 simulator; dictation needs a device
  ([apps/tokensurfers/CLAUDE.md](https://github.com/bdecrem/hilma/blob/main/apps/tokensurfers/CLAUDE.md)).
- Pre-grant the mic so the permission alert does not block automated runs:
  `xcrun simctl privacy <udid> grant microphone <bundle id>`.
- To test a conversation without a mic, send the user's words as text. Dodo's debug build does
  `conversation.sendMessage(text)` on the ElevenLabs SDK.
- Test echo, Bluetooth, the speaker toggle, the lock screen and phone calls on a real phone only.

---

## 3. A voice note that works

[KitNoteRecorder.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/iOS/Kit/KitNoteRecorder.swift)
is a complete, small example: tap to record, tap to stop, a level meter, a five-minute limit with a
countdown, Send or Discard.

Recording AAC, mono, 24 kHz into the temp folder:

```swift
let r = try AVAudioRecorder(url: file, settings: [
  AVFormatIDKey: kAudioFormatMPEG4AAC,
  AVSampleRateKey: 24_000,
  AVNumberOfChannelsKey: 1,
  AVEncoderBitRateKey: 48_000,
])
r.isMeteringEnabled = true
guard r.record(forDuration: Self.limit) else { throw KitError.refused("The microphone did not start. Try again.") }
```

The level meter polls every 80 ms and maps decibels to 0..1:

```swift
r.updateMeters()
elapsed = r.currentTime
let db = r.averagePower(forChannel: 0)
let level = max(0, min(1, (db + 50) / 50))
levels.removeFirst()
levels.append(level)
```

`record(forDuration:)` stops by itself at the limit; the tick notices `!r.isRecording` and moves to
"recorded". A recording under one second goes back to "ready".

Uploading is plain multipart with a Bearer token
([KitAPI.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/OlaKit/Sources/OlaKit/KitAPI.swift),
`sendNote`):

```swift
part("--\(boundary)\r\nContent-Disposition: form-data; name=\"audio\"; filename=\"note.m4a\"\r\nContent-Type: audio/mp4\r\n\r\n")
body.append(audio)
part("\r\n--\(boundary)--\r\n")
```

The server ([phone.ts](https://github.com/bdecrem/hilma/blob/main/src/lib/venture/phone.ts), `leaveNote`)
checks the token, refuses notes over 4 MB (Vercel takes about 4.5 MB per request) or under 800 bytes,
transcribes, stores only the text and never stores the audio. Transcription is one `fetch` to OpenAI's
`/v1/audio/transcriptions` with `gpt-4o-transcribe`
([src/lib/venture/memo.ts](https://github.com/bdecrem/hilma/blob/main/src/lib/venture/memo.ts)).

Mistakes this code avoids:

- Not deactivating the session afterwards. `release()` calls `setActive(false, options: .notifyOthersOnDeactivation)`.
- Losing a note to a phone call: the interruption handler calls `stop()`, which keeps the file.
- Deleting the file before the upload succeeds: it is removed only after the server answers.
- Starting a recording right after an ElevenLabs call without releasing LiveKit's audio engine (see
  section 6). The note then fails to start.

### Raw microphone buffers with AVAudioEngine

When you need the samples (to stream them, or to feed a recognizer), tap the input node. Ola's local
voice resamples the mic to 16 kHz mono int16 on the audio thread with `AVAudioConverter`, buffers it
behind a lock, and caps the buffer at ten seconds so a stalled network cannot grow memory
(`MicTap` in [LocalKitTransport.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/iOS/Kit/LocalKitTransport.swift)):

```swift
let input = engine.inputNode.outputFormat(forBus: 0)
mic.prepare(from: input.sampleRate)
engine.inputNode.installTap(onBus: 0, bufferSize: 1024, format: input) { buf, _ in mic.take(buf) }
engine.prepare()
try engine.start()
```

Always tap with the input node's own format. Remove the tap (`removeTap(onBus: 0)`) before stopping the
engine.

---

## 4. Speech to text and text to speech, as we use them

**Speech to text on the phone.**
[VoiceInput.swift](https://github.com/bdecrem/hilma/blob/main/apps/tokensurfers/TokenSurfers/Agent/VoiceInput.swift)
is hold-to-talk dictation. What makes it feel instant:

- Recognition runs on the device when it can, so the final text arrives right after release:
  ```swift
  onDevice = recognizer.supportsOnDeviceRecognition
  let req = SFSpeechAudioBufferRecognitionRequest()
  req.shouldReportPartialResults = true
  req.addsPunctuation = true
  req.taskHint = .dictation
  if onDevice { req.requiresOnDeviceRecognition = true }
  ```
- The recognition task is created before the engine starts, so the first word is never dropped.
- A fresh `AVAudioEngine` per hold. One that outlived a category change kept a stale input format.
- On release: stop the engine, `request.endAudio()`, then wait up to 0.9 s (on-device) or 1.5 s (server)
  for the final result.
- The recognizer is created lazily on the first hold, so opening a screen never triggers the speech
  permission prompt.

**Speech to text on the server.** For notes, upload the file and transcribe with OpenAI (section 3). In
the live options, the voice service transcribes for you: Realtime sends
`conversation.item.input_audio_transcription.completed`, ElevenLabs calls `onUserTranscript`.

**Text to speech.** In this repo TTS comes from the live engines (OpenAI voices such as `marin`;
ElevenLabs voices configured per engine; Kokoro on the local server). For a finished audio file,
[AudioSummaryPlayer.swift](https://github.com/bdecrem/hilma/blob/main/apps/feynd/Feynd/AudioSummaryPlayer.swift)
is the pattern: one shared controller that owns the `AVPlayer`, a `.playback` / `.spokenAudio` session,
the lock-screen Now Playing card and the remote commands, so playback survives the sheet closing.
Speed changes keep the pitch with `item.audioTimePitchAlgorithm = .timeDomain`. Token Surfers also
speaks short lines with `AVSpeechSynthesizer`; its notes say the first `speak` of a session stalls about
0.7 s while the voice loads, so it speaks a silent "." early.

**Playing PCM you received** (local voice): convert int16 to float, schedule buffers on an
`AVAudioPlayerNode`, and count completions to know when the agent has finished speaking
(`play(_:sentence:id:)` in `LocalKitTransport.swift`). To cut the agent off, `player.stop()` then
`player.play()`.

---

## 5. Live conversation: OpenAI Realtime over WebRTC

Sample: [apps/peri/Peri/WalkClient.swift](https://github.com/bdecrem/hilma/blob/main/apps/peri/Peri/WalkClient.swift)
(400 lines, the cleanest one). Loci's
[VoiceClient.swift](https://github.com/bdecrem/hilma/blob/main/apps/loci/Loci/VoiceClient.swift) is the
same engine inside another app.

### The flow

1. The app asks for the mic and configures the session (section 2).
2. The app calls **our** server, `POST /api/f4/walk/session`. The server builds the instructions and
   the tool list and asks OpenAI for an **ephemeral client secret**. The real `OPENAI_API_KEY` never
   leaves the server.
3. The app builds a peer connection with a mic track and a data channel named `oai-events`, makes an SDP
   offer, and POSTs it to `https://api.openai.com/v1/realtime/calls` with `Authorization: Bearer <client secret>`
   and `Content-Type: application/sdp`. The body that comes back is the SDP answer.
4. Audio flows both ways as media tracks. JSON events flow over the data channel.
5. When the model calls a tool, the app forwards it to **our** server, which runs it for the signed-in
   user, and sends the result back over the data channel.
6. On end, the app PATCHes the transcript to our server.

### The package

From [apps/peri/project.yml](https://github.com/bdecrem/hilma/blob/main/apps/peri/project.yml):

```yaml
packages:
  WebRTC:
    url: https://github.com/stasel/WebRTC.git
    exactVersion: 147.0.0
```

That is https://github.com/stasel/WebRTC, a prebuilt Google WebRTC framework. Import it as
`@preconcurrency import WebRTC`. Our clients do not touch `RTCAudioSession`; they configure
`AVAudioSession` directly and let WebRTC use it.

### The connection (trimmed from WalkClient)

```swift
let factory = RTCPeerConnectionFactory()
let configuration = RTCConfiguration()
configuration.sdpSemantics = .unifiedPlan
configuration.continualGatheringPolicy = .gatherContinually
let constraints = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)
guard let connection = factory.peerConnection(with: configuration, constraints: constraints, delegate: self)
else { throw WalkError.peerConnection }

let audioSource = factory.audioSource(with: nil)
let audioTrack = factory.audioTrack(with: audioSource, trackId: "peri-microphone")
connection.add(audioTrack, streamIds: ["peri-walk"])

let channelConfiguration = RTCDataChannelConfiguration()
channelConfiguration.isOrdered = true
let channel = connection.dataChannel(forLabel: session.realtime.dataChannel, configuration: channelConfiguration)
channel?.delegate = self

let offer = try await offer(for: connection)          // wraps connection.offer(for:)
try await setLocalDescription(offer, on: connection)
let answer = try await exchangeSDP(offer: offer.sdp, callsURL: session.realtime.callsUrl,
                                   clientSecret: session.clientSecret.value)
try await setRemoteDescription(RTCSessionDescription(type: .answer, sdp: answer), on: connection)
```

The data channel must be created **before** the offer, or it is not in the SDP. The remote audio track
plays by itself; the delegate only enables it (`didAdd stream`).

### Events

Peri speaks first: when the data channel reaches `.open`, it sends one `{"type": "response.create"}`.
The events it handles:

| Event | What WalkClient does |
|---|---|
| `response.created` / `response.done` | speaking / listening indicator |
| `conversation.item.input_audio_transcription.completed` | the user's line, from `transcript` |
| `response.audio_transcript.done`, `response.output_audio_transcript.done` | the model's line (both names are handled) |
| `response.function_call_arguments.done`, `response.output_item.done` (item type `function_call`) | run a tool |
| `error` | show `error.message` |

A tool call, answered:

```swift
guard !handledToolCallIds.contains(callId) else { return }   // the call arrives under two events
handledToolCallIds.insert(callId)
let data = try await API.shared.callWalkTool(name: name, argumentsJSON: args)
sendEvent(["type": "conversation.item.create",
           "item": ["type": "function_call_output", "call_id": callId, "output": output]])
sendEvent(["type": "response.create"])
```

### The server

- [src/app/api/f4/walk/session/route.ts](https://github.com/bdecrem/hilma/blob/main/src/app/api/f4/walk/session/route.ts):
  signs the user in from the session cookie (401 otherwise), builds instructions, mints the secret,
  stores a session row, and returns `client_secret.value`, `realtime.calls_url`, `realtime.data_channel`.
- The mint itself, `createOpenAIRealtimeClientSecret` in
  [src/lib/f2/realtime.ts](https://github.com/bdecrem/hilma/blob/main/src/lib/f2/realtime.ts):

```ts
const body = {
  session: {
    type: 'realtime',
    model,                                   // default 'gpt-realtime-2.1', env OPENAI_REALTIME_MODEL
    instructions: input.instructions,
    output_modalities: ['audio'],
    audio: {
      input: {
        turn_detection: input.turnDetection === 'manual' ? null : { type: 'semantic_vad' },
        transcription: { model: process.env.OPENAI_REALTIME_TRANSCRIPTION_MODEL || 'gpt-realtime-whisper', language: 'en' },
      },
      output: { voice },                     // default 'marin'
    },
    reasoning: { effort: realtimeReasoningEffort() },
    tool_choice: 'auto',
    tools: input.tools ?? [getTopicContextTool()],
  },
}
const res = await fetch('https://api.openai.com/v1/realtime/client_secrets', {
  method: 'POST',
  headers: { Authorization: `Bearer ${openaiApiKey()}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})
```

- [src/app/api/f4/walk/tool/route.ts](https://github.com/bdecrem/hilma/blob/main/src/app/api/f4/walk/tool/route.ts):
  runs one tool. The user comes from the cookie only, so the model can never act as someone else.
  Tool definitions are `walkTools()` in
  [src/lib/f4/walk.ts](https://github.com/bdecrem/hilma/blob/main/src/lib/f4/walk.ts).
- [src/app/api/f4/walk/session/[id]/route.ts](https://github.com/bdecrem/hilma/blob/main/src/app/api/f4/walk/session/%5Bid%5D/route.ts):
  PATCH with the transcript at the end.

### Gotchas we hit

From [docs/f2-realtime-api-reference.md](https://github.com/bdecrem/hilma/blob/main/docs/f2-realtime-api-reference.md),
"Common Failure Modes":

- 400 from `client_secrets`: the session config must be under `session`, not at the top level; or a
  model, voice or transcription model is not available to the account.
- SDP exchange fails: the client secret expired before the offer was posted. Mint it right before you
  connect.
- Duplicate or looping tool calls: dedupe by `call_id`, echo the exact `call_id`, and send
  `response.create` after the output.
- Wrong user's data: derive the user on the server in every tool, never from tool arguments.
- The Realtime schema has changed before. Recheck the official docs before changing the protocol.
- Voices: only some exist on Realtime (`REALTIME_COMPATIBLE` in `realtime.ts`). Fall back instead of failing.
- Context is small (the code comments say about 32K tokens). Put an excerpt in the instructions and
  let a tool page in the rest.

Related: Dodo moved from Realtime to OpenAI's GPT-Live in September 2026
([LiveVoiceClient.swift](https://github.com/bdecrem/hilma/blob/main/apps/feynd/Feynd/LiveVoiceClient.swift)).
Same WebRTC plumbing, but there is no client secret: the phone POSTs its SDP offer to our server
(`/api/f2/live/session`), which forwards it, and the client waits for ICE gathering to finish
(`continualGatheringPolicy = .gatherOnce`) so the offer is complete in one request. It also implements
hold-to-talk by toggling `localAudioTrack.isEnabled`, and samples `inbound-rtp` stats to prove audio
arrives.

---

## 6. Live conversation: ElevenLabs with your own LLM

Here ElevenLabs owns the audio (speech-to-text, turn-taking, barge-in, the voice) and **Claude writes
every reply on our server**. ElevenLabs calls this "Speech Engine", and it is bring-your-own-LLM in an
unusual direction: **ElevenLabs connects to you** over a WebSocket.

```
phone --WebRTC (ElevenLabs Swift SDK on LiveKit)--> ElevenLabs Speech Engine
      --wss--> our bridge (Node, Railway)
      --HTTP POST, streamed reply--> /api/f2/eleven/turn (Next.js on Vercel) --> Claude
```

Samples: [apps/feynd/Feynd/ElevenVoiceClient.swift](https://github.com/bdecrem/hilma/blob/main/apps/feynd/Feynd/ElevenVoiceClient.swift)
(Dodo), [apps/dolly/Dolly/ElevenVoiceClient.swift](https://github.com/bdecrem/hilma/blob/main/apps/dolly/Dolly/ElevenVoiceClient.swift)
(a port of it), and [ElevenKitTransport.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/iOS/Kit/ElevenKitTransport.swift)
(175 lines, the shortest). Reference: [docs/f2-eleven-voice-reference.md](https://github.com/bdecrem/hilma/blob/main/docs/f2-eleven-voice-reference.md)
and [docs/f2-eleven-voice-setup.md](https://github.com/bdecrem/hilma/blob/main/docs/f2-eleven-voice-setup.md).

### The packages

From [apps/activist-ai/apple/project.yml](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/project.yml):

```yaml
ElevenLabs:
  url: https://github.com/elevenlabs/elevenlabs-swift-sdk.git
  exactVersion: 3.3.1
# Pinned to what the Dodo app ships with this SDK (its Package.resolved), so the pair is the proven one.
LiveKit:
  url: https://github.com/livekit/client-sdk-swift.git
  exactVersion: 2.17.0
```

Pin both. LiveKit's WebRTC has prefixed symbols, so it links next to stasel/WebRTC in the same app
(Dodo ships both). The first build on a machine can hang while Xcode downloads LiveKit's binary
frameworks; `apps/feynd/CLAUDE.md` has the workaround.

### The flow

1. The app asks **our** server for a session. The server mints a conversation token with the
   ElevenLabs key it keeps
   (`mintElevenConversationToken` in [src/lib/f2/eleven.ts](https://github.com/bdecrem/hilma/blob/main/src/lib/f2/eleven.ts)):
   ```ts
   const res = await fetch(
     `https://api.elevenlabs.io/v1/convai/conversation/token?agent_id=${encodeURIComponent(engineId)}`,
     { headers: { 'xi-api-key': elevenApiKey() } },
   )
   const token = (JSON.parse(text) as { token?: string }).token
   ```
   It also stores the prompt on a session row and returns the token, a dynamic variable that names the
   session, and an optional kickoff string
   ([src/app/api/f2/eleven/session/route.ts](https://github.com/bdecrem/hilma/blob/main/src/app/api/f2/eleven/session/route.ts)).
2. The app starts the conversation with that token:
   ```swift
   let config = ConversationConfig(
     dynamicVariables: variables,
     onError: { error in NSLog("KIT_VOICE error %@", error.localizedDescription) },
     onAgentResponse: { [weak self] text, id in Task { @MainActor in self?.emit(.kitSaid(text, id: id)) } },
     onAgentResponseCorrection: { [weak self] _, corrected, id in Task { @MainActor in self?.emit(.kitCut(corrected, id: id)) } },
     onUserTranscript: { [weak self] text, _ in Task { @MainActor in self?.emit(.youSaid(text)) } },
     onInterruption: { [weak self] _ in Task { @MainActor in self?.emit(.activity(.listening)) } },
     onVadScore: { [weak self] score in Task { @MainActor in self?.vad = Float(score) } }
   )
   // The ready and disconnect callbacks go here: this entry point replaces the config's copies.
   let c = try await ElevenLabs.startConversation(
     conversationToken: token,
     config: config,
     onAgentReady: { [weak self] in Task { @MainActor in self?.markReady() } },
     onDisconnect: { [weak self] reason in Task { @MainActor in self?.disconnected(reason) } }
   )
   ```
   ([ElevenKitTransport.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/iOS/Kit/ElevenKitTransport.swift))
3. The engine is configured to forward the dynamic variable as an HTTP header when it opens the
   WebSocket to the bridge, so every turn knows its session
   ([apps/dodo-voice-bridge/engines.mjs](https://github.com/bdecrem/hilma/blob/main/apps/dodo-voice-bridge/engines.mjs)):
   ```js
   speech_engine: {
     ws_url: `${wsBase}${engine.path}`,
     request_headers: { 'x-dodo-voice-session': { variable_name: 'dodo_voice_session' } },
   },
   ```
4. For each user turn ElevenLabs sends `user_transcript` to the bridge. The bridge POSTs it to the turn
   route with a shared secret and streams the text back as `agent_response` chunks
   ([apps/dodo-voice-bridge/server.mjs](https://github.com/bdecrem/hilma/blob/main/apps/dodo-voice-bridge/server.mjs)).
5. The turn route checks the secret, loads the prompt and streams Claude's reply as plain text
   ([src/app/api/f2/eleven/turn/route.ts](https://github.com/bdecrem/hilma/blob/main/src/app/api/f2/eleven/turn/route.ts)).
6. On end, `endConversation()`, then the transcript goes to our server.

### Making the agent speak first

The phone sends a text message once both the agent is ready **and** `startConversation` has returned
(the ready callback can fire first). The server swaps that kickoff (`[begin]`) for an opening
instruction, and the client keeps it out of the transcript:

```swift
private func sendReadyIfBoth() {
  guard agentReady, conversation != nil, !readySent else { return }
  readySent = true
  emit(.ready)          // KitMeeting then calls transport.send(kickoff)
}
```

### Speaking / listening state

Read it from the published `agentState`, not from a config callback. Dodo's comment: "The config's
onAgentStateChange only fires in the SDK's event-based mode."

```swift
stateSink = c.$agentState.removeDuplicates().receive(on: DispatchQueue.main).sink { [weak self] s in
  MainActor.assumeIsolated { self?.agentState(s) }   // .speaking, .thinking, .listening
}
```

For a level meter on the agent's voice, attach an `AudioRenderer` to `conversation.agentAudioTrack`
(it may arrive after ready, so retry). The user's level comes from `onVadScore`.

### The bridge

[apps/dodo-voice-bridge/](https://github.com/bdecrem/hilma/tree/main/apps/dodo-voice-bridge) is about 240
lines of Node with `ws`. It exists because Vercel cannot host a WebSocket server. It is a dumb pipe:
prompts, tables and the Anthropic key stay on Vercel. It:

- verifies the JWT ElevenLabs sends on the upgrade (HS256 signed with the SHA-256 of your ElevenLabs
  API key, issuer and subject checked);
- routes by path (`/ws/prod`, `/ws/dev`, ...) to a backend URL from `DODO_BRIDGE_BACKENDS`;
- POSTs each turn with an `x-bridge-secret` header (`DODO_BRIDGE_SECRET`, the same value on both sides);
- aborts the request in flight when a new turn arrives (the user cut in);
- pings every 20 s so the hosting proxy does not drop a quiet connection;
- speaks a fixed apology line if the backend returns nothing.

It runs on Railway (`railway.json` has the start command and a `/health` check). For a dev machine,
`run.sh` puts it behind a Cloudflare quick tunnel; our own HTTP tunnel did not pass WebSocket upgrades.
Engines are created and updated by `engines.mjs`, idempotently, by name.

### Gotchas we hit

From the bridge README, [docs/f2-eleven-voice-setup.md](https://github.com/bdecrem/hilma/blob/main/docs/f2-eleven-voice-setup.md)
"When it breaks", and [src/lib/f2/CLAUDE.md](https://github.com/bdecrem/hilma/blob/main/src/lib/f2/CLAUDE.md):

- **Second session fails with audio engine error -3001.** The SDK leaves LiveKit's audio engine warm
  ("recording always prepared") after a conversation. Anything that then changes the session category
  breaks it. Release it every time a conversation ends:
  ```swift
  try? await AudioManager.shared.setRecordingAlwaysPreparedMode(false)
  ```
  And do not let a sound-effects player set `.ambient` while a `.playAndRecord` session is live.
- **Long answers kill the session ("LLM Cascade Error").** ElevenLabs waits `cascade_timeout_seconds`
  (default 4 s) for your first words, re-sends the turn, and fails after the third try. Claude's first
  words after a long user answer took 3.5 to 4 s. Fix: set 15 s (the API's maximum) and treat a re-sent
  turn with the same `event_id` and transcript as a retry, not a cut-in: keep the reply in flight, or
  replay it if it already finished.
- **Session dies mid-monologue.** A long user turn sends nothing in either direction and the proxy
  dropped the idle WebSocket. Ping every 20 s.
- **The agent answers half a question.** With normal turn eagerness, a comma-length pause ended the
  turn. Our engines use `turn_eagerness: 'patient'` and `turn_timeout: 30`.
- **The same turn arrives twice, revised.** The user pauses, the engine sends the words so far, the user
  goes on, and the engine sends the longer turn. Aborting the fetch on the bridge did not always reach
  the function on Vercel, so both got answered and stored. Our Kit server now rewrites the earlier row
  and drops a reply whose question was superseded (`kitTurn` / `phoneReply` in
  [phone.ts](https://github.com/bdecrem/hilma/blob/main/src/lib/venture/phone.ts)).
- **Keep what was actually said.** On barge-in, `onAgentResponseCorrection` carries the part the
  agent got to say. Overwrite the agent's line with it so the transcript matches what the user heard.
- **Markdown in the voice.** Strip the characters `*`, `#`, backticks, `_` and `~` from what the LLM writes before it is spoken
  (`spoken()` in phone.ts).
- **A minted token holds a concurrency slot.** Refuse a repeated start (double tap, a loop) before
  minting. Kit refuses a new meeting within 15 s of the last and more than 10 an hour.
- **Wrong engine.** Dev and prod engines point at different backends. A `404 voice session not found` in
  the bridge log usually means the engine points at the other environment.
- **Voice model.** An English engine accepts only some TTS models; `engines.mjs` documents which.

### Meeting states, tested without a network

[KitMeeting.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/OlaKit/Sources/OlaKit/KitMeeting.swift)
puts the whole state machine behind a `KitVoiceTransport` protocol (open, send, mute, speaker, close)
and a `KitService` protocol (start, end), so it is unit-tested with fakes. Worth copying:

- A generation counter: events from a closed connection are ignored.
- A 20 s ready timeout counts as a lost connection.
- One reconnect into the same meeting, then a plain ending.
- Every exit (End, silence, time limit, lost connection, phone call) closes the connection once and
  tells the server once.
- `UIApplication.shared.isIdleTimerDisabled = true` while a meeting runs, reset when it ends.

---

## 7. A fully local voice server

Ola can run a meeting on a Mac Studio instead of ElevenLabs:
[LocalKitTransport.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/iOS/Kit/LocalKitTransport.swift)
on the phone, [apps/venture/voice-local/server.py](https://github.com/bdecrem/hilma/blob/main/apps/venture/voice-local/server.py)
on the Mac. The server's contract is plain HTTP because the tunnel in front of it buffers responses and
carries no WebSockets:

- `POST /call` opens a call.
- `POST /call/<id>/audio`: about 250 ms of 16 kHz mono int16 PCM; the answer lists events since the last
  post: speech started, speech stopped (Silero VAD), and the whole turn as text (Parakeet). A turn ends
  after 800 ms of quiet.
- `POST /call/<id>/speak`: one sentence in, 24 kHz mono int16 PCM out (Kokoro).
- `POST /call/<id>/end`.

The phone posts mic chunks one at a time, in order. Muted, it posts silence so the call stays open.
The user's text goes to our server, which streams Claude's reply. The phone splits it into sentences,
asks the Mac to speak each one, and plays them in order. When "speech started" arrives while the agent
is talking, it stops playback, cancels the reply request and listens. The server's token is an HMAC with
an expiry, minted by our Next.js route from `KIT_VOICE_SECRET`, never compiled into the app
(`localVoice` in [src/lib/venture/phone-deps.ts](https://github.com/bdecrem/hilma/blob/main/src/lib/venture/phone-deps.ts)).
If the local server does not answer, the app says so; it never falls back to the paid voice.

---

## 8. The server: the minimum for each option

All of ours are Next.js route handlers on Vercel (`export const runtime = 'nodejs'`, a short
`maxDuration`), plus the bridge on Railway.

| Option | The server must | Our files |
|---|---|---|
| Dictation | nothing | - |
| Voice note | sign the user in, cap the size, transcribe, store text | [note/route.ts](https://github.com/bdecrem/hilma/blob/main/src/app/api/venture/phone/note/route.ts), `leaveNote` in phone.ts, memo.ts |
| OpenAI Realtime | sign the user in, mint a client secret with instructions and tools, run tools for that user, store the transcript | f4/walk `session`, `tool`, `session/[id]` routes; `realtime.ts`; `walk.ts` |
| ElevenLabs + your LLM | sign the user in, mint a conversation token, store the prompt by session id, answer turns from the bridge (check its secret), store the transcript | [f2/eleven/session](https://github.com/bdecrem/hilma/blob/main/src/app/api/f2/eleven/session/route.ts), [f2/eleven/turn](https://github.com/bdecrem/hilma/blob/main/src/app/api/f2/eleven/turn/route.ts), `eleven.ts`, plus the bridge |
| Local voice | sign the user in, hand out the local server's address and a short-lived token, answer turns | [venture/phone/meeting](https://github.com/bdecrem/hilma/blob/main/src/app/api/venture/phone/meeting/route.ts), [meeting/[id]/reply](https://github.com/bdecrem/hilma/blob/main/src/app/api/venture/phone/meeting/%5Bid%5D/reply/route.ts) |

Rules our code follows:

- Keys live in server env vars only: `OPENAI_API_KEY`, `ELEVENLABS_API_KEY`, `ANTHROPIC_API_KEY`,
  `DODO_BRIDGE_SECRET`, `KIT_VOICE_SECRET`. The app gets a token that expires.
- Sign the user in on every route (Dodo and Peri: a session cookie; Ola: a Bearer app token). Derive the
  user on the server, never from what the model or the phone sends.
- The turn route is called by the bridge, not the phone, so it checks the bridge's secret with a
  constant-time compare (`timingSafeEqual`).
- Stream the LLM's reply as plain text with `cache-control: no-store` so the voice can start on the first
  sentence.
- Create API clients lazily inside the handler, not at module top level; Next.js imports route modules
  at build time when env vars are missing.

---

## 9. Testing on a real phone, and what cost us time

Checklist, on a device:

1. First launch: the mic prompt shows your usage string. Deny it once and check the Settings path.
2. Talk on the loudspeaker: the agent does not hear itself.
3. Interrupt the agent mid-sentence: it stops within about a second, and the transcript keeps only what
   it said.
4. Pause mid-sentence for a second: the agent does not jump in.
5. Speak for two minutes straight: the session survives, and the reply still comes.
6. Lock the screen mid-call: audio continues (needs `UIBackgroundModes: audio`).
7. AirPods in and out mid-call: audio follows; on your own engine, it restarts.
8. Get a phone call mid-session: your app ends or pauses plainly.
9. End a call, then record a note or start a second call at once: both work (the -3001 check).
10. Toggle mute and speaker. Bad network: the app says so, reconnects once, and ends plainly.
11. Check the server has the transcript.

Mistakes that cost us time:

- Calling a passing build "done". Voice bugs show up only when a person talks to it on a phone.
- The simulator mic is silent. Use a device, or send text in place of speech for protocol checks.
- LiveKit's engine left warm after an ElevenLabs call broke the next audio user (-3001).
- The cascade timeout and the idle-WebSocket drop both killed long answers on the ElevenLabs path.
- Duplicate turns from the engine were answered twice until the server de-duplicated them.
- A tool-call event arrives under two event types; without de-dupe it runs twice.
- A hold-to-talk release cut off the last word. Dodo keeps the mic open 300 ms after release.
- A dictation engine reused across a category change kept a stale input format. Make a new one.
- The first `AVSpeechSynthesizer.speak` stalls; warm it up.
- Room noise and the Mac's speakers kept interrupting simulator sessions; Dodo's simulator drill uses
  hold-to-talk for that reason.

---

## 10. Index of sample files

| File | What it shows |
|---|---|
| [apps/tokensurfers/TokenSurfers/Agent/VoiceInput.swift](https://github.com/bdecrem/hilma/blob/main/apps/tokensurfers/TokenSurfers/Agent/VoiceInput.swift) | Hold-to-talk dictation, on-device `SFSpeechRecognizer`, both permissions |
| [apps/tokensurfers/TokenSurfers/Game/SurfAudio.swift](https://github.com/bdecrem/hilma/blob/main/apps/tokensurfers/TokenSurfers/Game/SurfAudio.swift) | Switching the session between game music and recording |
| [apps/activist-ai/apple/iOS/Kit/KitNoteRecorder.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/iOS/Kit/KitNoteRecorder.swift) | Voice note: `AVAudioRecorder`, meter, limit, interruption |
| [apps/activist-ai/apple/iOS/Kit/KitViews.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/iOS/Kit/KitViews.swift) | Meeting and note screens, permission handling, idle timer |
| [apps/activist-ai/apple/OlaKit/Sources/OlaKit/KitAPI.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/OlaKit/Sources/OlaKit/KitAPI.swift) | Client for the meeting and note routes, multipart upload, streamed reply |
| [apps/activist-ai/apple/OlaKit/Sources/OlaKit/KitMeeting.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/OlaKit/Sources/OlaKit/KitMeeting.swift) | A testable meeting state machine behind a transport protocol |
| [apps/activist-ai/apple/iOS/Kit/ElevenKitTransport.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/iOS/Kit/ElevenKitTransport.swift) | ElevenLabs SDK in 175 lines: callbacks, state, meter, clean close |
| [apps/activist-ai/apple/iOS/Kit/LocalKitTransport.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/iOS/Kit/LocalKitTransport.swift) | Own `AVAudioEngine`: voice processing, mic resampling, PCM playback, barge-in |
| [apps/activist-ai/apple/OlaKit/Sources/OlaKit/KitLocalVoice.swift](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/OlaKit/Sources/OlaKit/KitLocalVoice.swift) | HTTP client for the local voice server |
| [apps/activist-ai/apple/project.yml](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/project.yml) | ElevenLabs + LiveKit packages, mic key, background audio |
| [apps/activist-ai/apple/README.md](https://github.com/bdecrem/hilma/blob/main/apps/activist-ai/apple/README.md) | Section "Kit: voice meetings and notes" |
| [apps/peri/Peri/WalkClient.swift](https://github.com/bdecrem/hilma/blob/main/apps/peri/Peri/WalkClient.swift) | OpenAI Realtime over WebRTC with tools |
| [apps/peri/project.yml](https://github.com/bdecrem/hilma/blob/main/apps/peri/project.yml) | stasel/WebRTC package, plist keys |
| [apps/loci/Loci/VoiceClient.swift](https://github.com/bdecrem/hilma/blob/main/apps/loci/Loci/VoiceClient.swift) | The same engine embedded in another app |
| [apps/feynd/Feynd/LiveVoiceClient.swift](https://github.com/bdecrem/hilma/blob/main/apps/feynd/Feynd/LiveVoiceClient.swift) | GPT-Live over WebRTC: SDP via our server, hold-to-talk, route logging, stats |
| [apps/feynd/Feynd/ElevenVoiceClient.swift](https://github.com/bdecrem/hilma/blob/main/apps/feynd/Feynd/ElevenVoiceClient.swift) | ElevenLabs + Claude in Dodo: hold-to-talk, corrections, transcript, engine release |
| [apps/dolly/Dolly/ElevenVoiceClient.swift](https://github.com/bdecrem/hilma/blob/main/apps/dolly/Dolly/ElevenVoiceClient.swift) | The same client ported to another app |
| [apps/feynd/Feynd/AudioSummaryPlayer.swift](https://github.com/bdecrem/hilma/blob/main/apps/feynd/Feynd/AudioSummaryPlayer.swift) | Background playback, Now Playing, remote commands, interruptions |
| [apps/feynd/CLAUDE.md](https://github.com/bdecrem/hilma/blob/main/apps/feynd/CLAUDE.md) | Simulator voice drills, device notes |
| [apps/dodo-voice-bridge/server.mjs](https://github.com/bdecrem/hilma/blob/main/apps/dodo-voice-bridge/server.mjs) | The WebSocket bridge ElevenLabs connects to |
| [apps/dodo-voice-bridge/engines.mjs](https://github.com/bdecrem/hilma/blob/main/apps/dodo-voice-bridge/engines.mjs) | Speech Engine config: voice, turn-taking, timeouts, header forwarding |
| [apps/dodo-voice-bridge/README.md](https://github.com/bdecrem/hilma/blob/main/apps/dodo-voice-bridge/README.md) | Running and deploying the bridge |
| [apps/venture/voice-local/server.py](https://github.com/bdecrem/hilma/blob/main/apps/venture/voice-local/server.py) | Local voice server: VAD, speech-to-text, TTS over HTTP |
| [src/lib/f2/realtime.ts](https://github.com/bdecrem/hilma/blob/main/src/lib/f2/realtime.ts) | Minting an OpenAI Realtime client secret |
| [src/lib/f4/walk.ts](https://github.com/bdecrem/hilma/blob/main/src/lib/f4/walk.ts) | Realtime instructions and tool definitions |
| [src/app/api/f4/walk/session/route.ts](https://github.com/bdecrem/hilma/blob/main/src/app/api/f4/walk/session/route.ts) | Realtime session route |
| [src/app/api/f4/walk/tool/route.ts](https://github.com/bdecrem/hilma/blob/main/src/app/api/f4/walk/tool/route.ts) | Realtime tool route |
| [src/lib/f2/eleven.ts](https://github.com/bdecrem/hilma/blob/main/src/lib/f2/eleven.ts) | ElevenLabs token mint and turn logic |
| [src/app/api/f2/eleven/session/route.ts](https://github.com/bdecrem/hilma/blob/main/src/app/api/f2/eleven/session/route.ts) | ElevenLabs session route |
| [src/app/api/f2/eleven/turn/route.ts](https://github.com/bdecrem/hilma/blob/main/src/app/api/f2/eleven/turn/route.ts) | Turn route the bridge calls |
| [src/lib/venture/phone.ts](https://github.com/bdecrem/hilma/blob/main/src/lib/venture/phone.ts) | Kit's server: start limits, echo and duplicate-turn handling, notes |
| [src/lib/f2/CLAUDE.md](https://github.com/bdecrem/hilma/blob/main/src/lib/f2/CLAUDE.md) | Notes on both Dodo voice engines |
| [docs/f2-realtime-api-reference.md](https://github.com/bdecrem/hilma/blob/main/docs/f2-realtime-api-reference.md) | Realtime protocol notes and failure modes |
| [docs/f2-eleven-voice-reference.md](https://github.com/bdecrem/hilma/blob/main/docs/f2-eleven-voice-reference.md) | ElevenLabs + Claude reference, measured latencies |
| [docs/f2-eleven-voice-setup.md](https://github.com/bdecrem/hilma/blob/main/docs/f2-eleven-voice-setup.md) | Setup and a "when it breaks" table |

## Upstream docs

- stasel/WebRTC (Swift package): https://github.com/stasel/WebRTC
- ElevenLabs Swift SDK: https://github.com/elevenlabs/elevenlabs-swift-sdk
- LiveKit Swift SDK: https://github.com/livekit/client-sdk-swift
- ElevenLabs Speech Engine quickstart: https://elevenlabs.io/docs/eleven-api/guides/cookbooks/speech-engine
- ElevenLabs Speech Engine upstream protocol (what the bridge speaks): https://elevenlabs.io/docs/api-reference/speech-engine/speech-engine-upstream
- OpenAI Realtime over WebRTC: https://developers.openai.com/api/docs/guides/realtime-webrtc
- OpenAI Realtime client secrets: https://developers.openai.com/api/reference/resources/realtime/subresources/client_secrets
- Apple AVAudioSession: https://developer.apple.com/documentation/avfaudio/avaudiosession
- Apple Speech framework: https://developer.apple.com/documentation/speech
