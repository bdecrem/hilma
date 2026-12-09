import XCTest
@testable import OlaKit

/// Ola's skills as "/" words: the Mac's "+" menu and the "/" list (apple/README.md, "The + in the box").
final class SkillCommandsTests: XCTestCase {
  func testSkillData() {
    XCTAssertEqual(SkillCommand.allCases.map(\.rawValue), ["design", "app", "sound", "chart", "excel", "report", "quotes", "publish"])
    XCTAssertEqual(SkillCommand.allCases.map(\.skill), ["designer", "app-designer", "sound", "chart", "workbook", "report", "batch-quotes", "publish"])
    XCTAssertEqual(SkillCommand.allCases.map(\.label), ["Design a page", "Design app screens", "Sound", "Chart", "Excel file", "Report", "Quotes from many documents", "Publish"])
  }

  func testParseAndSentence() {
    XCTAssertEqual(SkillCommand.parse("/design make a page for our block party")?.skill, .design)
    XCTAssertEqual(SkillCommand.parse("/design make a page for our block party")?.rest, "make a page for our block party")
    XCTAssertEqual(SkillCommand.expand("/design make a page for our block party"), "Use Ola's designer skill. make a page for our block party")
    XCTAssertEqual(SkillCommand.expand("/App\nthree screens"), "Use Ola's app-designer skill. three screens")
    XCTAssertEqual(SkillCommand.expand("/excel the budget"), "Use Ola's workbook skill. the budget")
    // No "/search" or "/ai" (Bart, Dec 9): sent as typed.
    XCTAssertEqual(SkillCommand.expand("/search rent control laws in Oakland"), "/search rent control laws in Oakland")
    XCTAssertEqual(SkillCommand.expand("/ai a summarize page"), "/ai a summarize page")
    // Alone: nothing to send.
    XCTAssertEqual(SkillCommand.parse("/design")?.rest, "")
    XCTAssertNil(SkillCommand.design.request(""))
    XCTAssertEqual(SkillCommand.expand("/design"), "/design")
    // Not a skill: as it was.
    XCTAssertNil(SkillCommand.parse("/claude x"))
    XCTAssertNil(SkillCommand.parse("/designer x"))
    XCTAssertNil(SkillCommand.parse("please /design x"))
    XCTAssertEqual(SkillCommand.expand("/claude x"), "/claude x")
    // SlashCommand itself is unchanged.
    XCTAssertEqual(SlashCommand.parse("/design x"), .unknown("design"))
  }

  func testMatches() {
    // The commands first, then the skills.
    XCTAssertEqual(SlashItem.matches("/"), SlashCommand.matches("/").map { .command($0) } + SkillCommand.allCases.map { .skill($0) })
    XCTAssertEqual(SlashItem.matches("/cl"), [.command(.claude)])
    XCTAssertEqual(SlashItem.matches("/c"), [.command(.claude), .skill(.chart)])
    XCTAssertEqual(SlashItem.matches("/d", picks: true), [.command(.deepseek), .skill(.design)])
    XCTAssertEqual(SlashItem.matches("/design x"), [])
    XCTAssertEqual(SlashItem.skill(.design).summary, "Design a page")
  }

  func testPutInDraft() {
    XCTAssertEqual(SkillCommand.design.put(in: ""), "/design ")
    XCTAssertEqual(SkillCommand.design.put(in: "a page for the block party"), "/design a page for the block party")
    XCTAssertEqual(SkillCommand.design.put(in: "/claude a page"), "/design a page")
    XCTAssertEqual(SkillCommand.sound.put(in: "/design a page"), "/sound a page")
    XCTAssertEqual(SkillCommand.chart.put(in: "/de"), "/chart ")
    XCTAssertEqual(SkillCommand.chart.put(in: "/design\nline two"), "/chart \nline two")
  }

  /// The "+" menu's rows as the Mac app builds them (ConversationViews.swift, Composer.plus).
  func testPlusMenuRows() {
    var rows: [String] = []
    rows += SkillCommand.allCases.map { "\($0.label)  /\($0.rawValue)" }
    rows.append("---")
    rows += SlashCommand.matches("/", picks: true).map { "\($0.summary)  /\($0.rawValue)" }
    print("+ menu (Mac, picks on):\n" + rows.joined(separator: "\n"))
    XCTAssertEqual(rows.count, 8 + 1 + SlashCommand.allCases.count)
  }
}
