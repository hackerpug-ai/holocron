// Deterministic probe of the EXACT mapping expressions in page.tsx's
// `publicReaderProps` (lines 100-126): title, publishedFrom chain, formatter.
// Mirrors the source line-for-line so AC-1/AC-2/AC-4 are machine-checkable.
const FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});
function map(article) {
  const title = typeof article.title === "string" ? article.title : "";
  const publishedFrom =
    typeof article.publishedAt === "string" && article.publishedAt.trim().length > 0
      ? article.publishedAt
      : typeof article.date === "string" && article.date.trim().length > 0
        ? article.date
        : typeof article.createdAt === "number"
          ? article.createdAt
          : 0;
  const publishedInstant = new Date(publishedFrom);
  return {
    title,
    publishedAt: publishedInstant.toISOString(),
    publishedAtLabel: FORMATTER.format(publishedInstant),
  };
}

// AC-1: title exact, unmodified, untruncated
const ac1 = map({ title: "Edge Inference Cost Curves", publishedAt: "2026-03-12T00:00:00.000Z" });
console.log("AC-1 title exact:", ac1.title === "Edge Inference Cost Curves" ? "PASS" : "FAIL", `(${ac1.title})`);

// AC-2: publishedAtLabel UTC-pinned; publishedAt ISO with date part 2026-03-12
const ac2 = map({ title: "x", publishedAt: "2026-03-12T00:00:00.000Z" });
console.log("AC-2 label:", ac2.publishedAtLabel === "12 March 2026" ? "PASS" : "FAIL", `(${ac2.publishedAtLabel})`);
console.log("AC-2 iso date part:", ac2.publishedAt.startsWith("2026-03-12") ? "PASS" : "FAIL", `(${ac2.publishedAt})`);

// AC-4: empty title + absent publishedAt → no undefined/NaN/Invalid Date, no throw
let ac4;
try {
  ac4 = map({ title: "", publishedAt: undefined, date: undefined, createdAt: undefined });
  const bad = ["undefined", "NaN", "Invalid Date"];
  const clean = [ac4.title, ac4.publishedAt, ac4.publishedAtLabel].every(
    (v) => typeof v === "string" && !bad.some((b) => v.includes(b))
  );
  console.log("AC-4 no placeholder text:", clean ? "PASS" : "FAIL",
    JSON.stringify({ title: ac4.title, publishedAt: ac4.publishedAt, publishedAtLabel: ac4.publishedAtLabel }));
  console.log("AC-4 no throw: PASS");
} catch (e) {
  console.log("AC-4 no throw: FAIL", e.message);
}
