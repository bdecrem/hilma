// The Mac's icons from the 1024 px square: macOS does not round an icon itself, so the square
// is drawn into Apple's shape (824 of 1024, corner radius 185) and scaled to each size.
//   swift branding/macicon.swift <icon-1024.png> <appiconset dir>
import AppKit

let args = CommandLine.arguments
let source = NSImage(contentsOfFile: args[1])!
let dir = args[2]
func render(_ px: Int) -> Data {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4,
                               hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let s = CGFloat(px) / 1024
    let box = NSRect(x: 100 * s, y: 100 * s, width: 824 * s, height: 824 * s)
    NSBezierPath(roundedRect: box, xRadius: 185 * s, yRadius: 185 * s).addClip()
    NSGraphicsContext.current?.imageInterpolation = .high
    source.draw(in: box, from: .zero, operation: .copy, fraction: 1)
    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])!
}
for (name, px) in [("mac-16@1x", 16), ("mac-16@2x", 32), ("mac-32@1x", 32), ("mac-32@2x", 64), ("mac-128@1x", 128), ("mac-128@2x", 256),
                   ("mac-256@1x", 256), ("mac-256@2x", 512), ("mac-512@1x", 512), ("mac-512@2x", 1024)] {
    try! render(px).write(to: URL(fileURLWithPath: "\(dir)/\(name).png"))
}
print("wrote the Mac sizes")
