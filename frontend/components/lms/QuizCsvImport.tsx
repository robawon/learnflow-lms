"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/api/client";

const CSV_HEADERS = [
  "type",
  "prompt",
  "points",
  "topic",
  "difficulty",
  "explanation",
  "option_a",
  "option_b",
  "option_c",
  "option_d",
  "correct",
  "answer_value",
  "tolerance",
  "accepted_answers",
];

const CSV_TEMPLATE = [
  CSV_HEADERS.join(","),
  'single_choice,"Which planet is known as the Red Planet?",1,Space,easy,"Mars is often called the Red Planet.",Mars,Venus,Jupiter,Saturn,a,,,',
  'true_false,"The Earth orbits the Sun.",1,Astronomy,easy,,True,False,,,true,,,',
  'short_answer,"What is the capital of France?",2,Geography,medium,Paris is the capital city.,,,,,,,,"Paris|City of Light"',
].join("\r\n");

type CsvRow = {
  line: number;
  cells: string[];
};

type ImportQuestion = Record<string, unknown>;

const SUPPORTED_TYPES = new Set([
  "single_choice",
  "multi_select",
  "true_false",
  "short_answer",
  "numeric",
]);

function parseCsv(text: string): CsvRow[] {
  const rows: CsvRow[] = [];
  let cells: string[] = [];
  let cell = "";
  let inQuotes = false;
  let quoteClosed = false;
  let line = 1;
  let rowLine = 1;

  const finishCell = () => {
    cells.push(cell);
    cell = "";
    quoteClosed = false;
  };
  const finishRow = () => {
    finishCell();
    rows.push({ line: rowLine, cells });
    cells = [];
    rowLine = line + 1;
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
          quoteClosed = true;
        }
      } else {
        cell += char;
        if (char === "\n") line += 1;
        else if (char === "\r" && text[i + 1] !== "\n") line += 1;
      }
      continue;
    }

    if (quoteClosed && char !== "," && char !== "\r" && char !== "\n" && char.trim() !== "") {
      throw new Error(`Row ${rowLine}: unexpected character after a quoted value`);
    }
    if (char === '"') {
      if (cell.length > 0 || quoteClosed) {
        throw new Error(`Row ${rowLine}: misplaced quote`);
      }
      inQuotes = true;
    } else if (char === ",") {
      finishCell();
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      finishRow();
      line += 1;
      rowLine = line;
    } else if (!quoteClosed || char.trim() !== "") {
      cell += char;
    }
  }

  if (inQuotes) throw new Error(`Row ${rowLine}: missing closing quote`);
  if (cells.length > 0 || cell.length > 0 || quoteClosed) finishRow();
  return rows;
}

function parseQuestion(row: CsvRow, columns: Map<string, number>): { question?: ImportQuestion; errors: string[] } {
  const errors: string[] = [];
  const value = (name: string) => row.cells[columns.get(name) ?? -1]?.trim() ?? "";
  const type = value("type").toLowerCase();
  const prompt = value("prompt");
  const pointsText = value("points");
  const difficultyText = value("difficulty").toLowerCase() || "medium";
  const points = pointsText ? Number(pointsText) : 1;

  if (!SUPPORTED_TYPES.has(type)) {
    errors.push(`Row ${row.line}: unsupported type "${value("type") || "(empty)"}"`);
  }
  if (!prompt) errors.push(`Row ${row.line}: prompt is required`);
  if (!Number.isFinite(points) || points < 0) errors.push(`Row ${row.line}: points must be a non-negative number`);
  if (!["easy", "medium", "hard"].includes(difficultyText)) {
    errors.push(`Row ${row.line}: difficulty must be easy, medium, or hard`);
  }

  const body: ImportQuestion = {
    prompt,
    question_type: type,
    points,
    topic: value("topic") || null,
    difficulty: difficultyText,
    explanation: value("explanation") || null,
    options: [],
    answer_key: {},
  };

  if (type === "single_choice" || type === "multi_select") {
    const labels = ["option_a", "option_b", "option_c", "option_d"].map(value);
    const nonEmptyOptions = labels.filter(Boolean);
    if (nonEmptyOptions.length < 2) {
      errors.push(`Row ${row.line}: at least two options are required`);
    }

    const correctText = value("correct");
    const correctLetters = correctText
      .split(/[|,]/)
      .map((letter) => letter.trim().toLowerCase())
      .filter(Boolean);
    const validLetters = new Set(["a", "b", "c", "d"]);
    if (correctLetters.length === 0) {
      errors.push(`Row ${row.line}: correct option is required`);
    } else if (correctLetters.some((letter) => !validLetters.has(letter))) {
      errors.push(`Row ${row.line}: correct must use option letters a, b, c, or d`);
    } else if (correctLetters.some((letter) => !labels[letter.charCodeAt(0) - 97])) {
      errors.push(`Row ${row.line}: correct option must refer to a non-empty option`);
    }
    if (new Set(correctLetters).size !== correctLetters.length) {
      errors.push(`Row ${row.line}: correct options cannot be repeated`);
    }
    if (type === "single_choice" && correctLetters.length > 1) {
      errors.push(`Row ${row.line}: single_choice requires exactly one correct option`);
    }

    body.options = labels
      .map((label, index) => ({
        label,
        is_correct: correctLetters.includes(String.fromCharCode(97 + index)),
      }))
      .filter((option) => option.label.length > 0);
  } else if (type === "true_false") {
    const correct = value("correct").toLowerCase();
    if (correct !== "true" && correct !== "false") {
      errors.push(`Row ${row.line}: correct must be true or false`);
    }
    body.answer_key = { value: correct === "true" };
  } else if (type === "short_answer") {
    const accepted = value("accepted_answers")
      .split("|")
      .map((answer) => answer.trim())
      .filter(Boolean);
    if (accepted.length === 0) errors.push(`Row ${row.line}: accepted_answers is required`);
    body.answer_key = { accepted, case_sensitive: false, match_mode: "exact" };
  } else if (type === "numeric") {
    const answerText = value("answer_value");
    const toleranceText = value("tolerance");
    const answer = Number(answerText);
    const tolerance = toleranceText ? Number(toleranceText) : 0;
    if (!answerText || !Number.isFinite(answer)) {
      errors.push(`Row ${row.line}: answer_value must be a number`);
    }
    if (!Number.isFinite(tolerance) || tolerance < 0) {
      errors.push(`Row ${row.line}: tolerance must be a non-negative number`);
    }
    body.answer_key = { value: answer, tolerance, unit: null };
  }

  return errors.length > 0 ? { errors } : { question: body, errors };
}

export default function QuizCsvImport({
  quizId,
  readOnly,
  onImported,
}: {
  quizId: string;
  readOnly: boolean;
  onImported: () => Promise<void>;
}) {
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function downloadTemplate() {
    const blob = new Blob([CSV_TEMPLATE], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "quiz-questions-template.csv";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    setErrors([]);
    setNotice(null);
    if (!file || readOnly) return;

    setBusy(true);
    try {
      const rows = parseCsv((await file.text()).replace(/^\uFEFF/, ""));
      if (rows.length === 0) throw new Error("The CSV file is empty");

      const headers = rows[0].cells.map((header) => header.trim().toLowerCase());
      const columns = new Map(headers.map((header, index) => [header, index]));
      const headerErrors = CSV_HEADERS
        .filter((header) => !columns.has(header))
        .map((header) => `Row 1: missing required column "${header}"`);
      const duplicateHeaders = headers.filter((header, index) => headers.indexOf(header) !== index);
      duplicateHeaders.forEach((header) => headerErrors.push(`Row 1: duplicate column "${header}"`));
      if (headerErrors.length > 0) {
        setErrors(headerErrors);
        return;
      }

      const questions: ImportQuestion[] = [];
      const validationErrors: string[] = [];
      rows.slice(1).forEach((row) => {
        if (row.cells.every((cell) => cell.trim() === "")) return;
        if (row.cells.length > headers.length) {
          validationErrors.push(`Row ${row.line}: has more values than the header`);
          return;
        }
        const result = parseQuestion(row, columns);
        validationErrors.push(...result.errors);
        if (result.question) questions.push(result.question);
      });

      if (questions.length === 0 && validationErrors.length === 0) {
        validationErrors.push("No question rows found");
      }
      if (validationErrors.length > 0) {
        setErrors(validationErrors);
        return;
      }

      let imported = 0;
      for (const body of questions) {
        try {
          await apiFetch(`/quizzes/${quizId}/questions`, {
            method: "POST",
            body: JSON.stringify(body),
          });
          imported += 1;
        } catch (error) {
          const message = error instanceof Error ? error.message : "Could not import questions";
          if (imported > 0) {
            try {
              await onImported();
            } catch (refreshError) {
              const refreshMessage =
                refreshError instanceof Error ? refreshError.message : "Could not refresh the quiz";
              setErrors([`Imported ${imported} questions before import failed: ${message}. Refresh failed: ${refreshMessage}`]);
              return;
            }
            setErrors([`Imported ${imported} questions before import failed: ${message}`]);
          } else {
            setErrors([message]);
          }
          return;
        }
      }

      try {
        await onImported();
      } catch (error) {
        const message = error instanceof Error ? error.message : "Could not refresh the quiz";
        setErrors([`Imported ${imported} questions, but could not refresh the quiz: ${message}`]);
        return;
      }
      setNotice(`${imported} questions imported.`);
    } catch (error) {
      setErrors([error instanceof Error ? error.message : "Could not read the CSV file"]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-main">Import questions from CSV</h2>
        <button type="button" onClick={downloadTemplate} className="btn-ghost text-sm">
          Download CSV template
        </button>
      </div>
      <label className="block text-sm text-muted">
        Select a CSV file
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={handleFileChange}
          disabled={readOnly || busy}
          className="input mt-1"
        />
      </label>
      <p className="text-xs text-muted">
        Use a, b, c, or d in correct; separate multiple correct options and accepted answers with |.
      </p>
      {busy && <p className="text-sm text-muted">Importing questions...</p>}
      {notice && <p className="text-sm text-emerald-700">{notice}</p>}
      {errors.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-red-600" role="alert">
          {errors.map((error, index) => (
            <li key={`${index}-${error}`}>{error}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
