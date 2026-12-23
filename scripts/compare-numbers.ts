import type { ResumeData } from "../app/lib/types";

// Numbers are the easiest sign that a line of the résumé was lost, or that an old one was kept
export function compareNumbers(latexSource: string, data: ResumeData) {
  const text = latexSource
    .slice(latexSource.indexOf("\\begin{document}"))
    .replace(/(?<!\\)%.*/g, "")                        // comments
    .replace(/-?[\d.]+(pt|em|cm|in|\\textwidth)\b/g, "") // layout sizes
    .replace(/\\(?=[$%])/g, "");
  const numbers = (s: string) => new Set(s.match(/\d+(?:[.,]\d+)*/g));
  const written = numbers(text);
  const found = numbers(JSON.stringify(data));
  return { lost: [...written].filter((n) => !found.has(n)), extra: [...found].filter((n) => !written.has(n)) };
}
