import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGradebookCsv,
  escapeCsvCell,
  filterGradebookStudents,
  getAssignmentCellStatus,
  getStudentGradebookSummary,
  type GradebookPayload,
} from "../src/services/gradebookCsv.service";

const NOW = new Date("2026-06-15T12:00:00.000Z").getTime();

function createFixture(): GradebookPayload {
  return {
    course: {
      id: "course-1",
      title: "Algorithms & Data Structures",
      status: "published",
    },
    total_lessons: 4,
    assignments: [
      { id: "a1", title: "Lab 1: Sorting", due_at: "2026-06-01T12:00:00.000Z", max_score: 100 },
      { id: "a2", title: 'Lab 2: "Trees", Graphs', due_at: "2026-06-25T12:00:00.000Z", max_score: 50 },
    ],
    students: [
      {
        student_id: "u1",
        full_name: "Alice Johnson",
        email: "alice@example.edu",
        user_code: "STU-1001",
        study_year: "Year 2",
        section: "A",
        enrollment_status: "active",
        completed_lessons: 4,
        total_lessons: 4,
        average_percent: 94,
        submissions: {
          a1: { id: "s1", score: 95, submitted_at: "2026-05-30T10:00:00Z", graded_at: "2026-05-31T10:00:00Z" },
          a2: { id: "s2", score: 46, submitted_at: "2026-06-10T10:00:00Z", graded_at: "2026-06-11T10:00:00Z" },
        },
      },
      {
        student_id: "u2",
        full_name: "Bob, Smith",
        email: "bob@example.edu",
        user_code: "STU-1002",
        study_year: "Year 2",
        section: "B",
        enrollment_status: "active",
        completed_lessons: 2,
        total_lessons: 4,
        average_percent: 80,
        submissions: {
          a1: { id: "s3", score: 80, submitted_at: "2026-05-31T10:00:00Z", graded_at: "2026-06-01T10:00:00Z" },
          a2: { id: "s4", score: null, submitted_at: "2026-06-14T10:00:00Z", graded_at: null },
        },
      },
      {
        student_id: "u3",
        full_name: '=CMD|\' /C calc\'!A0',
        email: "+evil@example.edu",
        user_code: "-STU-1003",
        study_year: "Year 3",
        section: "A",
        enrollment_status: "active",
        completed_lessons: 1,
        total_lessons: 4,
        average_percent: null,
        submissions: {},
      },
      {
        student_id: "u4",
        full_name: "@Diana\nLineBreak",
        email: "diana@example.edu",
        user_code: "STU-1004",
        study_year: null,
        section: null,
        enrollment_status: "active",
        completed_lessons: 0,
        total_lessons: 4,
        average_percent: null,
        submissions: {
          a1: { id: "s5", score: null, submitted_at: "2026-06-01T08:00:00Z", graded_at: null },
        },
      },
    ],
  };
}

test("escapeCsvCell neutralizes formula injection and escapes RFC 4180 special characters", () => {
  assert.equal(escapeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell("+1+2"), "'+1+2");
  assert.equal(escapeCsvCell("-cmd"), "'-cmd");
  assert.equal(escapeCsvCell("@mention"), "'@mention");
  assert.equal(escapeCsvCell("\tformula"), "'\tformula");
  assert.equal(escapeCsvCell("\rformula"), "\"'\rformula\"");
  assert.equal(escapeCsvCell("  =SUM(A1:A2)"), "'  =SUM(A1:A2)");
  assert.equal(escapeCsvCell('Smith, "Bob"'), '"Smith, ""Bob"""');
  assert.equal(escapeCsvCell("Line1\nLine2"), '"Line1\nLine2"');
  assert.equal(escapeCsvCell("=A1,\"test\""), '"\'=A1,""test"""');
  assert.equal(escapeCsvCell(null), "");
  assert.equal(escapeCsvCell(95), "95");
});

test("filterGradebookStudents searches by name, ID, and email case-insensitively without mutating input", () => {
  const fixture = createFixture();
  const originalIds = fixture.students.map((s) => s.student_id);

  assert.deepEqual(
    filterGradebookStudents(fixture.students, fixture.assignments, { q: "alice" }, NOW).map((s) => s.student_id),
    ["u1"]
  );
  assert.deepEqual(
    filterGradebookStudents(fixture.students, fixture.assignments, { q: "stu-1002" }, NOW).map((s) => s.student_id),
    ["u2"]
  );
  assert.deepEqual(
    filterGradebookStudents(fixture.students, fixture.assignments, { q: "DIANA@EXAMPLE.EDU" }, NOW).map((s) => s.student_id),
    ["u4"]
  );

  // Original order and data remain untouched
  assert.deepEqual(
    fixture.students.map((s) => s.student_id),
    originalIds
  );
});

test("filterGradebookStudents filters by academic year, section, completion status, and combinations", () => {
  const fixture = createFixture();

  assert.deepEqual(
    filterGradebookStudents(fixture.students, fixture.assignments, { year: "Year 2" }, NOW).map((s) => s.student_id),
    ["u1", "u2"]
  );
  assert.deepEqual(
    filterGradebookStudents(fixture.students, fixture.assignments, { year: "__unassigned__" }, NOW).map((s) => s.student_id),
    ["u4"]
  );
  assert.deepEqual(
    filterGradebookStudents(fixture.students, fixture.assignments, { section: "A" }, NOW).map((s) => s.student_id),
    ["u1", "u3"]
  );
  assert.deepEqual(
    filterGradebookStudents(fixture.students, fixture.assignments, { completion: "completed" }, NOW).map((s) => s.student_id),
    ["u1"]
  );
  assert.deepEqual(
    filterGradebookStudents(fixture.students, fixture.assignments, { completion: "incomplete" }, NOW).map((s) => s.student_id),
    ["u2", "u3", "u4"]
  );
  assert.deepEqual(
    filterGradebookStudents(fixture.students, fixture.assignments, { completion: "missing" }, NOW).map((s) => s.student_id),
    ["u3", "u4"]
  );
  assert.deepEqual(
    filterGradebookStudents(fixture.students, fixture.assignments, { completion: "ungraded" }, NOW).map((s) => s.student_id),
    ["u2", "u4"]
  );

  // Combined search + year + section + completion
  assert.deepEqual(
    filterGradebookStudents(
      fixture.students,
      fixture.assignments,
      { q: "example.edu", year: "Year 2", section: "B", completion: "ungraded" },
      NOW
    ).map((s) => s.student_id),
    ["u2"]
  );
});

test("submission cell status cleanly separates graded, ungraded, missing (past due), and not_submitted (upcoming)", () => {
  const fixture = createFixture();
  const [lab1, lab2] = fixture.assignments;

  assert.equal(getAssignmentCellStatus(fixture.students[0].submissions.a1, lab1, NOW), "graded");
  assert.equal(getAssignmentCellStatus(fixture.students[1].submissions.a2, lab2, NOW), "ungraded");
  assert.equal(getAssignmentCellStatus(fixture.students[2].submissions.a1, lab1, NOW), "missing");
  assert.equal(getAssignmentCellStatus(fixture.students[2].submissions.a2, lab2, NOW), "not_submitted");

  const dianaSummary = getStudentGradebookSummary(fixture.students[3], fixture.assignments, NOW);
  assert.equal(dianaSummary.ungradedCount, 1);
  assert.equal(dianaSummary.missingCount, 1);
  assert.equal(dianaSummary.gradingStatus, "1 Missing, 1 Ungraded");
});

test("buildGradebookCsv exports complete and filtered gradebooks safely", () => {
  const fixture = createFixture();
  const full = buildGradebookCsv(fixture, {}, NOW);

  assert.equal(full.filename, "algorithms-data-structures-gradebook.csv");
  assert.equal(full.rowCount, 4);
  assert.ok(full.csv.includes('"Lab 2: ""Trees"", Graphs (Score / 50)"'));
  assert.ok(full.csv.includes("'=CMD|' /C calc'!A0"));
  assert.ok(full.csv.includes("'+evil@example.edu"));
  assert.ok(full.csv.includes("'-STU-1003"));
  assert.ok(full.csv.includes('"\'@Diana\nLineBreak"'));
  assert.ok(full.csv.includes('"Bob, Smith"'));
  assert.ok(full.csv.includes("1 Missing, 1 Ungraded"));

  const filtered = buildGradebookCsv(fixture, { year: "Year 2", section: "A" }, NOW);
  assert.equal(filtered.rowCount, 1);
  assert.equal(filtered.csv.split("\r\n").length, 2);
  assert.ok(filtered.csv.includes("Alice Johnson"));
  assert.ok(!filtered.csv.includes("Bob, Smith"));
});
