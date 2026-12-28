// Render the static, local examples in a nonpersistent off-screen WebKit view.
import AppKit
import WebKit

@MainActor
final class Renderer: NSObject, WKNavigationDelegate {
    let view: WKWebView
    let target: URL
    var inputs: [String]
    init(_ directory: URL, _ files: [String]) {
        target = directory
        inputs = files
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.defaultWebpagePreferences.allowsContentJavaScript = false
        view = WKWebView(frame: CGRect(x:0, y:0, width:1200, height:750), configuration:config)
        super.init()
        view.navigationDelegate = self
    }
    func next() {
        guard let path = inputs.first else { exit(0) }
        view.loadHTMLString(try! String(contentsOfFile:path,encoding:.utf8),baseURL:nil)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let name = URL(fileURLWithPath: inputs.removeFirst()).deletingPathExtension().lastPathComponent
        let config = WKSnapshotConfiguration()
        config.snapshotWidth = 1200
        webView.takeSnapshot(with:config) { image, error in
            guard let tiff = image?.tiffRepresentation,
                 let png = NSBitmapImageRep(data:tiff)?.representation(using:.png,properties:[:])
                 else { fatalError("Snapshot failed: \(String(describing: error))") }
            try! png.write(to:self.target.appendingPathComponent(name+".png"))
            self.next()
        }
    }
}
MainActor.assumeIsolated {
_ = NSApplication.shared
let renderer = Renderer(URL(fileURLWithPath: CommandLine.arguments[1]),Array(CommandLine.arguments.dropFirst(2)))
renderer.next()
RunLoop.main.run()
}
