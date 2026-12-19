"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AuthCard from "@/components/ui/AuthCard";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import PendingApprovalModal from "@/components/ui/PendingApprovalModal";
import { apiFetch, uploadViaSignedUrl } from "@/lib/api/client";
import { createClient } from "@/lib/supabase/client";
import type { RequestedRole } from "@/lib/types";

// Computes password strength score (0-4) and user-facing strength hint.
function getPasswordStrength(password: string): { score: number; label: string; color: string; hint: string } {
  if (!password) {
    return {
      score: 0,
      label: "",
      color: "bg-border",
      hint: "Use at least 8 characters with uppercase, lowercase, and numbers.",
    };
  }
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  if (score <= 1) {
    return { score: 1, label: "Weak", color: "bg-danger", hint: "Add uppercase letters, numbers, or symbols." };
  }
  if (score === 2) {
    return { score: 2, label: "Fair", color: "bg-warning", hint: "Add numbers or special characters for stronger security." };
  }
  if (score === 3) {
    return { score: 3, label: "Good", color: "bg-primary", hint: "Strong password. Ready to go!" };
  }
  return { score: 4, label: "Strong", color: "bg-success", hint: "Excellent password strength." };
}

// Two-step registration page where the user selects Student or Instructor (admin-reviewed).
export default function RegisterPage({ searchParams }: { searchParams: { error?: string } }) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [requestedRole, setRequestedRole] = useState<RequestedRole>("student");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(searchParams.error ?? "");
  const [submittedPending, setSubmittedPending] = useState<{
    email: string;
    needsEmailConfirm: boolean;
  } | null>(null);

  // Common fields
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [department, setDepartment] = useState("");

  // Student-only optional field
  const [studyYear, setStudyYear] = useState("");

  // Instructor-only fields
  const [institution, setInstitution] = useState("");
  const [qualifications, setQualifications] = useState("");
  const [bio, setBio] = useState("");
  const [reason, setReason] = useState("");
  const [cvFile, setCvFile] = useState<File | null>(null);

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  // Selects Student or Instructor in step 1 and advances to step 2.
  function chooseRole(role: RequestedRole) {
    setRequestedRole(role);
    setErrorMsg("");
    setStep(2);
  }

  // Validates CV file selection to PDF under 10 MB.
  function handleCvChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setCvFile(null);
      return;
    }
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setErrorMsg("Please upload your CV as a PDF file (.pdf).");
      e.target.value = "";
      setCvFile(null);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg("CV file must be 10 MB or smaller.");
      e.target.value = "";
      setCvFile(null);
      return;
    }
    setErrorMsg("");
    setCvFile(file);
  }

  // Submits registration to Supabase Auth with requested_role metadata (never role),
  // optionally uploads instructor CV when session is active, and routes appropriately.
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");

    if (password.length < 6) {
      setErrorMsg("Password must be at least 6 characters.");
      return;
    }

    if (requestedRole === "instructor") {
      if (!institution.trim() || !department.trim() || !qualifications.trim() || !bio.trim()) {
        setErrorMsg("Please fill in your institution, department, qualifications, and short bio.");
        return;
      }
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    if (!supabaseUrl || supabaseUrl.includes("placeholder.supabase.co")) {
      setErrorMsg(
        "Supabase is not connected yet. Add SUPABASE_URL and SUPABASE_ANON_KEY in AI Studio Secrets and reload."
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();

      const metadata =
        requestedRole === "instructor"
          ? {
              full_name: fullName.trim(),
              requested_role: "instructor" as const,
              institution: institution.trim(),
              department: department.trim(),
              qualifications: qualifications.trim(),
              bio: bio.trim(),
              reason: reason.trim() || undefined,
            }
          : {
              full_name: fullName.trim(),
              requested_role: "student" as const,
              department: department.trim() || undefined,
              study_year: studyYear.trim() || undefined,
            };

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: metadata,
        },
      });

      if (error) {
        setErrorMsg(error.message);
        setLoading(false);
        return;
      }

      // If email confirmation is OFF, Supabase issues a session immediately.
      if (data.session) {
        const accessToken = data.session.access_token;

        if (requestedRole === "instructor") {
          if (cvFile) {
            try {
              const uploaded = await uploadViaSignedUrl({
                bucket: "instructor-cvs",
                file: cvFile,
                token: accessToken,
              });
              await apiFetch("/me/instructor-application/cv", {
                method: "PATCH",
                token: accessToken,
                body: JSON.stringify({ cv_path: uploaded.path }),
              });
            } catch (uploadErr) {
              // Application was still created; proceed to the waiting-for-approval pop-out.
              console.warn("Deferred CV upload:", uploadErr);
            }
          }

          // Clear the pending session so the instructor stays signed out until an admin approves the account.
          await supabase.auth.signOut().catch(() => {});
          await fetch("/auth/signout", {
            method: "POST",
            headers: { Accept: "application/json" },
            credentials: "same-origin",
          }).catch(() => {});
          setSubmittedPending({ email: email.trim(), needsEmailConfirm: false });
          return;
        }

        try {
          await fetch("/auth/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({ access_token: accessToken }),
          });
        } catch {
          // Proceed when browser cookie storage is already active.
        }

        window.location.assign("/dashboard");
        return;
      }

      // If email confirmation is ON, trigger already created profile & instructor_application row from metadata.
      if (requestedRole === "instructor") {
        setSubmittedPending({ email: email.trim(), needsEmailConfirm: true });
        return;
      }

      router.push(
        `/login?msg=${encodeURIComponent("Check your email to confirm your account, then sign in.")}`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not complete registration.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title={step === 1 ? "Choose your path" : requestedRole === "instructor" ? "Instructor Application" : "Student Registration"}
      subtitle={
        step === 1
          ? "Select how you plan to use LearnFlow to tailor your setup."
          : requestedRole === "instructor"
            ? "Submit your credentials for administrator review before creating courses."
            : "Create your student account and unlock the adaptive study planner immediately."
      }
      footerText="Already have an account?"
      footerLinkText="Log in"
      footerLinkHref="/login"
      notice={
        requestedRole === "instructor"
          ? "Instructor accounts remain pending until verified by a LearnFlow administrator."
          : "Student accounts are activated right away."
      }
    >
      <Flash error={errorMsg || undefined} />

      {step === 1 ? (
        <div className="mt-4 space-y-3.5">
          <button
            type="button"
            onClick={() => chooseRole("student")}
            className="w-full text-left rounded-2xl border-2 border-border bg-surface-2/40 p-5 transition hover:border-primary hover:bg-primary-subtle/40 group"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block rounded-full bg-primary-subtle px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">
                  Instant Access
                </span>
                <h2 className="mt-2 font-serif text-lg font-bold text-main group-hover:text-primary transition">
                  I am a Student
                </h2>
                <p className="mt-1 text-xs text-muted leading-relaxed">
                  Enroll in courses, submit assignments, track lesson progress, and build adaptive study plans.
                </p>
              </div>
              <span className="text-xl font-bold text-primary transition-transform group-hover:translate-x-1">&rarr;</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => chooseRole("instructor")}
            className="w-full text-left rounded-2xl border-2 border-border bg-surface-2/40 p-5 transition hover:border-accent hover:bg-accent-subtle/40 group"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block rounded-full bg-accent-subtle px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent">
                  Admin Reviewed
                </span>
                <h2 className="mt-2 font-serif text-lg font-bold text-main group-hover:text-accent transition">
                  I am an Instructor
                </h2>
                <p className="mt-1 text-xs text-muted leading-relaxed">
                  Author courses, publish lessons, upload materials, and grade work. Instructor accounts are reviewed by an administrator before you can teach.
                </p>
              </div>
              <span className="text-xl font-bold text-accent transition-transform group-hover:translate-x-1">&rarr;</span>
            </div>
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-border bg-surface-2/60 px-3 py-2 text-xs">
            <span className="font-semibold text-main capitalize">Role: {requestedRole}</span>
            <button
              type="button"
              onClick={() => setStep(1)}
              className="font-semibold text-primary hover:underline"
            >
              Change choice
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
              Full name *
            </label>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Alex Morgan"
              required
              className="input"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
              Email address *
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex@university.edu"
              required
              className="input"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
              Password *
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                minLength={6}
                required
                className="input pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-muted hover:text-main"
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            {/* Password strength indicator */}
            <div className="mt-2 space-y-1">
              <div className="flex gap-1 h-1.5">
                {[1, 2, 3, 4].map((level) => (
                  <div
                    key={level}
                    className={`flex-1 rounded-full transition-colors ${
                      strength.score >= level ? strength.color : "bg-border"
                    }`}
                  />
                ))}
              </div>
              <p className="text-[11px] text-muted">
                {strength.label ? <span className="font-semibold text-main">{strength.label}: </span> : null}
                {strength.hint}
              </p>
            </div>
          </div>

          {requestedRole === "student" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
                  Department (optional)
                </label>
                <input
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="Computer Science"
                  className="input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
                  Year / Level (optional)
                </label>
                <input
                  value={studyYear}
                  onChange={(e) => setStudyYear(e.target.value)}
                  placeholder="Year 2"
                  className="input"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3 border-t border-border pt-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
                    Institution *
                  </label>
                  <input
                    value={institution}
                    onChange={(e) => setInstitution(e.target.value)}
                    placeholder="University / Organization"
                    required
                    className="input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
                    Department *
                  </label>
                  <input
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="e.g. Computer Science"
                    required
                    className="input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
                  Field or qualifications *
                </label>
                <input
                  value={qualifications}
                  onChange={(e) => setQualifications(e.target.value)}
                  placeholder="e.g. MSc Data Science, 5 years teaching experience"
                  required
                  className="input"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
                  Short bio *
                </label>
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  rows={2}
                  placeholder="Summarize your teaching background and subject expertise..."
                  required
                  className="input"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
                  Reason for teaching (optional)
                </label>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={2}
                  placeholder="Which courses do you hope to offer on LearnFlow?"
                  className="input"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
                  CV upload (optional, PDF max 10 MB)
                </label>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleCvChange}
                  className="block w-full text-xs text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-surface-2 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-main hover:file:bg-primary-subtle"
                />
                {cvFile && (
                  <p className="mt-1 text-[11px] text-success">Selected: {cvFile.name}</p>
                )}
              </div>
            </div>
          )}

          <div className="pt-2">
            <GlowButton
              variant={requestedRole === "instructor" ? "accent" : "primary"}
              size="lg"
              className="w-full"
              disabled={loading}
            >
              <span>
                {loading
                  ? "Submitting..."
                  : requestedRole === "instructor"
                    ? "Submit instructor application"
                    : "Create student account"}
              </span>
              {!loading && <span aria-hidden="true">&rarr;</span>}
            </GlowButton>
          </div>
        </form>
      )}

      <PendingApprovalModal
        open={Boolean(submittedPending)}
        title="Waiting for admin's approval"
        message="Your instructor application has been submitted successfully. Please wait for an administrator to review and approve your account before signing in."
        email={submittedPending?.email}
        detail={
          submittedPending?.needsEmailConfirm
            ? "We also sent a confirmation link to your email address. Please confirm your email while waiting for approval."
            : "Once an administrator approves your account, you can sign in on the login page to start creating courses."
        }
        primaryHref="/login?status=pending"
        primaryLabel="Go to sign in"
      />
    </AuthCard>
  );
}
