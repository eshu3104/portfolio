// Keeps app/data/site.json in step with the résumé. Only copy whose résumé entries changed is redrafted.
import { groups, pair } from "../app/lib/content";
import { COPY_MODEL } from "../app/lib/models";
import type { Copy, Fact, ResumeData, SiteCopy } from "../app/lib/types";
import { ask, list, nullable, obj, str, strs } from "./claude";

type Entry = { title: string; subtitle?: string; date: string };
type List = "work" | "leadership" | "projects" | "moreProjects";
interface Draft { list: List; copy: Copy; entries: Entry[] }

const nameOf = (e: Entry) => `${e.title} ${e.subtitle ?? ""}`.trim();
// The start date tells two terms in the same job apart
const idOf = (e: Entry) => `${nameOf(e)} ${e.date.split("--")[0].trim()}`;

// Only words and numbers count (with decimal points and %). Ids, tags and punctuation can differ between two readings of the same résumé.
const text = (entries: Entry[]) =>
  JSON.stringify(entries, (key, value) => (["id", "tags", "type", "technical", "url"].includes(key) ? undefined : value))
    .toLowerCase().replace(/[^\p{L}\p{N}.%]|\.(?!\d)/gu, "");

// Works out what needs drafting. `copy` in each draft is the same object as in `next`, to be swapped for the new wording.
export function planCopy(site: SiteCopy, before: ResumeData, after: ResumeData) {
  const next = { ...site };
  const drafts: Draft[] = [];

  const update = (old: Entry[], now: Entry[], lists: List[], listForNew: List) => {
    const known = new Set(old.map(idOf));
    // Known entries go first, so a second job at the same employer can't take over the first one's copy
    const pool = [...now.filter((e) => known.has(idOf(e))), ...now.filter((e) => !known.has(idOf(e)))];
    const oldPool = [...old];
    for (const name of lists) {
      const was = new Map(pair(oldPool, site[name]).map(({ copy, entries }) => [copy, entries]));
      next[name] = pair(pool, site[name]).map(({ copy, entries }) => {
        if (text(entries) !== text(was.get(copy) ?? [])) drafts.push({ list: name, copy, entries });
        return copy;
      });
    }
    // Volunteering keeps its résumé text
    const added = pool.filter((e) => !known.has(idOf(e)) && [...after.experience, ...after.projects].includes(e as never));
    const blocks = added.map((e) => ({ list: listForNew, copy: { match: [nameOf(e)], name: e.title }, entries: [e] }));
    drafts.push(...blocks);
    next[listForNew] = [...blocks.map((b) => b.copy), ...next[listForNew]];
  };

  const old = groups(before);
  const now = groups(after);
  update(old.jobs, now.jobs, ["work"], "work");
  update(old.people, now.people, ["leadership"], "leadership");
  update(old.projects, now.projects, ["projects", "moreProjects"], "moreProjects");

  return { next, drafts, jobsChanged: text(before.experience) !== text(after.experience) };
}

interface Row { value: string; result: string; how: string }
export interface Reply {
  intro: string;
  starters: string[];
  blocks: {
    item: number; name: string; tagline: string | null; lead: string | null; facts: Row[];
    systems: { name: string; state: string; text: string; facts: Row[] }[];
    ask: string | null; link: string | null;
  }[];
}

const facts = list(obj({ value: str, result: str, how: str }));
const schema = obj({
  intro: str,
  starters: strs,
  blocks: list(obj({
    item: { type: "integer" }, name: str, tagline: nullable, lead: nullable, facts,
    systems: list(obj({ name: str, state: str, text: str, facts })),
    ask: nullable, link: nullable,
  })),
});

export async function draftCopy(site: SiteCopy, before: ResumeData, after: ResumeData): Promise<SiteCopy> {
  const plan = planCopy(site, before, after);
  const { drafts, jobsChanged } = plan;
  console.log(`    ${drafts.length} to draft: ${drafts.map((d) => d.copy.name).join(", ") || "none"}`);
  if (!drafts.length && !jobsChanged) return plan.next;

  const reply = await ask<Reply>(COPY_MODEL, schema, `
You keep the short copy on Eshu's portfolio site true to the resume. Hiring managers skim it.

SITE COPY is what the site says now, and the style to match: plain words, first person, short sentences, results before methods.

Return one block for each entry in TO DRAFT, in the same order and with the same "item" number.
- If "current" has wording, keep it and change only what the resume entries no longer support. If "current" has only a name, write it from scratch.
- Use only facts and numbers in the item's resume entries, with each number written the way the resume writes it. Never calculate or round one.
- facts: up to 4 rows. "value" is a number or a word or two, "result" is what it achieved, "how" is the method.
- work and leadership: name is the employer, lead is one sentence, ask is a question a visitor could ask about it. Use systems only if the job has several named systems, with their facts inside.
- projects: tagline is the award or what makes it stand out, link is a label for its web address if it has one.
- moreProjects: only name and a one-sentence lead.
- Use null or an empty list for anything that doesn't apply.
${jobsChanged
  ? "- intro and starters: change them only if JOBS makes them untrue or out of date, and keep their length. Otherwise return them as they are."
  : "- intro and starters: return them as they are."}

SITE COPY:
${JSON.stringify(site)}

JOBS:
${JSON.stringify(after.experience.map((e) => [e.title, e.subtitle, e.date]))}

TO DRAFT:
${JSON.stringify(drafts.map((d, item) => ({ item, list: d.list, current: d.copy, resumeEntries: d.entries })))}
  `.trim());

  return applyReply(plan, reply);
}

export function applyReply({ next, drafts, jobsChanged }: ReturnType<typeof planCopy>, reply: Reply): SiteCopy {
  if (reply.blocks.length !== drafts.length || reply.blocks.some((block, i) => block.item !== i)) {
    throw new Error("Claude's drafts don't line up with the entries it was given.");
  }

  const rows = (items: Row[]) => items.map((f): Fact => [f.value, f.result, f.how]);
  const drafted = new Map(drafts.map(({ copy }, i): [Copy, Copy] => {
    const { name, tagline, lead, facts, systems, ask, link } = reply.blocks[i];
    return [copy, {
      match: copy.match,
      name,
      ...(tagline && { tagline }),
      ...(lead && { lead }),
      ...(systems.length && { systems: systems.map((s) => ({ ...s, facts: rows(s.facts) })) }),
      ...(facts.length && { facts: rows(facts) }),
      ...(ask && { ask }),
      ...(link && { link }),
    }];
  }));
  const swap = (copies: Copy[]) => copies.map((copy) => drafted.get(copy) ?? copy);

  return {
    ...next,
    ...(jobsChanged && { intro: reply.intro, starters: reply.starters }),
    work: swap(next.work),
    projects: swap(next.projects),
    moreProjects: swap(next.moreProjects),
    leadership: swap(next.leadership),
  };
}

// Keeps rows like ["$0.21", "per report", "..."] on one line, so changes are easy to read in a pull request
export const formatCopy = (site: SiteCopy) =>
  JSON.stringify(site, null, 2).replace(/\[\n\s+(".*"(?:,\n\s+".*")*)\n\s+\]/g, (_, items) => `[${items.replace(/\n\s+/g, " ")}]`) + "\n";
