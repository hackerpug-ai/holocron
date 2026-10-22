import AppKit
import Foundation

let args = CommandLine.arguments
guard args.count == 3 else {
    fputs("usage: render-log.swift INPUT OUTPUT.png\n", stderr)
    exit(2)
}
let raw = (try? String(contentsOfFile: args[1], encoding: .utf8)) ?? ""
let lines = raw.split(separator: "\n", omittingEmptySubsequences: false).suffix(70)
let text = lines.joined(separator: "\n")
let width: CGFloat = 1400
let height: CGFloat = 900
let image = NSImage(size: NSSize(width: width, height: height))
image.lockFocus()
NSColor.white.setFill()
NSBezierPath.fill(NSRect(x: 0, y: 0, width: width, height: height))
let paragraph = NSMutableParagraphStyle()
paragraph.lineBreakMode = .byCharWrapping
let attrs: [NSAttributedString.Key: Any] = [
    .font: NSFont.monospacedSystemFont(ofSize: 11, weight: .regular),
    .foregroundColor: NSColor.black,
    .paragraphStyle: paragraph,
]
NSString(string: text).draw(
    in: NSRect(x: 16, y: 16, width: width - 32, height: height - 32),
    withAttributes: attrs
)
image.unlockFocus()
guard let tiff = image.tiffRepresentation,
      let rep = NSBitmapImageRep(data: tiff),
      let png = rep.representation(using: .png, properties: [:]) else {
    fputs("render failed\n", stderr)
    exit(1)
}
try png.write(to: URL(fileURLWithPath: args[2]))
