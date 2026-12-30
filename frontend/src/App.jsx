import { useLayoutEffect } from "react";
import { Link, Route, Switch, useLocation } from "wouter";
import { GameSessionProvider, useGameSession } from "./context/GameSessionContext.jsx";
import { LanguageProvider, useLanguage } from "./context/LanguageContext.jsx";
import DocsPage from "./pages/DocsPage.jsx";
import PlayPage from "./pages/PlayPage.jsx";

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

function AppRoutes() {
  const [location] = useLocation();
  const { language, t } = useLanguage();
  const { gameState, playerProfile, logout, isRequestPending, isRestoring } = useGameSession();
  const playerColor = gameState?.opponentType === "HUMAN" && playerProfile
    ? gameState.blackPlayerId === playerProfile.id ? "black" : gameState.whitePlayerId === playerProfile.id ? "white" : null
    : gameState ? "black" : null;

  useLayoutEffect(() => {
    document.documentElement.lang = language;
    const siteTitle = t("Go — Play against KataGo or a friend", "Cờ Vây — chơi cùng KataGo hoặc bạn bè");
    document.title = siteTitle;
    document.querySelector('meta[property="og:title"]').content = siteTitle;
    document.querySelector('meta[name="description"]').content = t(
      "Play Go against KataGo or a friend, learn the rules, and practice with interactive Go problems.",
      "Chơi cờ vây cùng KataGo hoặc bạn bè, tìm hiểu luật chơi và luyện tập với các bài tập tương tác.",
    );
    document.querySelector('meta[property="og:description"]').content = t(
      "Play Go on a 9×9 or 19×19 board. Challenge KataGo or share an invite code with a friend.",
      "Chơi cờ vây trên bàn 9×9 hoặc 19×19. Đấu cùng KataGo hay mời bạn bè bằng mã phòng.",
    );
  }, [language, t]);

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="skip-link" href="#main-content">{t("Skip to main content", "Bỏ qua điều hướng")}</a>
        <div className="header-inner">
          <Link className="wordmark" href="/" aria-label={t("Go home", "Cờ Vây — trang chơi")}>
            <span className="wordmark-stone" aria-hidden="true" />
            <span>{t("GO", "CỜ VÂY")}</span>
          </Link>
          <nav className="site-nav" aria-label={t("Main navigation", "Điều hướng chính")}>
            <Link href="/" aria-current={location === "/" ? "page" : undefined}>{t("Play", "Chơi cờ")}</Link>
            <Link href="/docs" aria-current={location === "/docs" ? "page" : undefined}>{t("Rules", "Luật chơi")}</Link>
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
        <Route component={NotFoundPage} />
      </Switch>

      <footer className="site-footer">
        <span>{t("Go", "Cờ Vây")}</span>
        <span className="footer-divider" aria-hidden="true">·</span>
        <span>{location === "/docs" ? t("Guide · Practice positions", "Cẩm nang · Thế cờ luyện tập")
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
