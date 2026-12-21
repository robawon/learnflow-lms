"use client";

import { useState } from "react";
import StatusBadge from "@/components/ui/StatusBadge";
import { apiFetch, apiFetchPaginated } from "@/lib/api/client";
import type { DiscussionPost } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

// Interactive Discussion Thread for Course Q&A and Study Groups: supports posting, replies, reporting, and moderation.
export default function DiscussionThread({
  targetType,
  targetId,
  initialPosts,
  currentUserId,
  canModerate = false,
}: {
  targetType: "course" | "group";
  targetId: string;
  initialPosts: DiscussionPost[];
  currentUserId: string;
  canModerate?: boolean;
}) {
  const [posts, setPosts] = useState<DiscussionPost[]>(initialPosts);
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [reportedOnly, setReportedOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const basePath =
    targetType === "course" ? `/courses/${targetId}/discussions` : `/study-groups/${targetId}/discussions`;

  // Reloads discussion posts (optionally filtered to reported posts for moderators).
  async function reloadPosts(nextReportedOnly: boolean) {
    setError(null);
    setReportedOnly(nextReportedOnly);
    try {
      const res = await apiFetchPaginated<DiscussionPost>(
        `${basePath}?page=1&pageSize=100&reportedOnly=${nextReportedOnly}`
      );
      setPosts(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load discussions");
    }
  }

  // Submits a new top-level discussion message.
  async function handleCreateRoot(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await apiFetch<DiscussionPost>(basePath, {
        method: "POST",
        body: JSON.stringify({ body: body.trim() }),
      });
      setPosts((prev) => [...prev, created]);
      setBody("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post message");
    } finally {
      setBusy(false);
    }
  }

  // Submits a threaded reply under a parent post.
  async function handleCreateReply(parentId: string) {
    if (!replyBody.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await apiFetch<DiscussionPost>(basePath, {
        method: "POST",
        body: JSON.stringify({ body: replyBody.trim(), parent_id: parentId }),
      });
      setPosts((prev) => [...prev, created]);
      setReplyTo(null);
      setReplyBody("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post reply");
    } finally {
      setBusy(false);
    }
  }

  // Flags a post for instructor/admin moderation review.
  async function handleReport(postId: string) {
    setError(null);
    try {
      const updated = await apiFetch<DiscussionPost>(`/discussions/${postId}/report`, {
        method: "POST",
      });
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, reported: updated.reported } : p)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not report post");
    }
  }

  // Clears a reported flag (moderator only).
  async function handleResolveReport(postId: string) {
    setError(null);
    try {
      const updated = await apiFetch<DiscussionPost>(`/discussions/${postId}`, {
        method: "PATCH",
        body: JSON.stringify({ reported: false }),
      });
      setPosts((prev) => prev.map((p) => (p.id === postId ? updated : p)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update post");
    }
  }

  // Deletes a discussion post (author or moderator).
  async function handleDelete(postId: string) {
    setError(null);
    try {
      await apiFetch(`/discussions/${postId}`, { method: "DELETE" });
      setPosts((prev) => prev.filter((p) => p.id !== postId && p.parent_id !== postId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete post");
    }
  }

  const rootPosts = posts.filter((p) => !p.parent_id);
  const repliesByParent = new Map<string, DiscussionPost[]>();
  for (const p of posts) {
    if (p.parent_id) {
      const list = repliesByParent.get(p.parent_id) ?? [];
      list.push(p);
      repliesByParent.set(p.parent_id, list);
    }
  }

  return (
    <div className="space-y-6">
      {canModerate && targetType === "course" && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => reloadPosts(false)}
            className={!reportedOnly ? "btn text-xs" : "btn-ghost text-xs"}
          >
            All posts
          </button>
          <button
            type="button"
            onClick={() => reloadPosts(true)}
            className={reportedOnly ? "btn text-xs" : "btn-ghost text-xs"}
          >
            Flagged for review
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-danger/30 bg-danger-subtle px-4 py-2 text-sm text-danger">
          {error}
        </div>
      )}

      {/* New root post composer */}
      <form onSubmit={handleCreateRoot} className="card space-y-3">
        <label className="block text-sm font-semibold text-main">
          {targetType === "course" ? "Ask a question or start a discussion" : "Message the group"}
        </label>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          required
          placeholder="Write your message..."
          className="input"
        />
        <button type="submit" disabled={busy} className="btn">
          {busy ? "Posting..." : "Post message"}
        </button>
      </form>

      {/* Posts list */}
      <div className="space-y-4">
        {rootPosts.map((post) => {
          const replies = repliesByParent.get(post.id) ?? [];
          const isAuthor = post.author_id === currentUserId;
          return (
            <div
              key={post.id}
              className={`card space-y-3 ${post.reported ? "border-warning/60 bg-warning-subtle/15" : ""}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-main">
                      {post.profiles?.full_name ?? "Member"}
                    </span>
                    {post.profiles?.role === "instructor" && (
                      <StatusBadge status="active" size="sm" />
                    )}
                    {post.reported && <StatusBadge status="pending" size="sm" />}
                  </div>
                  <p className="text-xs text-muted">{formatDateTime(post.created_at)}</p>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setReplyTo(replyTo === post.id ? null : post.id)}
                    className="btn-ghost text-xs"
                  >
                    Reply
                  </button>
                  {!post.reported && !isAuthor && (
                    <button
                      type="button"
                      onClick={() => handleReport(post.id)}
                      className="text-muted hover:text-warning px-2 py-1"
                    >
                      Report
                    </button>
                  )}
                  {canModerate && post.reported && (
                    <button
                      type="button"
                      onClick={() => handleResolveReport(post.id)}
                      className="btn-ghost text-xs"
                    >
                      Clear flag
                    </button>
                  )}
                  {(isAuthor || canModerate) && (
                    <button
                      type="button"
                      onClick={() => handleDelete(post.id)}
                      className="btn-danger text-xs"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>

              <p className="text-sm text-main whitespace-pre-wrap">{post.body}</p>

              {/* Inline reply composer */}
              {replyTo === post.id && (
                <div className="space-y-2 border-t border-border/60 pt-3">
                  <textarea
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    rows={2}
                    placeholder="Write a reply..."
                    className="input"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleCreateReply(post.id)}
                      className="btn text-xs"
                    >
                      Send reply
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyTo(null)}
                      className="btn-ghost text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Threaded replies */}
              {replies.length > 0 && (
                <div className="ml-4 space-y-2 border-l-2 border-border pl-4 pt-1">
                  {replies.map((rep) => {
                    const isRepAuthor = rep.author_id === currentUserId;
                    return (
                      <div key={rep.id} className="rounded-xl bg-surface-2/60 p-3 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-main">
                            {rep.profiles?.full_name ?? "Member"} &middot;{" "}
                            <span className="font-normal text-muted">
                              {formatDateTime(rep.created_at)}
                            </span>
                          </span>
                          <div className="flex items-center gap-2 text-xs">
                            {!rep.reported && !isRepAuthor && (
                              <button
                                type="button"
                                onClick={() => handleReport(rep.id)}
                                className="text-muted hover:text-warning"
                              >
                                Report
                              </button>
                            )}
                            {(isRepAuthor || canModerate) && (
                              <button
                                type="button"
                                onClick={() => handleDelete(rep.id)}
                                className="text-danger hover:underline"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-sm text-main whitespace-pre-wrap">{rep.body}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {rootPosts.length === 0 && (
          <div className="card text-center py-8 text-muted">
            {reportedOnly ? "No reported posts found." : "No posts yet. Start the conversation above!"}
          </div>
        )}
      </div>
    </div>
  );
}
