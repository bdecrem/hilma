import OlaKit
import SwiftUI
import VisionKit

/// Pairing with the Mac app (the local runtime): the phone then shows what the Mac app shows, through
/// the Mac, and holds only the pairing secret. The cloud needs no Mac (MachineSignIn).
struct PairScreen: View {
  var store: OlaStore
  /// "Sign in to the Ola machine instead", on the first screen.
  var other: (() -> Void)? = nil
  var onDone: () -> Void = {}
  @State private var typed = ""
  @State private var scanning = false
  @State private var busy = false
  @State private var problem: String?

  var body: some View {
    Form {
      Section {
        if DataScannerViewController.isSupported {
          Button { scanning = true } label: { Label("Scan the Code", systemImage: "qrcode.viewfinder") }
        }
        TextField("imac-m1.tail1234.ts.net:4330  ABCD-EFGH-\u{2026}", text: $typed, axis: .vertical)
          .font(.body.monospaced()).lineLimit(2...4)
          .textInputAutocapitalization(.characters).autocorrectionDisabled()
      } header: {
        // The one thing to do first, on the Mac.
        Text("In Ola on your Mac: Settings, Phone, Pair a Phone").textCase(nil)
      }
      .listRowBackground(Ola.field)
      Section {
        Button { pair(typed) } label: {
          HStack { Spacer(); if busy { ProgressView().tint(Ola.onAction) } else { Text("Pair").font(.body.weight(.semibold)) }; Spacer() }
            .frame(minHeight: 50)
        }
        .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).tint(Ola.action)
        .disabled(typed.isEmpty || busy)
        .accessibilityLabel("Pair")
        .listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
        if let problem { Text(problem).foregroundStyle(Ola.vermilionText).listRowBackground(Color.clear).listRowInsets(EdgeInsets(top: Space.s, leading: Space.xs, bottom: 0, trailing: Space.xs)) }
        if let other {
          Button("Sign in to Ola instead", action: other).font(.footnote).frame(maxWidth: .infinity).listRowBackground(Color.clear)
        }
      }
    }
    .scrollContentBackground(.hidden)
    .background(Ola.paper)
    .navigationTitle("Pair with a Mac")
    .navigationBarTitleDisplayMode(.large)
    .scrollDismissesKeyboard(.interactively)
    .sheet(isPresented: $scanning) {
      QRScanner { text in
        scanning = false
        pair(text)
      }
      .ignoresSafeArea()
    }
  }

  func pair(_ text: String) {
    guard let code = PairingCode.parse(text) else {
      problem = "That is not a pairing code. It starts with the Mac's name, like imac-m1.tail1234.ts.net."
      return
    }
    busy = true
    problem = nil
    Task {
      do {
        try await store.connect(code.config)
        PhoneWhereState.shared.paired()
        onDone()
      } catch OlaError.unauthorized {
        problem = "Your Mac did not accept this code. Pair again on the Mac."
      } catch {
        problem = "Your Mac isn\u{2019}t reachable. Ola must be open on the Mac with Let my phone connect on, and Tailscale on here, signed in to the Mac\u{2019}s account."
      }
      busy = false
    }
  }
}

/// The camera, looking for a QR code.
struct QRScanner: UIViewControllerRepresentable {
  var found: (String) -> Void

  func makeUIViewController(context: Context) -> DataScannerViewController {
    let vc = DataScannerViewController(recognizedDataTypes: [.barcode(symbologies: [.qr])], qualityLevel: .balanced, isHighlightingEnabled: true)
    vc.delegate = context.coordinator
    try? vc.startScanning()
    return vc
  }

  func updateUIViewController(_ vc: DataScannerViewController, context: Context) {}
  func makeCoordinator() -> Coordinator { Coordinator(found: found) }

  final class Coordinator: NSObject, DataScannerViewControllerDelegate {
    let found: (String) -> Void
    var done = false
    init(found: @escaping (String) -> Void) { self.found = found }
    func dataScanner(_ s: DataScannerViewController, didAdd items: [RecognizedItem], allItems: [RecognizedItem]) {
      for case .barcode(let b) in items {
        if let text = b.payloadStringValue, !done, PairingCode.parse(text) != nil {
          done = true
          s.stopScanning()
          found(text)
        }
      }
    }
  }
}
