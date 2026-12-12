import Foundation

/// The lesson path the Lessons tab draws: the numbered list of the year's first three months
/// (`Content/path.json`, written by `scripts/path.py` from the curriculum). A row with a `code`
/// has a lesson file behind it (`lesson-<code>.json`); a row without one is not written yet.
struct LessonPath: Decodable {
    struct Row: Decodable, Identifiable {
        let n: String
        let title: String
        let days: String
        let line: String
        let code: String?
        var id: String { n }

        /// "7-8" reads "7–8".
        var number: String { n.replacingOccurrences(of: "-", with: "–") }

        var entry: LessonEntry {
            LessonEntry(kind: .lesson, code: code ?? "W\(n)", title: title, meta: line, after: nil, playable: code != nil)
        }
    }

    let title: String
    let months: String
    /// The warm-up's lesson code.
    let warmup: String
    let lessons: [Row]

    static let bundled: LessonPath = {
        guard let url = Bundle.main.url(forResource: "path", withExtension: "json") else { fatalError("path.json is not in the bundle") }
        do {
            return try JSONDecoder().decode(LessonPath.self, from: Data(contentsOf: url))
        } catch {
            fatalError("path.json: \(error)")
        }
    }()
}

extension AppModel {
    /// A lesson of the path is finished: every part done and every song of it mastered.
    func finished(_ row: LessonPath.Row) -> Bool {
        guard let code = row.code else { return false }
        let p = moduleProgress(module(code))
        return p.done >= p.count
    }

    /// The lesson to play tonight: the first on the path that is written and not finished.
    var tonight: LessonPath.Row? {
        LessonPath.bundled.lessons.first { $0.code != nil && !finished($0) }
    }

    /// Straight into what comes next in a lesson: its song when one is open, else its next part,
    /// else its list.
    func play(_ row: LessonPath.Row) {
        guard let code = row.code else { return }
        let content = module(code)
        let done = lessonsDone(content)
        let songs = content.songGoals
        if let i = nextSong(content), done >= content.lessons.count || songs[i].after <= done {
            startModuleSong(code)
        } else if done < content.lessons.count {
            start(module: code, lesson: done + 1)
        } else {
            openModule(code)
        }
    }
}
