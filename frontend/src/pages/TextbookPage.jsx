import { useEffect, useRef } from "react";
import { Link, Redirect, useLocation } from "wouter";
import { useHistoryState } from "wouter/use-browser-location";
import { getCoordinate, getGroup, getLibertyMarks, getPosition } from "../board.js";
import GoBoard from "../components/GoBoard.jsx";
import { useLanguage } from "../context/LanguageContext.jsx";
import { getStudyError } from "../messages.js";
import { useStudyLine } from "./useStudyLine.js";
import { bookURL, getChapters, getExerciseLine } from "./textbook.js";

function BookLink({ page, children, className = "text-link" }) {
  return (
    <a className={className} href={`${bookURL}#page=${page}`} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

function ChapterMenu({ number, chapters }) {
  const { t } = useLanguage();
  const [, navigate] = useLocation();
  return (
    <nav className="chapter-menu" aria-label={t("Table of contents", "Mục lục giáo trình")}>
      <select aria-label={t("Choose a chapter", "Chọn chương")} value={number} onChange={(event) => navigate(`/learn/${event.target.value}`)}>
        {chapters.map(({ title }, index) => (
          <option key={index} value={index + 1}>{index + 1}. {title}</option>
        ))}
      </select>
      <ol>
        {chapters.map(({ title }, index) => (
          <li key={index}>
            <Link href={`/learn/${index + 1}`} aria-current={number === index + 1 ? "page" : undefined}>
              <span>{index + 1}</span>{title}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function getMoveNote(figure, step, t) {
  if (figure === 323) return [
    "",
    t("Black closes the exit. White has three liberties at F8, F9 and J9.", "Đen khóa lối ra. Trắng còn ba khí ở F8, F9 và J9."),
    t("White takes an outside liberty of Black.", "Trắng lấp một khí ngoài của Đen."),
    t("Black fills a shared liberty. White has F9 and J9 left.", "Đen lấp một khí chung. Trắng còn F9 và J9."),
    t("White presses from the left.", "Trắng ép từ bên trái."),
    t("Black fills the other shared liberty. White has only J9.", "Đen lấp khí chung còn lại. Trắng chỉ còn J9."),
    t("White takes H8 and H9. Both points become liberties.", "Trắng bắt H8 và H9. Cả hai điểm trở thành khí."),
    t("Black returns. Only H9 remains for White. The book stops here. Try the capture.", "Đen quay lại. Trắng chỉ còn H9. Hình trong sách dừng ở đây. Hãy thử bắt quân."),
    t("White captures one stone. Can Black take back immediately?", "Trắng bắt một quân. Đen có được bắt trả ngay không?"),
    t("Snapback! Black captures eight stones. The position changed, so this is legal.", "Bắt trả ngay! Đen bắt tám quân. Thế bàn đã thay đổi nên nước này hợp lệ."),
  ][step];
  if (figure === 356) return [
    "",
    t("Try D9 as White now to test ko. Then play G4 or choose Next move.", "Thử đi Trắng ở D9 để kiểm tra luật ko. Sau đó đi G4 hoặc chọn Nước tiếp."),
    t("White plays elsewhere. Try Black D4. This exchange illustrates the rule. The value of a threat depends on the whole board.", "Trắng đi nơi khác. Thử cho Đen đi D4. Hai nước này minh họa luật, chưa xét giá trị dọa ko."),
    t("Black replies. Try D9 as White again.", "Đen đáp. Hãy thử đi Trắng ở D9 lần nữa."),
    t("White can take E9 now. This time Black cannot take back at E9 immediately.", "Trắng đã có thể bắt E9. Lần này đến lượt Đen bị cấm bắt lại ngay ở E9."),
  ][step];
}

function Exercise({ chapter }) {
  const { t } = useLanguage();
  const line = getExerciseLine(chapter);
  const { step, attempt, position, color, feedback, showStep, tryMove, canContinue } = useStudyLine(`go-study-${chapter.figure}`, line);
  const isSolved = step > 0;
  const isKo = chapter.figure === 356;
  const current = isSolved && getCoordinate(position.lastMove, position.size);
  const isCapturingRace = chapter.figure === 323 && isSolved && canContinue;
  const whiteLiberties = isCapturingRace && getGroup(position.board, getPosition("G9", position.size)).liberties;
  const blackLiberties = isCapturingRace && getGroup(position.board, getPosition("E8", position.size)).liberties;
  const marks = isCapturingRace ? getLibertyMarks(whiteLiberties)
    : isSolved && chapter.figure === 9 ? getLibertyMarks(position.liberties) : null;

  function getFeedback() {
    const { kind, coordinate } = feedback;
    if (kind === "suicide" && chapter.figure === 323 && !step && coordinate === "J9") {
      return t("Suicide at J9. H8 and H9 share this last liberty. All three black stones would have no liberties and would capture nothing. Look down the right side.",
        "Tự sát ở J9. Đó là khí cuối của H8 và H9. Cả ba quân Đen sẽ hết khí mà không bắt được Trắng. Hãy nhìn dọc biên phải.");
    }
    if (kind !== "retry") return getStudyError(kind, coordinate, t);
    if (!canContinue) return t("This move is legal. The sample line ends here.", "Nước này hợp lệ. Chuỗi mẫu đã kết thúc.");
    return <>{t(`${coordinate} is legal. `, `${coordinate} hợp lệ. `)}{isSolved
      ? t("Try the next move in the example.", "Hãy thử nước tiếp theo trong ví dụ.")
      : <><strong>{t("Try again. ", "Thử lại. ")}</strong>{chapter.hint}</>}</>;
  }

  return (
    <section className="exercise" aria-labelledby="exercise-question" data-attempt={feedback?.kind ?? attempt}>
      <h3 id="exercise-question">{chapter.question}</h3>
      <div className="exercise-board">
        <GoBoard gameState={position} canPlay={canContinue || isKo} onMove={tryMove} marks={marks}
          label={chapter.question} describedBy="exercise-note" toMove={color} />
      </div>
      <div className="exercise-notes">
        <div id="exercise-note" role="status">
          {feedback && <p className="exercise-feedback">{getFeedback()}</p>}
          {!isSolved && !feedback && <p>{t("Practice as Black. Choose an intersection.", "Bàn tập · Bạn cầm Đen. Hãy chọn một giao điểm.")}</p>}
          {step === 1 && (
            <p><strong>{attempt === "correct" && t("Correct! ", "Đúng rồi! ")}{t("Black plays at", "Đen đi")} {chapter.move}.</strong> {chapter.solution}</p>
          )}
          {marks && chapter.figure === 9 && <p>{t("Green dots mark the three liberties D4, F4 and E3.", "Ba chấm xanh đánh dấu ba khí D4, F4 và E3.")}</p>}
          {isSolved && chapter.continuation && (
            <p><strong>{step}/{line.length - 1} · {step % 2 ? t("Black", "Đen") : t("White", "Trắng")} {current}. </strong>
              {getMoveNote(chapter.figure, step, t)}</p>
          )}
          {isCapturingRace && <p>{t(
            `Liberties · Black E8 has ${blackLiberties.size}. White G9 has ${whiteLiberties.size}, marked in green.`,
            `Số khí · Nhóm Đen ở E8 còn ${blackLiberties.size}. Nhóm Trắng ở G9 còn ${whiteLiberties.size}, đánh dấu bằng chấm xanh.`,
          )}</p>}
        </div>
        {isSolved && chapter.continuation && (
          <div className="variation-controls">
            <button type="button" className="text-link" disabled={step === 1} onClick={() => showStep(step - 1)}>
              {t("Previous move", "Nước trước")}
            </button>
            <button type="button" className="button button--secondary" disabled={!canContinue} onClick={() => showStep(step + 1)}>
              {t("Next move", "Nước tiếp")}
            </button>
          </div>
        )}
        <button type="button" className="button button--secondary" onClick={() => isSolved ? showStep(0, "ready") : showStep(1, "revealed")}>
          {isSolved ? t("Try again", "Làm lại") : t("Show solution", "Xem lời giải")}
        </button>
        <BookLink page={chapter.figurePage}>
          {t("Figure", "Hình")} {chapter.figure}, {t("page", "trang")} {chapter.figurePage} (PDF)
        </BookLink>
      </div>
    </section>
  );
}

export default function TextbookPage({ params }) {
  const { language, t } = useLanguage();
  const chapters = getChapters(language);
  const number = Number(params.chapter ?? 1);
  const chapter = chapters[number - 1];
  const heading = useRef(null);
  const guideTopic = useHistoryState()?.fromGuide;

  useEffect(() => {
    if (!heading.current) return;
    heading.current.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [number]);

  if (!chapter) return <Redirect to="/learn" replace />;

  return (
    <main className="docs-main textbook" id="main-content" data-enter>
      <header className="textbook-heading">
        <div>
          <h1>{t("An Introduction to Go", "Nhập môn cờ vây")}</h1>
          <p>Địch Yến Sinh {t("and", "và")} Từ Oanh · {chapters.length} {t("chapters", "chương")} · 273&nbsp;{t("pages", "trang")}</p>
        </div>
        <BookLink className="button button--secondary" page={1}>{t("Read the book", "Đọc bản tiếng Anh")} (PDF)</BookLink>
      </header>
      <div className="textbook-layout">
        <ChapterMenu number={number} chapters={chapters} />
        <article className="chapter">
          {guideTopic && (
            <Link href={`/docs#${encodeURIComponent(guideTopic)}`} state={{ practiceLink: `practice-${number}` }} className="text-link">
              {t("Back to the guide", "Trở lại cẩm nang")}
            </Link>
          )}
          <div className="chapter-heading">
            <h2 ref={heading} tabIndex={-1}>{number}. {chapter.title}</h2>
            <BookLink page={chapter.page}>{t("Read from page", "Đọc từ trang")} {chapter.page} (PDF)</BookLink>
          </div>
          <p className="guide-paragraph">{chapter.lesson}</p>
          <Exercise key={number} chapter={chapter} />
          <nav className="chapter-pager" aria-label={t("Chapter navigation", "Chuyển chương")}>
            {number > 1 && <Link className="text-link" href={`/learn/${number - 1}`}>{t("Previous chapter", "Chương trước")}</Link>}
            {number < chapters.length
              ? <Link className="button button--primary" href={`/learn/${number + 1}`}>{t("Next chapter", "Chương tiếp theo")}</Link>
              : <Link className="button button--primary" href="/">{t("Back to the board", "Về bàn cờ")}</Link>}
          </nav>
          <section className="chapter-reviews" aria-labelledby="review-heading">
            <h3 id="review-heading">{t("Review problems", "Bài ôn tập trong sách")} (PDF)</h3>
            <p>{t(
              "When a problem has two diagrams, cover the one on the right or at the bottom. Find your move before checking the answer.",
              "Với bài có hai hình, hãy che hình bên phải hoặc phía dưới rồi tìm nước đi trước khi xem đáp án.",
            )}</p>
            <div>
              {chapters.filter(({ review }) => review).map(({ review }, index) => (
                <BookLink page={review} key={review}>{t("Set", "Bộ")} {index + 1} · {t("p.", "tr.")} {review}</BookLink>
              ))}
            </div>
          </section>
          <p className="book-credit">
            {t("These lessons and diagrams are based on", "Các bài học và thế cờ được biên soạn theo")} <cite lang="en">An Introduction to Go</cite>, {t(
              "translated into English from Vũ Thiện Bảo’s Vietnamese adaptation, revised and proofread by Trần Trung Tín. Some diagrams have been adapted for a 9×9 board.",
              "bản tiếng Anh dịch từ bản Việt ngữ của Vũ Thiện Bảo, hiệu đính bởi Trần Trung Tín. Một số hình được thu gọn trên bàn 9×9.",
            )}
          </p>
        </article>
      </div>
    </main>
  );
}
