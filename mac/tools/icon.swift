// Draws Halftime's app icon (1024 px): the pill with the mint dot from site/icon-512.png, on paper, on the Mac's icon
// grid. Run by build.sh: swift tools/icon.swift <out.png>
import AppKit

let out = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "icon.png"
let S: CGFloat = 1024
let img = NSImage(size: NSSize(width: S, height: S), flipped: true) { _ in
    let ctx = NSGraphicsContext.current!.cgContext
    // macOS icon grid: an 824 px body, centred, with a soft shadow below
    let body = NSRect(x: 100, y: 92, width: 824, height: 824)
    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: 10), blur: 28, color: NSColor(white: 0, alpha: 0.22).cgColor)
    let squircle = NSBezierPath(roundedRect: body, xRadius: 185, yRadius: 185)
    NSColor(srgbRed: 0xF4 / 255, green: 0xF3 / 255, blue: 0xEF / 255, alpha: 1).setFill()
    squircle.fill()
    ctx.restoreGState()
    // the mark, in the proportions of site/favicon.svg (64-unit grid: pill 48 × 20 at y 22, dot r 4.5 at x 19)
    let u = body.width / 64
    let pill = NSRect(x: body.minX + 8 * u, y: body.minY + 22 * u, width: 48 * u, height: 20 * u)
    NSColor(srgbRed: 0x0A / 255, green: 0x0A / 255, blue: 0x0A / 255, alpha: 1).setFill()
    NSBezierPath(roundedRect: pill, xRadius: 10 * u, yRadius: 10 * u).fill()
    NSColor(srgbRed: 0x8E / 255, green: 0xD6 / 255, blue: 0xBC / 255, alpha: 1).setFill()
    NSBezierPath(ovalIn: NSRect(x: body.minX + 14.5 * u, y: body.minY + 27.5 * u, width: 9 * u, height: 9 * u)).fill()
    return true
}
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 1024, pixelsHigh: 1024, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
img.draw(in: NSRect(x: 0, y: 0, width: 1024, height: 1024))
NSGraphicsContext.restoreGraphicsState()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: out))
