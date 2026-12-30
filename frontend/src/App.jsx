import { useLayoutEffect, useState } from "react";
import { Link, Route, Switch, useLocation, useRoute } from "wouter";
import { GameSessionProvider, useGameSession } from "./context/GameSessionContext.jsx";
import { LanguageProvider, useLanguage } from "./context/LanguageContext.jsx";
import DocsPage from "./pages/DocsPage.jsx";
import PlayPage from "./pages/PlayPage.jsx";
import TextbookPage from "./pages/TextbookPage.jsx";
import { getChapters } from "./pages/textbook.js";

function NotFoundPage() {
  const { t } = useLanguage();
  return (
    <main className="not-found-page" id="main-content" data-enter>
      <p className="eyebrow">{t("404", "404 · KHÔNG TÌM THẤY")}</p>
      <h1>{t("Page not found", "Trang này không tồn tại")}</h1>
      <p className="page-intro">{t("Return to the board or read the rules of Go.", "Hãy quay lại bàn cờ hoặc mở cẩm nang luật chơi.")}</p>
      <div className="not-found-actions">
        <Link className="button button--primary" href="/">{t("Back to the board", "Quay lại bàn cờ")}</Link>
        <Link className="text-link" href="/docs">{t("Read the rules", "Đọc luật chơi")}</Link>
      </div>
    </main>
  );
}

function LanguageSwitch() {
  const { language, setLanguage, t } = useLanguage();
  return (
    <div className="language-switch" role="group" aria-label={t("Language", "Ngôn ngữ")}>
      <button type="button" lang="en" aria-label="English" aria-pressed={language === "en"} onClick={() => setLanguage("en")}>EN</button>
      <button type="button" lang="vi" aria-label="Tiếng Việt" aria-pressed={language === "vi"} onClick={() => setLanguage("vi")}>VI</button>
    </div>
  );
}

function skipToGuideTopic(event) {
  const topic = document.querySelector(".guide-section");
  if (!topic) return;
  // The fragment identifies the current topic. Replacing it would open the first one.
  event.preventDefault();
  topic.focus({ preventScroll: true });
  topic.scrollIntoView({ block: "start" });
}

function AppRoutes() {
  const [location] = useLocation();
  const [isTextbook, params] = useRoute("/learn/:chapter?");
  const { language, t } = useLanguage();
  const { playerColor, playerProfile, logout, isRequestPending, isRestoring } = useGameSession();
  const chapters = getChapters(language);
  const chapterNumber = isTextbook && Number(params.chapter ?? 1);
  const chapter = isTextbook && chapters[chapterNumber - 1];
  const [textbookPath, setTextbookPath] = useState(() => {
    try {
      const saved = Number(sessionStorage.getItem("go-study-chapter"));
      if (chapters[saved - 1]) return `/learn/${saved}`;
    } catch {
      // Tab storage can be unavailable in private browsing.
    }
    return "/learn";
  });

  useLayoutEffect(() => {
    if (!chapter) return;
    setTextbookPath(location);
    try {
      sessionStorage.setItem("go-study-chapter", chapterNumber);
    } catch {
      // Navigation still remembers the chapter until reload.
    }
  }, [chapter, chapterNumber, location]);

  useLayoutEffect(() => {
    document.documentElement.lang = language;
    const siteTitle = t("Go — Play against KataGo or a friend", "Cờ Vây — chơi cùng KataGo hoặc bạn bè");
    document.title = chapter ? `${chapter.title} · ${t("An Introduction to Go", "Nhập môn cờ vây")}` : siteTitle;
    document.querySelector('meta[property="og:title"]').content = siteTitle;
    document.querySelector('meta[name="description"]').content = t(
      "Play Go against KataGo or a friend, learn the rules, and practice with interactive Go problems.",
      "Chơi cờ vây cùng KataGo hoặc bạn bè, tìm hiểu luật chơi và luyện tập với các bài tập tương tác.",
    );
    document.querySelector('meta[property="og:description"]').content = t(
      "Play Go on a 9×9 or 19×19 board. Challenge KataGo or share an invite code with a friend.",
      "Chơi cờ vây trên bàn 9×9 hoặc 19×19. Đấu cùng KataGo hay mời bạn bè bằng mã phòng.",
    );
  }, [language, t, chapter]);

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="skip-link" href="#main-content" onClick={skipToGuideTopic}>{t("Skip to main content", "Bỏ qua điều hướng")}</a>
        <div className="header-inner">
          <Link className="wordmark" href="/" aria-label={t("Go home", "Cờ Vây — trang chơi")}>
            <span className="wordmark-stone" aria-hidden="true" />
            <span>{t("GO", "CỜ VÂY")}</span>
          </Link>
          <nav className="site-nav" aria-label={t("Main navigation", "Điều hướng chính")}>
            <Link href="/" aria-current={location === "/" ? "page" : undefined}>{t("Play", "Chơi cờ")}</Link>
            <Link href="/docs" aria-current={location === "/docs" ? "page" : undefined}>{t("Rules", "Luật chơi")}</Link>
            <Link href={textbookPath} aria-current={isTextbook ? "page" : undefined}>{t("Textbook", "Giáo trình")}</Link>
          </nav>
          <div className="header-actions">
            {playerProfile && (
              <div className="account-actions">
                <span>{playerProfile.username}</span>
                <button type="button" className="text-link" onClick={logout} disabled={isRequestPending || isRestoring}>
                  {t("Sign out", "Đăng xuất")}
                </button>
              </div>
            )}
            <LanguageSwitch />
          </div>
        </div>
      </header>

      <Switch>
        <Route path="/" component={PlayPage} />
        <Route path="/docs" component={DocsPage} />
        <Route path="/learn/:chapter?" component={TextbookPage} />
        <Route component={NotFoundPage} />
      </Switch>

      <footer className="site-footer">
        <span>{t("Go", "Cờ Vây")}</span>
        <span className="footer-divider" aria-hidden="true">·</span>
        <span>{location === "/docs" ? t("Guide · Practice positions", "Cẩm nang · Thế cờ luyện tập")
          : isTextbook ? t("Practice board · Black moves first", "Bàn tập · Đen đi trước")
          : playerColor === "black"
          ? t("You play Black and move first", "Bạn cầm Đen và đi trước")
          : playerColor === "white" ? t("You play White", "Bạn cầm Trắng") : t("Black plays first", "Đen đi trước")}</span>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <GameSessionProvider>
        <AppRoutes />
      </GameSessionProvider>
    </LanguageProvider>
  );
}
