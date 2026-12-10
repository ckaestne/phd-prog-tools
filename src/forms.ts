/**
 * Both forms are plain data. Every field maps to exactly one input, so the
 * renderer, the validator and the email builder can all just walk this list.
 *
 * `row` and `width` are layout hints only: fields stay a flat list, so nothing
 * outside the renderer has to know two fields sit side by side.
 */

import type { Config } from "./config.ts";
import { addressFor, emailFor } from "./people.ts";

interface Common {
  /** Stable: this is the input name and the archive key. Never rename it. */
  id: string;
  /** Shown on the form and used as the caption in the email. */
  label: string;
  required?: boolean;
  help?: string;
  /** Fields sharing a row id are rendered side by side. */
  row?: string;
  /**
   * Set on the first field of a row to caption the whole row with one label;
   * the individual fields in it then render without captions of their own.
   */
  rowLabel?: string;
  /** Bulma column modifier, e.g. "is-one-third". Only meaningful with `row`. */
  width?: string;
  /** Keep the label out of the form, but still use it in the email. */
  hideLabel?: boolean;
}

/** A format constraint checked on the server, with the message shown if it fails. */
export interface Pattern {
  re: RegExp;
  message: string;
  /** Mobile keyboard hint for the matching input. */
  inputMode?: "numeric";
}

export const YEAR: Pattern = {
  re: /^(19|20)\d{2}$/,
  message: "Enter a four-digit year, e.g. 2026.",
  inputMode: "numeric",
};

export type Field =
  | (Common & { kind: "text"; maxLength?: number; pattern?: Pattern })
  | (Common & { kind: "andrewid" })
  /** An andrewID or, for people outside CMU, an email address. */
  | (Common & { kind: "person" })
  | (Common & { kind: "paragraph"; rows?: number; maxLength?: number; placeholder?: string })
  | (Common & { kind: "radio"; options: string[] })
  | (Common & { kind: "select"; options: string[] })
  | (Common & { kind: "checkbox" })
  | (Common & { kind: "pdf" });

export interface Section {
  title: string;
  description?: string;
  fields: Field[];
}

export type Values = Record<string, string>;

/** An address plus why this person is receiving the mail. */
export interface Recipient {
  email: string;
  role: string;
}

/**
 * Optional content rendered above the form fields. Everything here is data, so
 * the renderer stays the only place that knows how to turn it into HTML.
 */
export interface Preamble {
  link?: { href: string; label: string };
  lead?: string;
  bullets?: string[];
}

export interface FormDef {
  id: string;
  title: string;
  intro: string;
  /** Plain-language list of who receives a submission; shown next to Submit. */
  audience: string[];
  preamble?: Preamble;
  sections: Section[];
  subject: (v: Values) => string;
  recipients: (v: Values, cfg: Config) => Recipient[];
}

export const SCALE_4 = ["excellent", "good", "fair", "poor"];
export const SCALE_5 = ["excellent", "very good", "good", "fair", "poor"];

/**
 * An HTML radio cannot be deselected once clicked, so "skip items that don't
 * apply" needs an explicit opt-out option rather than an empty selection.
 */
export const NO_BASIS = "no basis to judge";

export function fieldsOf(form: FormDef): Field[] {
  return form.sections.flatMap((s) => s.fields);
}

/**
 * Case-insensitive and order-preserving. When the same person appears twice —
 * an advisor who is also the instructor — their roles are merged rather than the
 * address being listed twice.
 */
export function dedupeRecipients(recipients: Recipient[]): Recipient[] {
  const byEmail = new Map<string, Recipient>();
  for (const r of recipients) {
    const email = r.email.trim();
    if (!email) continue;
    const key = email.toLowerCase();
    const existing = byEmail.get(key);
    if (existing) {
      if (!existing.role.split(", ").includes(r.role)) existing.role += `, ${r.role}`;
    } else {
      byEmail.set(key, { email, role: r.role });
    }
  }
  return [...byEmail.values()];
}

/**
 * Fields that were actually filled in, mapped to recipients with a role.
 * `resolve` defaults to the strict andrewID mapping; pass `addressFor` for
 * "person" fields, which also accept an email address.
 */
function people(
  values: Values,
  ids: string[],
  role: string,
  resolve: (v: string) => string = emailFor,
): Recipient[] {
  return ids
    .map((id) => values[id])
    .filter((v) => !!v)
    .map((v) => ({ email: resolve(v), role }));
}

// ---------------------------------------------------------------- writing ---

/**
 * The writing form asks for a grade *and* a few sentences on each question.
 * That is just two ordinary fields, so nothing downstream needs to know these
 * belong together. The comment box carries no caption of its own: it sits
 * directly under the ratings it belongs to.
 */
function rated(id: string, label: string, required = false): Field[] {
  return [
    { kind: "radio", id: `${id}_rating`, label, required, options: SCALE_4 },
    {
      kind: "paragraph",
      id: `${id}_comment`,
      label: "Comments",
      hideLabel: true,
      placeholder: "Optional comments",
      rows: 2,
      maxLength: 5000,
    },
  ];
}

export const writingForm: FormDef = {
  id: "writing",
  title: "Writing Review Form",
  intro: `As an evaluator of a student's writing skills, please fill out this form after reading the
     student's paper. If all evaluators are unanimously in favor, the student
     passes. If the writing is not reaching the level of quality expected, provide feedback
     instead of filling this form, and the student tries again.
     Focus your evaluation on the paper's presentation, not on its technical contents. Most
     questions ask for both a few sentences of comments/suggestions and a grade. Suggestions are
     important for feedback to the student!`,
  audience: [
    "You, as the reviewer",
    "The author — the student whose paper this is",
    "The program administrators",
  ],
  sections: [
    {
      title: "Paper",
      fields: [
        { kind: "text", id: "paperTitle", label: "Paper title", required: true, maxLength: 300 },
        {
          kind: "andrewid",
          id: "reviewerId",
          label: "Your andrewID",
          required: true,
          row: "who",
          help: "A copy of this review is sent to you.",
        },
        {
          kind: "andrewid",
          id: "studentId",
          label: "Student andrewID",
          required: true,
          row: "who",
          help: "The student being evaluated, who also receives a copy.",
        },
      ],
    },
    {
      title: "Review",
      fields: [
        {
          kind: "paragraph",
          id: "mainMessage",
          label: "1. What (in your own words) is the main message of the paper?",
          required: true,
          maxLength: 5000,
        },
        {
          kind: "paragraph",
          id: "strengths",
          label: "2. What are the paper's strengths?",
          help: "Be as specific as possible and try to mention at least three positive aspects.",
          required: true,
          maxLength: 5000,
        },
        {
          kind: "paragraph",
          id: "weaknesses",
          label: "3. What are the paper's weaknesses?",
          help:
            "Be as specific as possible and try to mention at least three suggestions for improvement.",
          required: true,
          maxLength: 5000,
        },
        ...rated(
          "abstract",
          "4. How are the abstract and introduction at indicating what is coming later in the paper?",
        ),
        ...rated(
          "contributions",
          "5. How clearly are the contributions of the paper identified and supported?",
        ),
        ...rated(
          "background",
          "6. Is the presentation of background concepts adequate for the intended audience?",
        ),
        ...rated(
          "writing",
          "7. How clear is the paper to you (organization, flow, grammar, jargon) and how clear will it be to its intended audience?",
        ),
        ...rated(
          "technical",
          "8. How well does it use terminology, equations, pseudocode, figures, and citations?",
        ),
        ...rated("overall", "9. Your overall evaluation", true),
        {
          kind: "pdf",
          id: "paper",
          label: "Additional comments (PDF, optional)",
          help: "Will be shared with the student.",
        },
        // The pass vote is the reviewer's conclusion, so it is deliberately the
        // very last thing on the page.
        {
          kind: "checkbox",
          id: "passVote",
          label:
            "As a reviewer, I support passing the author for the writing requirements based on this paper.",
        },
      ],
    },
  ],
  subject: (v) => `[Writing Review] ${v.paperTitle} — reviewed by ${v.reviewerId}`,
  recipients: (v, cfg) =>
    dedupeRecipients([
      ...people(v, ["reviewerId"], "reviewer"),
      ...people(v, ["studentId"], "author"),
      ...cfg.admins.map((email) => ({ email, role: "program administrator" })),
    ]),
};

// --------------------------------------------------------------------- ta ---

function taRating(id: string, label: string, help: string): Field {
  return { kind: "radio", id, label, help, options: [...SCALE_5, NO_BASIS] };
}

export const PHD_PROGRAMS = ["Software Engineering", "Societal Computing"];

/** Co-advising is common, so more than one advisor must be possible. */
const ADVISOR_IDS = ["advisorId", "advisorId2", "advisorId3"];

export const taForm: FormDef = {
  id: "ta",
  title: "Faculty TA Evaluation Form",
  intro:
    `This form provides feedback to the student in their role as TA after the conclusion of the semester. 
     Please include constructive
     comments, both positive and negative, about the TA's performance, with an aim toward helping
     them improve these skills. Please skip any items that are not applicable or where you have
     insufficient information to evaluate the student.`,
  audience: [
    "You, as the instructor",
    "The student being evaluated",
    "The student's advisor(s)",
    "The program administrators",
  ],
  sections: [
    {
      title: "Course",
      fields: [
        {
          kind: "person",
          id: "instructorId",
          label: "Your andrewID or email",
          required: true,
          row: "who",
          help: "A copy of this evaluation is sent to you.",
        },
        {
          kind: "andrewid",
          id: "studentId",
          label: "Student andrewID",
          required: true,
          row: "who",
          help: "The TA being evaluated.",
        },
        {
          kind: "radio",
          id: "program",
          label: "Student's PhD program",
          required: true,
          options: PHD_PROGRAMS,
        },
        {
          kind: "person",
          id: "advisorId",
          label: "Advisor andrewID or email",
          required: true,
          row: "advisors",
          rowLabel: "Advisor andrewID(s) or email(s)",
          help: "The student's advisor(s), who also receive a copy. Use an email for external co-advisors.",
        },
        {
          kind: "person",
          id: "advisorId2",
          label: "Second advisor andrewID or email",
          row: "advisors",
        },
        {
          kind: "person",
          id: "advisorId3",
          label: "Third advisor andrewID or email",
          row: "advisors",
        },
        {
          kind: "text",
          id: "courseNumber",
          label: "Course number",
          required: true,
          maxLength: 40,
          row: "course",
          width: "is-one-third",
        },
        {
          kind: "text",
          id: "courseTitle",
          label: "Course title",
          required: true,
          maxLength: 200,
          row: "course",
        },
        // Free text on purpose: usually 12, sometimes 6, and anything else
        // (or nothing) is accepted rather than second-guessed.
        {
          kind: "text",
          id: "units",
          label: "Units",
          maxLength: 40,
          row: "course",
          width: "is-2",
          help: "Usually 12, sometimes 6.",
        },
        {
          kind: "select",
          id: "semester",
          label: "Semester taught",
          required: true,
          row: "when",
          options: ["Spring", "Fall", "Summer", "CASOS Summer Institute"],
        },
        {
          kind: "text",
          id: "year",
          label: "Year",
          required: true,
          maxLength: 4,
          pattern: YEAR,
          row: "when",
          width: "is-one-third",
        },
      ],
    },
    {
      title: "Evaluation",
      description:
        "Skip any item that is not applicable or where you have insufficient information.",
      fields: [
        taRating(
          "prep",
          "Preparation of Assignments",
          "In generating homework or exam problems, was the TA thorough, prompt, creative, etc.? Were the assignments challenging, yet fair? Please indicate the extent to which the student was involved in assignment preparation.",
        ),
        taRating(
          "recitations",
          "Recitations",
          "Was the TA well prepared? Did they exhibit good presentation skills? Did the recitations sufficiently add to the course experience?",
        ),
        taRating(
          "grading",
          "Grading",
          "Was the TA thorough, prompt and fair in grading assignments? Did the TA provide the students with adequate feedback along with grades?",
        ),
        taRating(
          "officeHours",
          "Office Hours",
          "Was the TA always available during posted office hours? Did they adequately answer student questions in a clear manner?",
        ),
        taRating(
          "knowledge",
          "Knowledge of Material",
          "In the various capacities (assignments, recitations, office hours), did the TA exhibit adequate understanding of the course material? Did the TA adequately fill in any gaps they might have had before the course began?",
        ),
        {
          kind: "radio",
          id: "overall",
          label: "Your overall evaluation",
          required: true,
          options: SCALE_5,
        },
        {
          kind: "paragraph",
          id: "comments",
          label: "Comments",
          help:
            "Please comment on other aspects of the student's TA experience that may be relevant, such as communication skills, demonstrations of leadership and initiative, help in developing or maintaining software systems needed for the course, etc.",
          rows: 5,
          maxLength: 5000,
        },
      ],
    },
  ],
  subject: (v) => `[TA Evaluation] ${v.studentId} — ${v.courseNumber} ${v.semester} ${v.year}`,
  recipients: (v, cfg) =>
    dedupeRecipients([
      ...people(v, ["instructorId"], "instructor", addressFor),
      ...people(v, ["studentId"], "student"),
      ...people(v, ADVISOR_IDS, "advisor", addressFor),
      ...cfg.admins.map((email) => ({ email, role: "program administrator" })),
    ]),
};

// -------------------------------------------------------------- practicum ---

export const APPROVE_OPTIONS = ["yes", "no"];
export const PRACTICUM_KINDS = ["written report", "talk"];

export const practicumForm: FormDef = {
  id: "practicum-se",
  title: "Practicum approval (SE)",
  intro:
    `As the approver of a student's SE practicum, please fill out this form after reviewing the
     student's written report or attending their talk. A copy is sent to the student, to you, and
     to the program administrators.`,
  audience: [
    "You, as the approver",
    "The student being evaluated",
    "The program administrators",
  ],
  preamble: {
    link: {
      href:
        "https://docs.google.com/document/d/1qjyGz10ngX9Gacarjsgn3QVYh5Q8xtMJp3PkGpnwH2s/edit?tab=t.0",
      label: "Practicum Guidance and Evaluation",
    },
    lead:
      "The practicum (talk or report) is evaluated with the following rubric. All rubric items " +
      "are assessed on a pass/fail scale. To pass the practicum, all rubric items must be passed.",
    bullets: [
      "The talk provides sufficient context to be understandable to the broad software engineering audience in SSSG.",
      "A concrete issue is discussed.",
      "The discussion is grounded in a specific experience of the author.",
      "The discussion is placed in the context of software engineering, established ideas/theory/literature.",
      "The talk reflects on the experience and discusses takeaways for other software engineers.",
      "Interpretation is clearly separated from observations, but grounded in them.",
      "The discussion goes beyond superficial statements and mere truisms (e.g., “testing is useful”) and engages with the specific issue.",
    ],
  },
  sections: [
    {
      title: "Practicum",
      fields: [
        {
          kind: "andrewid",
          id: "approverId",
          label: "Your andrewID",
          required: true,
          row: "who",
          help: "A copy of this approval is sent to you.",
        },
        {
          kind: "andrewid",
          id: "studentId",
          label: "Student andrewID",
          required: true,
          row: "who",
          help: "The student being evaluated, who also receives a copy.",
        },
        {
          kind: "text",
          id: "practicumTitle",
          label: "Practicum title",
          required: true,
          maxLength: 300,
        },
        {
          kind: "radio",
          id: "practicumKind",
          label: "Practicum format",
          required: true,
          options: PRACTICUM_KINDS,
        },
      ],
    },
    {
      title: "Evaluation",
      fields: [
        {
          kind: "paragraph",
          id: "feedback",
          label: "Feedback",
          rows: 6,
          maxLength: 5000,
        },
        {
          kind: "radio",
          id: "approve",
          label: "Do you approve the practicum?",
          required: true,
          options: APPROVE_OPTIONS,
        },
      ],
    },
  ],
  subject: (v) =>
    `[Practicum Approval] ${v.practicumTitle} — ${v.studentId} (${
      v.approve === "yes" ? "approved" : "not approved"
    })`,
  recipients: (v, cfg) =>
    dedupeRecipients([
      ...people(v, ["approverId"], "approver"),
      ...people(v, ["studentId"], "student"),
      ...cfg.admins.map((email) => ({ email, role: "program administrator" })),
    ]),
};

export const forms: Record<string, FormDef> = {
  writing: writingForm,
  ta: taForm,
  "practicum-se": practicumForm,
};
