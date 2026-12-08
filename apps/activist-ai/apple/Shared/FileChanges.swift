import OlaKit
import SwiftUI

/// Above the files list after Add files or Delete, as on the website's files view: the file on its
/// way with how much has arrived, what arrived, what the app server did with it, and why a file was
/// not sent or not deleted, in its own words. Nothing when nothing has happened.
struct FilesActivity: View {
  var store: OlaStore

  var body: some View {
    VStack(alignment: .leading, spacing: Space.xs) {
      if let u = store.uploading {
        Text(CloudFiles.sending(u.name)).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink2).lineLimit(2)
        if CloudFiles.goesInPieces(name: u.name, size: u.total) {
          ProgressView(value: Double(min(u.sent, u.total)), total: Double(max(u.total, 1))).tint(Ola.blue)
          Text("\(CloudFiles.bytes(u.sent)) of \(CloudFiles.bytes(u.total)) \u{00B7} \(u.total > 0 ? u.sent * 100 / u.total : 100)%")
            .font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink3).monospacedDigit()
        } else {
          ProgressView().controlSize(.small)
        }
      } else if let s = store.filesStatus {
        Text(s).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink2).fixedSize(horizontal: false, vertical: true)
      }
      ForEach(store.uploadNotes, id: \.self) { n in
        Text(n).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink2).fixedSize(horizontal: false, vertical: true)
      }
      if let p = store.filesProblem {
        Label(p, systemImage: "exclamationmark.circle").font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.vermilionText).fixedSize(horizontal: false, vertical: true)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  /// Whether there is anything to show (the lists leave the room out otherwise).
  static func shown(_ store: OlaStore) -> Bool {
    store.uploading != nil || store.filesStatus != nil || !store.uploadNotes.isEmpty || store.filesProblem != nil
  }
}
