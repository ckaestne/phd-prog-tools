/**
 * Both forms are plain data. Every field maps to exactly one input, so the
 * renderer, the validator and the email builder can all just walk this list.
 */

import type { Config } from "./config.ts";
import { dedupeEmails, emailFor } from "./people.ts";

export type Field =
  | { kind: "text"; id: string; label: string; required?: boolean; maxLength?: number }
  | { kind: "andrewid"; id: string; label: string; required?: boolean; help?: string }
  | {
    kind: "paragraph";
    id: string;
    label: string;
    required?: boolean;
    help?: string;
    rows?: number;
    maxLength?: number;
  }
  | {
    kind: "radio";
    id: string;
    label: string;
    required?: boolean;
    help?: string;
    options: string[];
  }
  | { kind: "checkbox"; id: string; label: string }
  | { kind: "pdf"; id: string; label: string; help?: string };

export interface Section {
  title: string;
  description?: string;
  fields: Field[];
}

export type Values = Record<string, string>;

export interface FormDef {
  id: string;
  title: string;
  intro: string;
  sections: Section[];
  subject: (v: Values) => string;
  recipients: (v: Values, cfg: Config) => string[];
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
 * The writing form asks for a grade *and* a few sentences on each question.
 * That is just two ordinary fields, so nothing downstream needs to know these
 * belong together.
 */
function rated(id: string, label: string): Field[] {
  return [
    { kind: "radio", id: `${id}_rating`, label, required: true, options: SCALE_4 },
    {
      kind: "paragraph",
      id: `${id}_comment`,
      label: `${label} — comments`,
      rows: 2,
      maxLength: 5000,
    },
  ];
}

// ---------------------------------------------------------------- writing ---

export const writingForm: FormDef = {
  id: "writing",
  title: "Writing Review Form",
  intro: `As an evaluator of a student's writing skills, please fill out this form after reading the
     student's paper. The student and at least two faculty evaluators and one student evaluator
     then meet to discuss the paper. If all evaluators are unanimously in favor, the student
     passes. If the student fails, the evaluators give guidance on the necessary revisions, and
     the student tries again.
     Focus your evaluation on the paper's presentation, not on its technical contents. Most
     questions ask for both a few sentences of comments/suggestions and a grade. Suggestions are
     important for feedback to the student!`,
  sections: [
    {
      title: "Paper",
      fields: [
        { kind: "text", id: "paperTitle", label: "Paper title", required: true, maxLength: 300 },
        {
          kind: "andrewid",
          id: "studentId",
          label: "Student andrewID",
          required: true,
          help: "The student being evaluated. A copy of this review is sent to them.",
        },
        {
          kind: "pdf",
          id: "paper",
          label: "The paper (PDF, optional)",
          help: "Linked from the email rather than attached. Max 30 MB.",
        },
      ],
    },
    {
      title: "Review",
      fields: [
        {
          kind: "andrewid",
          id: "reviewerId",
          label: "Your andrewID",
          required: true,
          help: "A copy of this review is sent to you.",
        },
        {
          kind: "paragraph",
          id: "q1",
          label: "1. What (in your own words) is the main message of the paper?",
          required: true,
          maxLength: 5000,
        },
        {
          kind: "paragraph",
          id: "q2",
          label: "2. What are the paper's strengths?",
          help: "Be as specific as possible and try to mention at least three positive aspects.",
          required: true,
          maxLength: 5000,
        },
        {
          kind: "paragraph",
          id: "q3",
          label: "3. What are the paper's weaknesses?",
          help:
            "Be as specific as possible and try to mention at least three things that could be improved.",
          required: true,
          maxLength: 5000,
        },
        ...rated(
          "q4",
          "4. How clear is the paper to you and how clear will it be to its intended audience?",
        ),
        ...rated(
          "q5",
          "5. How are the abstract and introduction at indicating what is coming later in the paper?",
        ),
        ...rated(
          "q6",
          "6. Is the presentation of background concepts adequate for the intended audience?",
        ),
        ...rated("q7", "7. How well do the conclusions summarize the results of the paper?"),
        ...rated("q8", "8. Is the paper well organized?"),
        ...rated("q9", "9. Do ideas and words flow smoothly at the paragraph level?"),
        ...rated(
          "q10",
          "10. Does the paper have an appropriate balance between technical details and high-level concepts?",
        ),
        ...rated(
          "q11",
          "11. How well does the paper use terminology, equations, pseudocode, figures, and citations?",
        ),
        ...rated("q12", "12. How are the spelling and grammar?"),
        ...rated("q13", "13. Your overall evaluation"),
        { kind: "checkbox", id: "passVote", label: "I vote to PASS this paper" },
      ],
    },
  ],
  subject: (v) => `[Writing Review] ${v.paperTitle} — reviewed by ${v.reviewerId}`,
  recipients: (v, cfg) =>
    dedupeEmails([emailFor(v.reviewerId), emailFor(v.studentId), ...cfg.adminsWriting]),
};

// --------------------------------------------------------------------- ta ---

function taRating(id: string, label: string, help: string): Field {
  return { kind: "radio", id, label, help, options: [...SCALE_5, NO_BASIS] };
}

export const taForm: FormDef = {
  id: "ta",
  title: "Faculty TA Evaluation Form",
  intro:
    `This form provides feedback to the student in their role as TA. Please include constructive
     comments, both positive and negative, about the TA's performance, with an aim toward helping
     them improve these skills. Please skip any items that are not applicable or where you have
     insufficient information to evaluate the student.`,
  sections: [
    {
      title: "Course",
      fields: [
        {
          kind: "andrewid",
          id: "instructorId",
          label: "Your andrewID",
          required: true,
          help: "A copy of this evaluation is sent to you.",
        },
        {
          kind: "andrewid",
          id: "studentId",
          label: "Student andrewID",
          required: true,
          help: "The TA being evaluated.",
        },
        {
          kind: "andrewid",
          id: "advisorId",
          label: "Advisor andrewID",
          required: true,
          help: "The student's advisor, who also receives a copy.",
        },
        { kind: "text", id: "courseNumber", label: "Course number", required: true, maxLength: 40 },
        { kind: "text", id: "courseTitle", label: "Course title", required: true, maxLength: 200 },
        {
          kind: "radio",
          id: "semester",
          label: "Semester taught",
          required: true,
          options: ["Spring", "Fall", "Summer", "CASOS Summer Institute"],
        },
        { kind: "text", id: "year", label: "Semester year", required: true, maxLength: 4 },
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
    dedupeEmails([
      emailFor(v.instructorId),
      emailFor(v.studentId),
      emailFor(v.advisorId),
      ...cfg.adminsTa,
    ]),
};

export const forms: Record<string, FormDef> = {
  writing: writingForm,
  ta: taForm,
};
