"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import StatusBadge from "@/components/ui/StatusBadge";
import { apiFetch, uploadViaSignedUrl } from "@/lib/api/client";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";

// Client profile editor: lets the signed-in user update profile fields, upload an avatar, and change password.
export default function ProfileEditor({ initialProfile }: { initialProfile: Profile }) {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile>(initialProfile);
  const [fullName, setFullName] = useState(initialProfile.full_name);
  const [department, setDepartment] = useState(initialProfile.department ?? "");
  const [studyYear, setStudyYear] = useState(initialProfile.study_year ?? "");
  const [bio, setBio] = useState(initialProfile.bio ?? "");

  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const initials =
    profile.full_name
      .split(" ")
      .map((n) => n[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "U";

  // Uploads an image to the private avatars bucket via signed upload URL and updates profile.avatar_url.
  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setMsg("");
    setError("");

    if (!file.type.startsWith("image/")) {
      setError("Please select an image file (PNG, JPG, or WebP).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Avatar image must be 5 MB or smaller.");
      return;
    }

    setUploadingAvatar(true);
    try {
      const uploaded = await uploadViaSignedUrl({ bucket: "avatars", file });
      await apiFetch<Profile>("/me", {
        method: "PATCH",
        body: JSON.stringify({ avatar_url: uploaded.path }),
      });
      const fresh = await apiFetch<Profile>("/me");
      setProfile(fresh);
      setMsg("Profile photo updated.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload avatar.");
    } finally {
      setUploadingAvatar(false);
      e.target.value = "";
    }
  }

  // Saves editable profile fields through PATCH /api/v1/me.
  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setError("");
    setSavingProfile(true);
    try {
      await apiFetch<Profile>("/me", {
        method: "PATCH",
        body: JSON.stringify({
          full_name: fullName.trim(),
          department: department.trim() || null,
          study_year: studyYear.trim() || null,
          bio: bio.trim() || null,
        }),
      });
      const fresh = await apiFetch<Profile>("/me");
      setProfile(fresh);
      setMsg("Profile saved.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  // Updates password directly via Supabase Auth.
  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setError("");

    if (newPassword.length < 6) {
      setError("New password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSavingPassword(true);
    try {
      const supabase = createClient();
      const { error: pwErr } = await supabase.auth.updateUser({ password: newPassword });
      if (pwErr) {
        setError(pwErr.message);
        return;
      }
      setNewPassword("");
      setConfirmPassword("");
      setMsg("Password updated successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update password.");
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div className="space-y-6">
      <Flash msg={msg || undefined} error={error || undefined} />

      {/* Header card with avatar upload */}
      <div className="rounded-3xl border border-border bg-surface p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {profile.avatar_signed_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={profile.avatar_signed_url}
              alt={profile.full_name}
              className="h-16 w-16 rounded-full object-cover border border-border shadow-sm"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-primary to-accent text-xl font-bold text-white shadow-sm">
              {initials}
            </div>
          )}
          <div>
            <h2 className="font-serif text-xl font-bold text-main">{profile.full_name}</h2>
            <p className="text-xs text-muted">{profile.email}</p>
            <div className="mt-1.5 flex items-center gap-2">
              <span className="rounded-md border border-border bg-surface-2 px-2 py-0.5 text-xs font-semibold capitalize text-main">
                {profile.role}
              </span>
              <StatusBadge status={profile.status} size="sm" />
            </div>
          </div>
        </div>

        <label className="cursor-pointer rounded-full border border-border bg-surface-2 px-4 py-2 text-xs font-semibold text-main hover:border-primary transition">
          {uploadingAvatar ? "Uploading..." : "Change photo"}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={uploadingAvatar}
            onChange={handleAvatarUpload}
            className="hidden"
          />
        </label>
      </div>

      {/* Personal information form */}
      <form onSubmit={handleSaveProfile} className="rounded-3xl border border-border bg-surface p-6 shadow-sm space-y-4">
        <h3 className="font-serif text-lg font-bold text-main">Profile Details</h3>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
              Full name *
            </label>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              minLength={2}
              className="input"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
              Department
            </label>
            <input
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="e.g. Computer Science"
              className="input"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
              Year / Title
            </label>
            <input
              value={studyYear}
              onChange={(e) => setStudyYear(e.target.value)}
              placeholder="e.g. Year 3 or Senior Lecturer"
              className="input"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
              Short bio
            </label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={3}
              placeholder="Tell classmates or students about your interests and focus areas..."
              className="input"
            />
          </div>
        </div>

        <div className="pt-2">
          <GlowButton type="submit" variant="primary" size="md" disabled={savingProfile}>
            <span>{savingProfile ? "Saving..." : "Save changes"}</span>
          </GlowButton>
        </div>
      </form>

      {/* Password change form */}
      <form onSubmit={handlePasswordChange} className="rounded-3xl border border-border bg-surface p-6 shadow-sm space-y-4">
        <h3 className="font-serif text-lg font-bold text-main">Change Password</h3>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
              New password
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={6}
              required
              className="input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
              Confirm new password
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              minLength={6}
              required
              className="input"
            />
          </div>
        </div>

        <div className="pt-2">
          <GlowButton type="submit" variant="ghost" size="md" disabled={savingPassword}>
            <span>{savingPassword ? "Updating..." : "Update password"}</span>
          </GlowButton>
        </div>
      </form>
    </div>
  );
}
