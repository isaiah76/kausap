import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, Mail, Plus, Trash2, Users } from "lucide-react";
import { apiFetch } from "../../../lib/api";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { useConfirm } from "../../../context/ConfirmContext";
import { useInvites, useMembers } from "../../../lib/queries";
import { queryKeys } from "../../../lib/queryKeys";
import { optimisticUpdate } from "../../../lib/optimistic";
import { useIdempotentMutation } from "../../../hooks/useIdempotentMutation";
import { formatDate } from "../../../lib/format";
import { Avatar, Badge, Card, ErrorState, Skeleton, SkeletonGroup, Spinner } from "../ui";
import type { Invite, Member } from "../../../types/api";

export function TeamSection({ onUpgrade }: { onUpgrade: () => void }) {
  const { currentUser, isStarter } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const isOwner = currentUser?.role === "OWNER";
  const ownerOnlyTitle = isOwner ? undefined : "Only the workspace owner can do this.";

  const membersQuery = useMembers({ enabled: !isStarter });
  // The invite list is owner-only on the server.
  const invitesQuery = useInvites({ enabled: !isStarter && isOwner });
  const members = membersQuery.data ?? [];
  const pendingInvites = invitesQuery.data ?? [];

  const [inviteEmail, setInviteEmail] = useState("");
  const [lastInviteLink, setLastInviteLink] = useState<string | null>(null);

  const invite = useIdempotentMutation({
    mutationFn: (email: string, idempotencyKey) =>
      apiFetch<{ inviteUrl: string; email: string }>("/team/invite", {
        method: "POST",
        body: JSON.stringify({ email }),
        idempotencyKey,
      }),
    onSuccess: (data) => {
      setLastInviteLink(data.inviteUrl);
      setInviteEmail("");
      toast.success(`Invite created for ${data.email}. Share the link below.`);
      queryClient.invalidateQueries({ queryKey: queryKeys.invites });
    },
    onError: (err) => toast.error(err.message),
  });
  const inviteLoading = invite.isPending;

  const handleInvite = (e: FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setLastInviteLink(null);
    invite.mutate(inviteEmail.trim());
  };

  const cancelInvite = useMutation({
    mutationFn: (id: string) => apiFetch(`/team/invite/${id}`, { method: "DELETE" }),
    ...optimisticUpdate<Invite[], string>(queryClient, queryKeys.invites, (old, id) => old?.filter((i) => i.id !== id)),
    onSuccess: () => toast.success("Invite cancelled."),
  });
  const handleCancelInvite = (id: string) =>
    cancelInvite.mutate(id, { onError: (err) => toast.error((err as Error).message) });

  const removeMember = useMutation({
    mutationFn: (member: Member) => apiFetch(`/team/members/${member.id}`, { method: "DELETE" }),
    ...optimisticUpdate<Member[], Member>(queryClient, queryKeys.members, (old, m) => old?.filter((x) => x.id !== m.id)),
    onSuccess: (_data, member) => toast.success(`${member.name} has been removed from the team.`),
  });

  const handleRemoveMember = async (member: Member) => {
    const ok = await confirm({
      title: "Remove team member?",
      description: `${member.name} will lose access to this workspace immediately and be moved to a new empty workspace of their own.`,
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    removeMember.mutate(member, { onError: (err) => toast.error((err as Error).message) });
  };

  const handleCopyInviteLink = (url: string) => {
    navigator.clipboard?.writeText(url);
    toast.success("Invite link copied.");
  };

  return (
isStarter ? (
            <Card>
              <div
                style={{
                  padding: "2.5rem 1.5rem",
                  textAlign: "center",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "1rem",
                }}
              >
                <span
                  style={{
                    color: "var(--fg)",
                    fontSize: "0.95rem",
                    fontWeight: 500,
                  }}
                >
                  Team collaboration is available on the Pro plan.
                </span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={onUpgrade}
                >
                  Upgrade to Pro
                </button>
              </div>
            </Card>
          ) : (
            <div>
              {isOwner && (
                <Card style={{ marginBottom: "1.5rem" }}>
                  <h4 style={{ color: "var(--fg)", margin: "0 0 0.75rem" }}>
                    Invite a team member
                  </h4>
                  <form
                    onSubmit={handleInvite}
                    style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}
                  >
                    <input
                      type="email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="teammate@example.com"
                      required
                      className="dash-field-textarea"
                      style={{ flex: "1 1 240px", height: "38px" }}
                    />
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      disabled={inviteLoading}
                    >
                      {inviteLoading ? (
                        <Spinner size={14} />
                      ) : (
                        <Mail size={14} />
                      )}
                      {inviteLoading ? "Sending..." : "Send invite"}
                    </button>
                  </form>

                  {lastInviteLink && (
                    <div
                      style={{
                        marginTop: "0.85rem",
                        display: "flex",
                        gap: "0.5rem",
                        alignItems: "center",
                      }}
                    >
                      <input
                        readOnly
                        value={lastInviteLink}
                        className="dash-field-textarea"
                        style={{ flex: 1, height: "36px", fontSize: "0.82rem" }}
                        onFocus={(e) => e.target.select()}
                      />
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => handleCopyInviteLink(lastInviteLink)}
                      >
                        <Copy size={14} /> Copy
                      </button>
                    </div>
                  )}
                  <p
                    style={{
                      color: "var(--muted)",
                      fontSize: "0.78rem",
                      marginTop: "0.6rem",
                      marginBottom: 0,
                    }}
                  >
                    There&apos;s no automated email yet, copy the link above and
                    send it to them directly. It expires in 7 days.
                  </p>
                </Card>
              )}

              {isOwner && pendingInvites.length > 0 && (
                <Card style={{ marginBottom: "1.5rem" }}>
                  <h4 style={{ color: "var(--fg)", margin: "0 0 0.75rem" }}>
                    Pending invites
                  </h4>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.5rem",
                    }}
                  >
                    {pendingInvites.map((invite) => (
                      <div
                        key={invite.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "0.6rem 0.75rem",
                          background: "var(--overlay-sm)",
                          borderRadius: "8px",
                        }}
                      >
                        <div>
                          <div
                            style={{ color: "var(--fg)", fontSize: "0.88rem" }}
                          >
                            {invite.email}
                          </div>
                          <div
                            style={{
                              color: "var(--muted)",
                              fontSize: "0.75rem",
                            }}
                          >
                            Expires {formatDate(invite.expiresAt)}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm dash-btn-danger-ghost"
                          onClick={() => handleCancelInvite(invite.id)}
                        >
                          Cancel
                        </button>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              <Card>
                <h4 style={{ color: "var(--fg)", margin: "0 0 0.75rem" }}>
                  Team members
                </h4>

                {membersQuery.isPending ? (
                  <SkeletonGroup label="Loading team">
                    {[0, 1].map((i) => (
                      <div key={i} className="dash-skeleton-row">
                        <Skeleton width={34} height={34} circle />
                        <Skeleton width="35%" height={14} />
                      </div>
                    ))}
                  </SkeletonGroup>
                ) : membersQuery.isError ? (
                  <ErrorState title="Could not load the team" error={membersQuery.error} onRetry={() => membersQuery.refetch()} />) : (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.5rem",
                    }}
                  >
                    {members.map((member) => (
                      <div
                        key={member.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "0.6rem 0.75rem",
                          background: "var(--overlay-sm)",
                          borderRadius: "8px",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "0.6rem",
                          }}
                        >
                          <Avatar name={member.name} size={32} />
                          <div>
                            <div
                              style={{
                                color: "var(--fg)",
                                fontSize: "0.88rem",
                              }}
                            >
                              {member.name}
                              {member.id === currentUser?.id && (
                                <span style={{ color: "var(--muted)" }}>
                                  {" "}
                                  (you)
                                </span>
                              )}
                            </div>
                            <div
                              style={{
                                color: "var(--muted)",
                                fontSize: "0.75rem",
                              }}
                            >
                              {member.email}
                            </div>
                          </div>
                        </div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "0.6rem",
                          }}
                        >
                          <Badge
                            variant={
                              member.role === "OWNER" ? "brand" : "neutral"
                            }
                          >
                            {member.role === "OWNER" ? "Owner" : "Member"}
                          </Badge>
                          {isOwner && member.id !== currentUser?.id && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm dash-btn-danger-ghost"
                              onClick={() => handleRemoveMember(member)}
                              aria-label={`Remove ${member.name}`}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )
  );
}
