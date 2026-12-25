import { jsPDF } from "jspdf";

export interface CredentialSlip {
  user_id: string;
  user_code: string;
  login_email: string;
  full_name: string;
  role: string;
  contact_email?: string | null;
  study_year?: string | null;
  section?: string | null;
  temp_password: string;
}

export interface ParsedAccountRow {
  full_name: string;
  contact_email: string;
  study_year: string;
  section: string;
}

// Neutralizes spreadsheet formula injection when exporting CSV values.
function csvCell(value: string | null | undefined): string {
  const raw = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

// Downloads a one-time CSV containing newly issued user IDs and temporary passwords.
export function downloadCredentialsCsv(slips: CredentialSlip[], filename = "learnflow-accounts.csv") {
  const header = ["Full Name", "Role", "User ID", "Login Email", "Contact Email", "Year", "Section", "Temporary Password"];
  const lines = [
    header.map(csvCell).join(","),
    ...slips.map((s) =>
      [
        s.full_name,
        s.role,
        s.user_code,
        s.login_email,
        s.contact_email ?? "",
        s.study_year ?? "",
        s.section ?? "",
        s.temp_password,
      ]
        .map(csvCell)
        .join(",")
    ),
  ];

  const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Downloads printable A4 credential slips (4 slips per page) via jsPDF.
export function downloadCredentialsPdf(slips: CredentialSlip[], filename = "learnflow-credential-slips.pdf") {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = 210;
  const marginX = 14;
  const cardWidth = pageWidth - marginX * 2;
  const cardHeight = 60;
  const gap = 8;

  slips.forEach((slip, index) => {
    const posOnPage = index % 4;
    if (index > 0 && posOnPage === 0) {
      doc.addPage();
    }
    const y = 16 + posOnPage * (cardHeight + gap);

    doc.setDrawColor(180, 192, 212);
    doc.setFillColor(248, 250, 253);
    doc.roundedRect(marginX, y, cardWidth, cardHeight, 3, 3, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(22, 42, 82);
    doc.text("LearnFlow Account Credential Slip", marginX + 6, y + 9);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(95, 108, 128);
    doc.text("One-time temporary password — you will be asked to change it on first sign-in.", marginX + 6, y + 15);

    doc.setFontSize(10);
    doc.setTextColor(20, 28, 40);
    doc.setFont("helvetica", "bold");
    doc.text(`Name:`, marginX + 6, y + 25);
    doc.setFont("helvetica", "normal");
    doc.text(slip.full_name, marginX + 34, y + 25);

    doc.setFont("helvetica", "bold");
    doc.text(`Role:`, marginX + 115, y + 25);
    doc.setFont("helvetica", "normal");
    doc.text(slip.role.replace("_", " "), marginX + 132, y + 25);

    doc.setFont("helvetica", "bold");
    doc.text(`User ID:`, marginX + 6, y + 34);
    doc.setFont("courier", "bold");
    doc.setTextColor(29, 78, 216);
    doc.text(slip.user_code, marginX + 34, y + 34);

    doc.setTextColor(20, 28, 40);
    doc.setFont("helvetica", "bold");
    doc.text(`Login Email:`, marginX + 6, y + 43);
    doc.setFont("courier", "normal");
    doc.text(slip.login_email, marginX + 34, y + 43);

    doc.setFont("helvetica", "bold");
    doc.text(`Temp Password:`, marginX + 6, y + 52);
    doc.setFont("courier", "bold");
    doc.setTextColor(153, 27, 27);
    doc.text(slip.temp_password, marginX + 38, y + 52);

    if (slip.study_year || slip.section) {
      doc.setTextColor(95, 108, 128);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.text(
        [slip.study_year ? `Year ${slip.study_year}` : "", slip.section ? `Section ${slip.section}` : ""]
          .filter(Boolean)
          .join(" · "),
        marginX + 115,
        y + 52
      );
    }
  });

  doc.save(filename);
}

// Downloads a blank CSV template for department-head account requests.
export function downloadAccountRequestTemplate() {
  const header = "full_name,contact_email,study_year,section";
  const example = '"Abebe Kebede","abebe@example.com","1","A"';
  const blob = new Blob([`${header}\r\n${example}\r\n`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "learnflow-account-request-template.csv";
  a.click();
  URL.revokeObjectURL(url);
}

// Parses a single RFC-4180 CSV line supporting quoted fields and escaped quotes.
function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

// Parses CSV text into validated account request rows (max 200 rows).
export function parseAccountRequestCsv(csvText: string): ParsedAccountRow[] {
  const rawLines = csvText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (rawLines.length === 0) return [];

  const firstCells = parseCsvLine(rawLines[0]).map((c) => c.toLowerCase());
  const hasHeader = firstCells.some((c) => c.includes("name") || c.includes("email"));
  const startIdx = hasHeader ? 1 : 0;

  const nameIdx = hasHeader ? Math.max(0, firstCells.findIndex((c) => c.includes("name"))) : 0;
  const emailIdx = hasHeader ? firstCells.findIndex((c) => c.includes("email")) : 1;
  const yearIdx = hasHeader ? firstCells.findIndex((c) => c.includes("year")) : 2;
  const sectionIdx = hasHeader ? firstCells.findIndex((c) => c.includes("section")) : 3;

  const rows: ParsedAccountRow[] = [];
  for (let i = startIdx; i < rawLines.length && rows.length < 200; i++) {
    const cols = parseCsvLine(rawLines[i]);
    const fullName = (cols[nameIdx] ?? "").trim();
    if (!fullName) continue;
    rows.push({
      full_name: fullName,
      contact_email: emailIdx >= 0 ? (cols[emailIdx] ?? "").trim() : "",
      study_year: yearIdx >= 0 ? (cols[yearIdx] ?? "").trim() : "",
      section: sectionIdx >= 0 ? (cols[sectionIdx] ?? "").trim() : "",
    });
  }
  return rows;
}
