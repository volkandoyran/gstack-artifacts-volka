import XCTest
@testable import VitrinCore

/// Reklamsız doğrudan oynatma: oynatıcı sayfalarından video adreslerinin çıkarılması
/// (örnekler sitelerin gerçek yanıt biçimlerinden; adresler kısaltılmış/nötrleştirilmiş).
final class DirectPlaybackTests: XCTestCase {

    func testPornhubMediaDefinitions() {
        let html = #"""
        <script>var flashvars_1 = {"isVR":0,"mediaDefinitions":[{"group":1,"height":852,"width":480,"defaultQuality":true,"format":"hls","videoUrl":"https:\/\/ee-h.phncdn.com\/hls\/c1\/v\/480P_2000K_1.mp4\/master.m3u8?validfrom=1&validto=2&ipa=1&hdl=-1&hash=a%2Bb","quality":"480","segmentFormats":{"audio":"ts_aac","video":"mpeg2_ts"}},{"group":1,"height":0,"width":0,"defaultQuality":false,"format":"mp4","videoUrl":"https:\/\/www.pornhub.com\/video\/get_media?s=eyJr&v=6aef&e=1&t=p","quality":[],"remote":true}],"x":"[not] an array"};</script>
        """#
        let base = URL(string: "https://www.pornhub.com/embed/6aef")!
        let defs = DirectPlayback.mediaDefinitions(html: html, base: base)
        XCTAssertEqual(defs.direct.map(\.height), [480])
        XCTAssertEqual(defs.direct.first?.url.host, "ee-h.phncdn.com")
        XCTAssertEqual(defs.remote.map(\.absoluteString), ["https://www.pornhub.com/video/get_media?s=eyJr&v=6aef&e=1&t=p"])
    }

    func testRedTubeRelativeRemoteLists() {
        let html = #""mediaDefinitions":[{"format":"hls","videoUrl":"\/media\/hls?s=eyJ2","remote":true},{"format":"mp4","videoUrl":"\/media\/mp4?s=eyJ2","remote":true}],"#
        let defs = DirectPlayback.mediaDefinitions(html: html, base: URL(string: "https://embed.redtube.com/?id=309")!)
        XCTAssertTrue(defs.direct.isEmpty)
        XCTAssertEqual(defs.remote.map(\.absoluteString), ["https://embed.redtube.com/media/mp4?s=eyJ2"])
    }

    func testRemoteQualityList() {
        let json = #"[{"defaultQuality":true,"format":"mp4","quality":"480","videoUrl":"https:\/\/ev-ph.rdtcdn.com\/videos\/1\/480P_2000K_1.mp4?validfrom=1&validto=2&hash=x"},{"format":"mp4","quality":"240","videoUrl":"https:\/\/ev-ph.rdtcdn.com\/videos\/1\/240P_1000K_1.mp4?h=y"},{"format":"mp4","quality":"720","videoUrl":"http:\/\/insecure.example\/a.mp4"}]"#
        let v = DirectPlayback.normalized(DirectPlayback.remoteVariants(Data(json.utf8)))
        XCTAssertEqual(v.map(\.height), [480, 240], "şifresiz (http) adres alınmamalı")
        XCTAssertTrue(DirectPlayback.remoteVariants(Data("<html>".utf8)).isEmpty)
    }

    func testEpornerKeyAndSourcesURL() {
        XCTAssertEqual(DirectPlayback.epornerKey("6847d21d78a8d51d9cca944897497c37"), "sxmnmlxh8ffh17i57pk15z5ws7")
        XCTAssertNil(DirectPlayback.epornerKey("kısa"))
        let html = "EP.video.player.vid = '27zf5ImSu7z';\nEP.video.player.hash = '6847d21d78a8d51d9cca944897497c37';"
        let url = DirectPlayback.epornerSourcesURL(embedHTML: html)?.absoluteString ?? ""
        XCTAssertTrue(url.hasPrefix("https://www.eporner.com/xhr/video/27zf5ImSu7z?hash=sxmnmlxh8ffh17i57pk15z5ws7&"), url)
        XCTAssertNil(DirectPlayback.epornerSourcesURL(embedHTML: "<html></html>"))
    }

    func testEpornerSources() {
        let json = #"{"vid":"27zf5ImSu7z","available":true,"sources":{"mp4":{"1080p HD":{"labelShort":"1080p","src":"https://vid-s1-nl-cdn.eporner.com/v5/a/1_1.1.1.1_1/1-1080p.mp4","type":"video/mp4"},"720p HD":{"labelShort":"720p","src":"https://vid-s1-nl-cdn.eporner.com/v5/a/1-720p.mp4","type":"video/mp4","default":true},"240p":{"labelShort":"240p","src":"https://vid-s1-nl-cdn.eporner.com/v5/a/1-240p.mp4"}}},"vast":{"active":false}}"#
        XCTAssertEqual(DirectPlayback.epornerVariants(Data(json.utf8)).map(\.height), [1080, 720, 240])
        XCTAssertTrue(DirectPlayback.epornerVariants(Data(#"{"available":false}"#.utf8)).isEmpty)
    }

    func testNormalizedKeepsAutoFirstAndDropsDuplicates() {
        let u = URL(string: "https://a.example/x")!
        let v = DirectPlayback.normalized([StreamVariant(height: 480, url: u), StreamVariant(height: 0, url: u),
                                           StreamVariant(height: 1080, url: u), StreamVariant(height: 480, url: u)])
        XCTAssertEqual(v.map(\.height), [0, 1080, 480])
    }
}
