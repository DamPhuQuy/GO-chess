import { useEffect, useLayoutEffect, useState } from "react";
import { Link } from "wouter";
import { useLocationProperty } from "wouter/use-browser-location";
import { useLanguage } from "../context/LanguageContext.jsx";
import BoardDiagram from "../components/BoardDiagram.jsx";
import { guideExamples } from "./guideExamples.js";
import { bookURL, getChapters } from "./textbook.js";

async function fetchGuide(signal, language, t) {
  const response = await fetch(language === "vi" ? "/docs?lang=vi" : "/docs", {
    headers: { Accept: "application/json" },
    cache: "no-cache",
    signal,
  });

  let guide;
  try {
    guide = await response.json();
  } catch {
    throw new Error(t("The server returned an invalid guide.", "Máy chủ trả về cẩm nang không hợp lệ."));
  }

  if (!response.ok) {
    throw new Error(t(guide?.error || "Couldn’t load the guide.", "Không thể tải cẩm nang."));
  }
  if (!guide || !Array.isArray(guide.sections)) {
    throw new Error(t("The guide is incomplete.", "Dữ liệu cẩm nang chưa đầy đủ."));
  }
  return guide;
}

function GuideBlock({ block }) {
  if (block.type === "heading") return <h3>{block.text}</h3>;
  if (block.type === "diagram") {
    return Object.hasOwn(guideExamples, block.example) ? <BoardDiagram block={block} /> : <p>{block.notes[0]}</p>;
  }
  if (block.type === "check") {
    return (
      <details className="guide-check">
        <summary>{block.title}</summary>
        <p>{block.text}</p>
      </details>
    );
  }
  if (block.type === "list" || block.type === "steps") {
    const ListTag = block.type === "steps" ? "ol" : "ul";
    return (
      <ListTag className={`guide-list${block.type === "steps" ? " guide-list--steps" : ""}`}>
        {(block.items || []).map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}
      </ListTag>
    );
  }

  if (block.type === "callout") {
    return (
      <aside className="guide-callout">
        {block.title && <h3>{block.title}</h3>}
        {block.text && <p>{block.text}</p>}
      </aside>
    );
  }

  return <p className="guide-paragraph">{block.text}</p>;
}

function isSafeSourceURL(value) {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function RuleProfile({ ruleProfile }) {
  const { t } = useLanguage();
  return (
    <section className="rule-profile" aria-labelledby="rule-profile-heading">
      <div className="rule-profile-heading">
        <p className="eyebrow">{t("AT A GLANCE", "LUẬT ĐANG DÙNG")}</p>
        <h2 id="rule-profile-heading">{t("Rules used in this app", "Hồ sơ luật của ứng dụng")}</h2>
      </div>
      <dl className="rule-profile-grid">
        <div className="rule-profile-item">
          <dt>{t("Board sizes", "Kích thước bàn")}</dt>
          <dd>{ruleProfile.boardSizes.map((size) => `${size}×${size}`).join(" · ")}</dd>
        </div>
        <div className="rule-profile-item">
          <dt>{t("First move", "Người đi trước")}</dt>
          <dd>{ruleProfile.firstPlayer}</dd>
        </div>
        <div className="rule-profile-item">
          <dt>Ko</dt>
          <dd>{ruleProfile.koRule}</dd>
        </div>
        <div className="rule-profile-item">
          <dt>{t("Scoring", "Tính điểm")}</dt>
          <dd>{ruleProfile.scoring}</dd>
        </div>
        <div className="rule-profile-item">
          <dt>{t("Komi for White", "Komi cho Trắng")}</dt>
          <dd>{ruleProfile.whiteKomi}</dd>
        </div>
        <div className="rule-profile-item rule-profile-item--wide">
          <dt>{t("Before you pass", "Giới hạn cuối ván")}</dt>
          <dd>{ruleProfile.endgameLimitation}</dd>
        </div>
      </dl>
    </section>
  );
}

function Sources({ sources }) {
  const { t } = useLanguage();
  return (
    <ul className="source-list">
      <li>
        <a href={bookURL} target="_blank" rel="noopener noreferrer" lang="en">An Introduction to Go (PDF)</a>
        <p>{t("17 chapters by Địch Yến Sinh and Từ Oanh. The practice boards link to the corresponding figures.",
          "17 chương của Địch Yến Sinh và Từ Oanh. Mỗi bài trong Giáo trình có liên kết đến hình tương ứng.")}</p>
      </li>
      {sources.map(source => (
        <li key={source.id}>
          {isSafeSourceURL(source.url)
            ? <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>
            : <span>{source.title}</span>}
          <p>{source.description}</p>
        </li>
      ))}
    </ul>
  );
}

function GuideContents({ guide }) {
  const { language, t } = useLanguage();
  const hash = useLocationProperty(() => window.location.hash.slice(1));
  const references = { id: "nguon-tham-khao", title: t("References", "Nguồn tham khảo") };
  const topics = [...guide.sections, references];
  const groups = [{ label: t("Essentials", "Kiến thức nền"), topics: [] }];
  for (const topic of guide.sections) {
    if (topic.path) groups.push({ label: topic.path, topics: [] });
    groups.at(-1).topics.push(topic);
  }
  const index = Math.max(0, topics.findIndex(topic => topic.id === hash));
  const section = topics[index];
  const chapters = getChapters(language);
  const contentsLabel = t("Guide contents", "Nội dung cẩm nang");
  const isAppGuide = section.id === "choi-trong-ung-dung";

  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => {
      const { practiceLink, ...state } = history.state ?? {};
      const link = practiceLink && document.getElementById(practiceLink);
      if (link) {
        history.replaceState(state, "");
        link.focus({ preventScroll: true });
        link.scrollIntoView({ behavior: "instant", block: "center" });
      } else if (hash === section.id) {
        const topic = document.getElementById(section.id);
        topic.focus({ preventScroll: true });
        topic.scrollIntoView({ behavior: "instant", block: "start" });
      } else if (!hash) {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [hash, section.id]);

  return (
    <>
      <div className="docs-heading">
        <p className="eyebrow">{t("RULES AND STRATEGY", "TỪ LUẬT CƠ BẢN ĐẾN CHIẾN LƯỢC")}</p>
        <h1>{guide.title}</h1>
        <p className="docs-introduction">{guide.introduction}</p>
        <div className="guide-actions">
          <a className="button button--primary" href="#choi-trong-ung-dung">{t("How to start a game", "Cách chơi ván đầu")}</a>
          {groups.slice(1).map(group => (
            <a key={group.label} className="text-link" href={`#${group.topics[0].id}`}>{group.label}</a>
          ))}
          <Link className="text-link" href="/learn">{t("Practice 17 textbook positions", "Luyện 17 thế trong giáo trình")}</Link>
        </div>
      </div>
      <div className="docs-layout">
        <nav className="docs-toc" aria-label={contentsLabel}>
          <p className="eyebrow">{contentsLabel}</p>
          <select aria-label={contentsLabel} value={section.id} onChange={event => { window.location.hash = event.target.value; }}>
            {groups.map(group => (
              <optgroup key={group.label} label={group.label}>
                {group.topics.map(topic => <option key={topic.id} value={topic.id}>{topic.title}</option>)}
              </optgroup>
            ))}
            <option value={references.id}>{references.title}</option>
          </select>
          <div className="docs-topics">
            {groups.map(group => (
              <details key={group.label} open={group.topics.includes(section)}>
                <summary>{group.label}</summary>
                <ol>
                  {group.topics.map(topic => (
                    <li key={topic.id}>
                      <a href={`#${topic.id}`} aria-current={section === topic ? "location" : undefined}>{topic.title}</a>
                    </li>
                  ))}
                </ol>
              </details>
            ))}
            <a href={`#${references.id}`} aria-current={section === references ? "location" : undefined}>{references.title}</a>
          </div>
        </nav>
        <div className="docs-article">
          <section className="guide-section" id={section.id} key={section.id} tabIndex={-1} aria-labelledby="topic-title">
            <h2 id="topic-title">{section.title}</h2>
            {isAppGuide && <Link className="button button--primary" href="/">{t("Go to Play", "Mở trang Chơi cờ")}</Link>}
            {section.blocks
              ? section.blocks.map((block, order) => <GuideBlock block={block} key={order} />)
              : <Sources sources={guide.sources} />}
            {section.chapters && (
              <div className="guide-practice">
                <h3>{t("Practice in the textbook", "Luyện trong giáo trình")}</h3>
                {section.chapters.map(number => (
                  <Link className="text-link" id={`practice-${number}`} key={number} href={`/learn/${number}`}
                    state={{ fromGuide: section.id }}
                    onClick={event => history.replaceState({ ...history.state, practiceLink: event.currentTarget.id }, "")}>
                    {number}. {chapters[number - 1].title}
                  </Link>
                ))}
              </div>
            )}
            {isAppGuide && guide.ruleProfile && <RuleProfile ruleProfile={guide.ruleProfile} />}
          </section>
          <nav className="chapter-pager" aria-label={t("Guide navigation", "Chuyển mục")}>
            {index > 0 && <a className="text-link" href={`#${topics[index - 1].id}`}>{t("Previous topic", "Mục trước")}</a>}
            {index < topics.length - 1
              ? <a className="button button--primary" href={`#${topics[index + 1].id}`}>{t("Next topic", "Mục tiếp")}</a>
              : <Link className="button button--primary" href="/">{t("Play a game", "Chơi một ván")}</Link>}
          </nav>
        </div>
      </div>
    </>
  );
}

export default function DocsPage() {
  const { language, t } = useLanguage();
  const [guideRequest, setGuideRequest] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchGuide(controller.signal, language, t)
      .then((guide) => {
        if (!controller.signal.aborted) setGuideRequest({ language, attempt, guide });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        const errorMessage = error instanceof TypeError
          ? t("Couldn’t load the guide.", "Không thể tải cẩm nang.")
          : error.message;
        setGuideRequest({ language, attempt, errorMessage });
      });

    return () => controller.abort();
  }, [attempt, language, t]);

  if (guideRequest?.language !== language || guideRequest.attempt !== attempt) {
    return (
      <main className="docs-state" id="main-content" role="status" aria-live="polite">
        {t("Loading the guide…", "Đang tải cẩm nang…")}
      </main>
    );
  }

  if (guideRequest.errorMessage) {
    return (
      <main className="docs-state docs-state--error" id="main-content" role="alert">
        <p className="eyebrow">{t("LOADING ERROR", "CHƯA TẢI ĐƯỢC")}</p>
        <h1>{t("The guide is temporarily unavailable", "Cẩm nang đang tạm thời không khả dụng")}</h1>
        <p className="page-intro">{guideRequest.errorMessage}</p>
        <button type="button" className="button button--secondary retry-button" onClick={() => setAttempt((value) => value + 1)}>
          {t("Try again", "Thử tải lại")}
        </button>
      </main>
    );
  }

  return (
    <main className="docs-main" id="main-content">
      <GuideContents guide={guideRequest.guide} />
    </main>
  );
}
