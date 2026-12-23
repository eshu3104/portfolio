export interface Education {
  id: string;
  school: string;
  degree: string;
  date: string;
  location: string;
  gpa: string | null;
  coursework: string[] | null;
  highlights: string[] | null;
}

export interface Experience {
  id: string;
  title: string;
  subtitle: string;
  date: string;
  location: string;
  type: string;
  technical: boolean;
  tags: string[];
  highlights: string[];
}

export interface Project {
  id: string;
  title: string;
  date: string;
  type: "hackathon" | "academic" | "personal" | "open-source";
  tags: string[];
  description: string;
  event: string | null;
  award: string | null;
  url: string | null;
  highlights: string[] | null;
}

export interface Research {
  id: string;
  title: string;
  subtitle: string;
  date: string;
  location: string;
  supervisor: string | null;
  description: string;
}

export interface Volunteering {
  id: string;
  role: string;
  organization: string;
  date: string;
  location: string | null;
  highlights: string[];
}

export interface Award {
  id: string;
  name: string;
  issuer: string;
  date: string;
}

export interface Certification {
  name: string;
  issuer: string;
  issued: string;
  expires: string | null;
}

export interface OtherItem {
  id: string;
  title: string;
  subtitle: string | null;
  date: string | null;
  location: string | null;
  url: string | null;
  tags: string[];
  highlights: string[];
}

export interface OtherSection {
  id: string;
  title: string;
  items: OtherItem[];
}

export interface ResumeData {
  name: string;
  contact: { email: string; location: string; linkedin: string; github: string; website: string | null };
  education: Education[];
  experience: Experience[];
  projects: Project[];
  research: Research[];
  volunteering: Volunteering[];
  awards: Award[];
  certifications: Certification[];
  skills: { category: string; items: string[] }[];
  languages: { language: string; proficiency: string }[];
  otherSections: OtherSection[];
}

// Site copy (app/data/site.json). `match` finds résumé entries by name, since a sync can change their ids.
export type Fact = [value: string, result: string, how: string];

export interface Copy {
  match: string[];
  name: string;
  tagline?: string;
  lead?: string;
  facts?: Fact[];
  systems?: { name: string; state: string; text: string; facts: Fact[] }[];
  ask?: string;
  link?: string;
}

export interface SiteCopy {
  title: string; // for search results and shared links, like description
  description: string;
  headline: string;
  intro: string;
  starters: string[];
  work: Copy[];
  projects: Copy[];
  moreProjects: Copy[];
  leadership: Copy[];
}