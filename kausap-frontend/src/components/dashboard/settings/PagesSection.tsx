import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Globe, Plus } from "lucide-react";
import { apiFetch } from "../../../lib/api";
import { loginWithFacebook } from "../../../lib/facebookSdk";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { useConfirm } from "../../../context/ConfirmContext";
import { usePages } from "../../../lib/queries";
import { queryKeys } from "../../../lib/queryKeys";
import { optimisticUpdate } from "../../../lib/optimistic";
import { useIdempotentMutation } from "../../../hooks/useIdempotentMutation";
import { Avatar, Card, EmptyState, ErrorState, Skeleton, SkeletonGroup, Spinner } from "../ui";
import { FacebookIcon } from "./FacebookIcon";
import type { ConnectedPage } from "../../../types/api";

interface AvailablePage {
  pageId: string;
  pageName: string;
  accessToken: string;
  picture?: string | null;
  category?: string | null;
}

export function PagesSection({ onUpgrade }: { onUpgrade: () => void }) {
  const { currentUser, isStarter } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const isOwner = currentUser?.role === "OWNER";
  const ownerOnlyTitle = isOwner ? undefined : "Only the workspace owner can do this.";

  const pagesQuery = usePages({ enabled: !isStarter });
  const connectedPages = pagesQuery.data ?? [];
  const [availablePages, setAvailablePages] = useState<AvailablePage[]>([]);

  const discover = useMutation({
    mutationFn: async () => {
      const auth = await loginWithFacebook();
      return apiFetch<{ pages?: AvailablePage[] }>("/pages/facebook/pages", {
        method: "POST",
        body: JSON.stringify({ userAccessToken: auth.accessToken }),
      });
    },
    onSuccess: (res) => {
      setAvailablePages(res.pages || []);
      if (res.pages?.length === 0) toast.info("No managed Facebook Pages found on this account.");
    },
    onError: (err) => toast.error(`Facebook: ${err.message}`),
  });
  const fetchingPages = discover.isPending;
  const handleFetchFacebookPages = () => discover.mutate();

  const connect = useIdempotentMutation({
    mutationFn: (page: AvailablePage, idempotencyKey) =>
      apiFetch("/pages/connect", {
        method: "POST",
        body: JSON.stringify({
          pageId: page.pageId,
          pageName: page.pageName,
          accessToken: page.accessToken,
          platform: "FACEBOOK",
        }),
        idempotencyKey,
      }),
    onSuccess: async (_data, page) => {
      // The launch checklist reads this query, so it updates with it.
      await queryClient.invalidateQueries({ queryKey: queryKeys.pages });
      setAvailablePages((prev) => prev.filter((p) => p.pageId !== page.pageId));
      toast.success(`Connected "${page.pageName}".`);
    },
    onError: (err) => toast.error(`Couldn't connect: ${err.message}`),
  });
  const connectingPageId = connect.isPending ? connect.variables?.pageId : null;
  const handleConnectPage = (page: AvailablePage) => connect.mutate(page);

  const disconnect = useMutation({
    mutationFn: ({ pageId }: { pageId: string; pageName: string }) => apiFetch(`/pages/${pageId}`, { method: "DELETE" }),
    ...optimisticUpdate<ConnectedPage[], { pageId: string; pageName: string }>(queryClient, queryKeys.pages, (old, v) =>
      old?.filter((p) => p.pageId !== v.pageId),
    ),
    onSuccess: (_data, { pageName }) => toast.success(`"${pageName}" disconnected.`),
  });

  const handleDisconnectPage = async (pageId: string, pageName: string) => {
    const ok = await confirm({
      title: `Disconnect "${pageName}"?`,
      description: "The AI stops replying to messages on this Facebook Page immediately.",
      confirmLabel: "Disconnect",
      danger: true,
    });
    if (!ok) return;
    disconnect.mutate({ pageId, pageName }, { onError: (err) => toast.error((err as Error).message) });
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
                  Connecting Facebook Pages is available on the Pro plan.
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
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "1.5rem",
                }}
              >
                <h3
                  style={{ color: "var(--fg)", fontSize: "1.15rem", margin: 0 }}
                >
                  Facebook Pages
                </h3>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleFetchFacebookPages}
                  disabled={fetchingPages || !isOwner}
                  title={ownerOnlyTitle}
                >
                  {fetchingPages ? <Spinner size={14} /> : <Plus size={16} />}
                  {fetchingPages ? "Discovering..." : "Add Facebook Page"}
                </button>
              </div>

              {availablePages.length > 0 && (
                <Card
                  className="dash-available-pages"
                  style={{ marginBottom: "1.5rem" }}
                >
                  <h4>Select a Facebook Page to Add</h4>
                  <div className="dash-page-pick-list">
                    {availablePages.map((p) => {
                      const alreadyConnected = connectedPages.some(
                        (cp) => cp.pageId === p.pageId,
                      );
                      return (
                        <div key={p.pageId} className="dash-page-pick-row">
                          <div className="dash-page-pick-identity">
                            <Avatar
                              src={p.picture}
                              name={p.pageName}
                              size={32}
                            />
                            <div>
                              <div className="dash-page-pick-name">
                                {p.pageName}
                              </div>
                              <div className="dash-page-pick-meta">
                                {p.pageId}
                                {p.category ? `, ${p.category}` : " "}
                              </div>
                            </div>
                          </div>
                          {alreadyConnected ? (
                            <span className="dash-page-connected-label">
                              Connected
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={connectingPageId === p.pageId || !isOwner}
                              title={ownerOnlyTitle}
                              onClick={() => handleConnectPage(p)}
                            >
                              {connectingPageId === p.pageId
                                ? "Connecting..."
                                : "Add Page"}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}

              {pagesQuery.isPending ? (
                <SkeletonGroup label="Loading pages">
                  {[0, 1].map((i) => (
                    <Card key={i}>
                      <div className="dash-skeleton-row">
                        <Skeleton width={22} height={22} circle />
                        <Skeleton width="40%" height={14} />
                      </div>
                    </Card>
                  ))}
                </SkeletonGroup>
              ) : pagesQuery.isError ? (
                <ErrorState title="Could not load pages" error={pagesQuery.error} onRetry={() => pagesQuery.refetch()} />
              ) : connectedPages.length === 0 ? (
                <Card>
                  <EmptyState
                    icon={Globe}
                    title="No Facebook Pages connected"
                    description="Connect a Facebook Page to begin syncing incoming customer chats into your Live Inbox."
                    action={
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={handleFetchFacebookPages}
                        disabled={fetchingPages || !isOwner}
                        title={ownerOnlyTitle}
                      >
                        <Plus size={16} /> Add Facebook Page
                      </button>
                    }
                  />
                </Card>
              ) : (
                <div className="dash-page-list">
                  {connectedPages.map((page) => (
                    <Card key={page.pageId} className="dash-page-card">
                      <div
                        className="dash-page-card-head"
                        style={{ marginBottom: 0 }}
                      >
                        <div className="dash-page-card-identity">
                          <FacebookIcon size={22} />
                          <div>
                            <h4>{page.pageName}</h4>
                            <span>Page ID: {page.pageId}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm dash-btn-danger-ghost"
                          disabled={!isOwner}
                          title={ownerOnlyTitle}
                          onClick={() =>
                            handleDisconnectPage(page.pageId, page.pageName)
                          }
                        >
                          Disconnect
                        </button>
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          )
  );
}
