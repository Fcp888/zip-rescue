import { Check, Languages } from "lucide-react";
import { decode, type Encoding, type rankEncodings } from "../lib/encoding";
import type { Entry } from "../lib/zipInspector";
import { encodingHint, encodingName, show, type Translate } from "../messages";

type Score = ReturnType<typeof rankEncodings>[number];

type Props = {
  entries: Entry[];
  scores: Score[];
  selected: Encoding;
  onSelect: (encoding: Encoding) => void;
  t: Translate;
};

export function EncodingPicker({
  entries,
  scores,
  selected,
  onSelect,
  t,
}: Props) {
  const hasScores = scores[0].score !== null;
  const firstUncertain = entries.find(
    (e) => !e.efs && !e.unicode && e.raw.some((b) => b >= 128),
  );
  const garbledCodec: Encoding = selected === "cp437" ? "utf-8" : "cp437";
  const beforePreview = firstUncertain
    ? decode(firstUncertain, garbledCodec)
    : "";
  const afterPreview = firstUncertain ? decode(firstUncertain, selected) : "";
  const afterLossy = afterPreview.includes("\ufffd");

  return (
    <section className="panel score">
      <h3>
        <Languages />
        {t("编码对比", "Encoding scores")}
      </h3>
      <p>
        {hasScores
          ? t(
              "已按常见特征自动排序，直接看下面预览选出能读懂中文/外文的那一项。",
              "Sorted automatically. Pick the option that shows readable filenames below.",
            )
          : t(
              "仅含纯英文或已声明编码的名称，无需转码。",
              "Only ASCII or explicitly encoded names found.",
            )}
      </p>
      {firstUncertain && (
        <div className="diff-box" aria-live="polite">
          <strong>
            {t("乱码原名 → 修复后预览", "Garbled → Fixed preview")}
          </strong>
          <div className="diff-line before">
            <span className="diff-label">{t("修复前", "Before")}</span>
            <bdi>{show(beforePreview)}</bdi>
          </div>
          <div className={"diff-line " + (afterLossy ? "before" : "after")}>
            <span className="diff-label">
              {afterLossy
                ? t("仍有乱码", "Still garbled")
                : t("修复后", "After")}
            </span>
            <bdi>{show(afterPreview)}</bdi>
          </div>
        </div>
      )}
      <div className="choices">
        {scores.map(({ key, score, sample, invalid }, index) => {
          const recommended = hasScores && index === 0;
          return (
            <button
              key={key}
              aria-pressed={selected === key}
              onClick={() => onSelect(key)}
            >
              <span className="choice-head">
                <span className="choice-name">{encodingName(key, t)}</span>
                {recommended && (
                  <span className="rec-badge">{t("推荐", "Best")}</span>
                )}
                {selected === key && <Check />}
                <strong>{score ?? "—"}</strong>
              </span>
              <small>{encodingHint(key, t)}</small>
              {sample && <small title={show(sample)}>{show(sample)}</small>}
              {!!invalid && (
                <small className="danger">
                  {invalid}{" "}
                  {t(
                    "项含乱码占位符 (\uFFFD)",
                    "with replacement chars (\uFFFD)",
                  )}
                </small>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
