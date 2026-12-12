import UIKit
import WebKit
import SafariServices

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        let win = UIWindow(frame: UIScreen.main.bounds)
        win.rootViewController = XBrowserViewController()
        win.makeKeyAndVisible()
        self.window = win
        return true
    }
}

@MainActor
final class XBrowserViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply {
    private var webView: WKWebView!
    private var progressView: UIProgressView!
    private var statusCard: UIView!
    private var statusLabel: UILabel!
    private var retryButton: UIButton!
    private var spinner: UIActivityIndicatorView!
    private var progressObs: NSKeyValueObservation?
    private var hasLoadedOnce = false
    private var blankRecoveryCount = 0
    private var healthTimer: Timer?

    private static let extWorld = WKContentWorld.world(name: "FlipForXIsolated")

    private static let allowedApiHosts: Set<String> = [
        "api.deepseek.com",
        "translate.googleapis.com",
        "api.openai.com",
        "api.anthropic.com",
        "generativelanguage.googleapis.com"
    ]

    private var isDarkTheme = false

    override var preferredStatusBarStyle: UIStatusBarStyle {
        isDarkTheme ? .lightContent : .darkContent
    }

    private func applyPageTheme(r: CGFloat, g: CGFloat, b: CGFloat, dark: Bool) {
        let color = UIColor(red: r / 255.0, green: g / 255.0, blue: b / 255.0, alpha: 1.0)
        isDarkTheme = dark
        overrideUserInterfaceStyle = dark ? .dark : .light
        view.backgroundColor = color
        webView?.backgroundColor = color
        webView?.scrollView.backgroundColor = color
        setNeedsStatusBarAppearanceUpdate()
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .white
        overrideUserInterfaceStyle = .light

        let ucc = WKUserContentController()
        ucc.addScriptMessageHandler(self, contentWorld: Self.extWorld, name: "xbtHttp")
        
        if let url = Bundle.main.url(forResource: "xbt_script", withExtension: "js"),
           let js = try? String(contentsOf: url, encoding: .utf8) {
            let script = WKUserScript(
                source: js,
                injectionTime: .atDocumentEnd,
                forMainFrameOnly: true,
                in: Self.extWorld
            )
            ucc.addUserScript(script)
        }

        let osVer = ProcessInfo.processInfo.operatingSystemVersion
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default()
        cfg.userContentController = ucc
        cfg.applicationNameForUserAgent = "Version/\(osVer.majorVersion).\(osVer.minorVersion) Mobile/15E148 Safari/604.1"
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.preferences.javaScriptCanOpenWindowsAutomatically = true

        webView = WKWebView(frame: .zero, configuration: cfg)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.backgroundColor = .white
        webView.scrollView.backgroundColor = .white

        let rc = UIRefreshControl()
        rc.addTarget(self, action: #selector(handleRefresh(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = rc

        progressView = UIProgressView(progressViewStyle: .bar)
        progressView.translatesAutoresizingMaskIntoConstraints = false
        progressView.progressTintColor = UIColor(red: 29/255, green: 155/255, blue: 240/255, alpha: 1)
        progressView.trackTintColor = .clear

        setupStatusCard()

        view.addSubview(webView)
        view.addSubview(progressView)
        view.addSubview(statusCard)

        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),

            progressView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            progressView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            progressView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            progressView.heightAnchor.constraint(equalToConstant: 2.5),

            statusCard.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            statusCard.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            statusCard.widthAnchor.constraint(lessThanOrEqualTo: view.widthAnchor, multiplier: 0.84)
        ])

        progressObs = webView.observe(\.estimatedProgress, options: [.new]) { [weak self] wv, _ in
            Task { @MainActor in
                guard let self else { return }
                let p = Float(wv.estimatedProgress)
                self.progressView.isHidden = p >= 1.0
                self.progressView.setProgress(p, animated: true)
            }
        }

        loadHome()

        healthTimer = Timer.scheduledTimer(withTimeInterval: 2.5, repeats: true) { [weak self] _ in
            Task { @MainActor in
                self?.checkPageHealth()
            }
        }
    }

    private func setupStatusCard() {
        statusCard = UIView()
        statusCard.translatesAutoresizingMaskIntoConstraints = false
        statusCard.backgroundColor = .secondarySystemBackground
        statusCard.layer.cornerRadius = 18

        spinner = UIActivityIndicatorView(style: .medium)
        spinner.translatesAutoresizingMaskIntoConstraints = false
        spinner.startAnimating()

        statusLabel = UILabel()
        statusLabel.translatesAutoresizingMaskIntoConstraints = false
        statusLabel.text = "正在打开 X…"
        statusLabel.font = .systemFont(ofSize: 15, weight: .medium)
        statusLabel.textColor = .label
        statusLabel.numberOfLines = 0
        statusLabel.textAlignment = .center

        retryButton = UIButton(type: .system)
        retryButton.translatesAutoresizingMaskIntoConstraints = false
        var cfg = UIButton.Configuration.filled()
        cfg.title = "重新连接"
        cfg.cornerStyle = .capsule
        cfg.baseBackgroundColor = .label
        cfg.baseForegroundColor = .systemBackground
        retryButton.configuration = cfg
        retryButton.isHidden = true
        retryButton.addTarget(self, action: #selector(loadHome), for: .touchUpInside)

        let stack = UIStackView(arrangedSubviews: [spinner, statusLabel, retryButton])
        stack.translatesAutoresizingMaskIntoConstraints = false
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 12

        statusCard.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: statusCard.topAnchor, constant: 22),
            stack.bottomAnchor.constraint(equalTo: statusCard.bottomAnchor, constant: -22),
            stack.leadingAnchor.constraint(equalTo: statusCard.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(equalTo: statusCard.trailingAnchor, constant: -24)
        ])
    }

    @objc func loadHome() {
        statusCard.isHidden = hasLoadedOnce
        spinner.startAnimating()
        spinner.isHidden = false
        retryButton.isHidden = true
        statusLabel.text = "正在连接 X…"
        var req = URLRequest(url: URL(string: "https://x.com/home")!)
        req.timeoutInterval = 20
        webView.load(req)
    }

    @objc private func handleRefresh(_ sender: UIRefreshControl) {
        if webView.url == nil || webView.url?.absoluteString == "about:blank" {
            loadHome()
        } else {
            webView.reload()
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) {
            sender.endRefreshing()
        }
    }

    // 修复 iOS WebKit 子进程因内存峰值退出后整屏变白的问题
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if webView.url != nil {
            webView.reload()
        } else {
            loadHome()
        }
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
    }

    func webView(_ webView: WKWebView, didReceiveServerRedirectForProvisionalNavigation navigation: WKNavigation!) {
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        hasLoadedOnce = true
        statusCard.isHidden = true
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        hasLoadedOnce = true
        statusCard.isHidden = true
        progressView.isHidden = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.2) { [weak self] in
            self?.checkPageHealth()
        }
    }

    private func checkPageHealth() {
        guard !webView.isLoading else { return }
        let probe = """
        (() => {
          const root = document.getElementById('react-root') || document.body;
          const articles = document.querySelectorAll('article').length;
          const inputs = document.querySelectorAll('input, textarea, [contenteditable="true"]').length;
          const buttons = document.querySelectorAll('button, [role="button"], a').length;
          const spinners = document.querySelectorAll('[role="progressbar"], svg').length;
          const textLen = ((document.body && document.body.innerText) || '').trim().length;
          const hasTwid = document.cookie.includes('twid=');
          const fab = Boolean(document.querySelector('[data-xbt="fab"]'));
          const tr = document.querySelectorAll('[data-xbt="tr"]').length;
          const errs = (window.__xbtErrs || []).slice(-5);
          return {
            host: location.host,
            path: location.pathname,
            ready: document.readyState,
            hasTwid,
            articles,
            inputs,
            buttons,
            spinners,
            textLen,
            rootChildren: root ? root.children.length : 0,
            fab,
            tr,
            errs
          };
        })()
        """
        webView.evaluateJavaScript(probe, in: nil, in: .page) { [weak self] res in
            guard let self else { return }
            if case .success(let val) = res, let dict = val as? [String: Any] {
                

                let hasTwid = (dict["hasTwid"] as? Bool) ?? false
                let host = (dict["host"] as? String) ?? ""
                let path = (dict["path"] as? String) ?? ""
                let articles = (dict["articles"] as? Int) ?? 0
                let inputs = (dict["inputs"] as? Int) ?? 0
                let buttons = (dict["buttons"] as? Int) ?? 0
                let spinners = (dict["spinners"] as? Int) ?? 0
                let textLen = (dict["textLen"] as? Int) ?? 0

                // 如果还在初始 about:blank（例如网络还在握手或刚报了断网错误），不要盲目覆盖断网提示卡
                if host.isEmpty { return }

                // 情况 A：已拿到登录态 twid，但卡在关闭后的空白 /i/flow/login 页
                if hasTwid && path.contains("/flow/login") && inputs == 0 && articles == 0 && self.blankRecoveryCount < 3 {
                    self.blankRecoveryCount += 1
                    self.loadHome()
                    return
                }

                // 情况 B：x.com 页面完全空白（无文章、无输入框、无按钮、无加载圈、无文字）
                if articles == 0 && inputs == 0 && buttons == 0 && spinners == 0 && textLen == 0 && self.blankRecoveryCount < 2 {
                    self.blankRecoveryCount += 1
                    let clearSW = """
                    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
                      navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister()));
                    }
                    """
                    self.webView.evaluateJavaScript(clearSW) { _, _ in
                        self.loadHome()
                    }
                } else if articles > 0 || inputs > 0 || textLen > 10 {
                    self.blankRecoveryCount = 0
                    self.healthTimer?.invalidate()
                    self.healthTimer = nil
                }
            }
        }
    }

    private func showLoadError(_ error: Error) {
        let nsErr = error as NSError
        if nsErr.domain == NSURLErrorDomain && nsErr.code == NSURLErrorCancelled { return }
        guard !hasLoadedOnce else { return }
        statusCard.isHidden = false
        spinner.stopAnimating()
        spinner.isHidden = true
        retryButton.isHidden = false
        statusLabel.text = "未能连上 x.com\n请先确认手机已开启网络代理（VPN），再点下方重试\n(\(error.localizedDescription))"
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        showLoadError(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        showLoadError(error)
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage,
        replyHandler: @escaping @MainActor (Any?, String?) -> Void
    ) {
        guard message.name == "xbtHttp",
              let dict = message.body as? [String: Any] else {
            replyHandler(["error": "invalid message"], nil)
            return
        }

        if (dict["type"] as? String) == "theme" {
            let r = (dict["r"] as? Double) ?? 255
            let g = (dict["g"] as? Double) ?? 255
            let b = (dict["b"] as? Double) ?? 255
            let dark = (dict["dark"] as? Bool) ?? false
            applyPageTheme(r: CGFloat(r), g: CGFloat(g), b: CGFloat(b), dark: dark)
            replyHandler(["ok": true], nil)
            return
        }

        guard let urlStr = dict["url"] as? String,
              let url = URL(string: urlStr),
              let host = url.host?.lowercased(),
              Self.allowedApiHosts.contains(host) else {
            replyHandler(["error": "invalid request"], nil)
            return
        }

        let method = (dict["method"] as? String) ?? "POST"
        let headers = (dict["headers"] as? [String: String]) ?? [:]
        let bodyStr = (dict["data"] as? String) ?? ""
        let timeoutMs = (dict["timeout"] as? Double) ?? 15000

        var req = URLRequest(url: url)
        req.httpMethod = method
        req.timeoutInterval = max(3.0, timeoutMs / 1000.0)
        for (k, v) in headers {
            req.setValue(v, forHTTPHeaderField: k)
        }
        if method.uppercased() != "GET" && !bodyStr.isEmpty {
            req.httpBody = bodyStr.data(using: .utf8)
        }

        Task {
            do {
                let (data, resp) = try await URLSession.shared.data(for: req)
                let code = (resp as? HTTPURLResponse)?.statusCode ?? 200
                let text = String(data: data, encoding: .utf8) ?? ""
                replyHandler(["status": code, "text": text], nil)
            } catch {
                replyHandler(["error": error.localizedDescription], nil)
            }
        }
    }

    private func isInternalOrAuthHost(_ host: String) -> Bool {
        let h = host.lowercased()
        return h == "x.com" || h.hasSuffix(".x.com") ||
               h == "twitter.com" || h.hasSuffix(".twitter.com") ||
               h == "t.co" ||
               h.hasSuffix("cloudflare.com") ||
               h.hasSuffix("arkoselabs.com") ||
               h.hasSuffix("funcaptcha.com") ||
               h.hasSuffix("google.com") || h.hasSuffix("apple.com")
    }

    private func bounceToHomeIfStuckOnLogin() {
        let curPath = webView.url?.path ?? ""
        if curPath.isEmpty || curPath == "/" || curPath.contains("/login") || curPath.contains("/flow/") {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { [weak self] in
                self?.loadHome()
            }
        }
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.allow)
            return
        }
        let scheme = (url.scheme ?? "").lowercased()
        // 拦截跳原生 App 的链接；若正处在登录收尾跳转，立刻回载 https://x.com/home 防止停留在空白页
        if scheme == "twitter" || scheme == "x" || scheme == "itms-apps" || scheme == "itms-appss" {
            decisionHandler(.cancel)
            bounceToHomeIfStuckOnLogin()
            return
        }
        if let host = url.host?.lowercased(),
           (host == "apps.apple.com" || host == "itunes.apple.com" || host == "x.app.link" || host.hasSuffix(".app.link")) {
            decisionHandler(.cancel)
            bounceToHomeIfStuckOnLogin()
            return
        }
        if scheme != "http" && scheme != "https" && scheme != "about" && scheme != "blob" && scheme != "data" {
            decisionHandler(.cancel)
            return
        }
        if navigationAction.navigationType == .linkActivated,
           navigationAction.targetFrame?.isMainFrame == true,
           let host = url.host,
           !isInternalOrAuthHost(host) {
            let sf = SFSafariViewController(url: url)
            present(sf, animated: true)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = navigationAction.request.url {
            let scheme = (url.scheme ?? "").lowercased()
            let host = (url.host ?? "").lowercased()
            if scheme == "twitter" || scheme == "x" || scheme == "itms-apps" || scheme == "itms-appss" ||
               host == "apps.apple.com" || host == "itunes.apple.com" || host == "x.app.link" || host.hasSuffix(".app.link") {
                bounceToHomeIfStuckOnLogin()
                return nil
            }
            if !host.isEmpty && !isInternalOrAuthHost(host) {
                let sf = SFSafariViewController(url: url)
                present(sf, animated: true)
                return nil
            }
            if navigationAction.targetFrame == nil && (host == "x.com" || host.hasSuffix(".x.com") || host == "t.co") {
                webView.load(navigationAction.request)
                return nil
            }
        }
        let popupVC = OAuthPopupViewController(configuration: configuration) { [weak self] in
            self?.loadHome()
        }
        let nav = UINavigationController(rootViewController: popupVC)
        present(nav, animated: true)
        return popupVC.popupWebView
    }
}

@MainActor
final class OAuthPopupViewController: UIViewController, WKUIDelegate, WKNavigationDelegate {
    let popupWebView: WKWebView
    private let onComplete: () -> Void

    init(configuration: WKWebViewConfiguration, onComplete: @escaping () -> Void) {
        self.popupWebView = WKWebView(frame: .zero, configuration: configuration)
        self.onComplete = onComplete
        super.init(nibName: nil, bundle: nil)
        self.popupWebView.uiDelegate = self
        self.popupWebView.navigationDelegate = self
        self.popupWebView.allowsBackForwardNavigationGestures = true
    }

    required init?(coder: NSCoder) { fatalError() }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        navigationItem.title = "登录授权"
        navigationItem.rightBarButtonItem = UIBarButtonItem(title: "关闭", style: .done, target: self, action: #selector(closeTapped))
        popupWebView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(popupWebView)
        NSLayoutConstraint.activate([
            popupWebView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            popupWebView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            popupWebView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            popupWebView.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let url = webView.url, let host = url.host?.lowercased() else { return }
        if (host == "x.com" || host == "twitter.com") && (url.path == "/home" || url.path == "/") {
            dismiss(animated: true) { [onComplete] in onComplete() }
        }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    @objc private func closeTapped() {
        dismiss(animated: true) { [onComplete] in onComplete() }
    }

    func webViewDidClose(_ webView: WKWebView) {
        dismiss(animated: true) { [onComplete] in onComplete() }
    }
}
