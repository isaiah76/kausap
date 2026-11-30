import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ArrowRight,
} from "lucide-react";
import { useAuth } from "../../../context/AuthContext";
import { usePages, useAgent, useDocuments } from "../../../lib/queries";
import { computeLaunchSteps, countDone } from "../../../lib/launchProgress";
import { LockedOverlay } from "../LockedOverlay";
import { Card, ProgressBar, Skeleton, SkeletonGroup } from "../ui";

export function LaunchGuideTab() {
  const { isStarter, usage } = useAuth();
  const navigate = useNavigate();

  const [expandedStep, setExpandedStep] = useState<string | null>("connect_fb");

  // Same cached queries as the sidebar, so both always agree.
  const gate = { enabled: !isStarter };
  const pages = usePages(gate);
  const agent = useAgent(gate);
  const documents = useDocuments(gate);
  const stepStatus = computeLaunchSteps({
    pages: pages.data,
    agent: agent.data,
    documents: documents.data,
    usage,
  });
  const loading = !isStarter && (pages.isPending || agent.isPending || documents.isPending);

  const steps = [
    {
      id: "connect_fb",
      title: "1. Connect your Facebook Page",
      isDone: stepStatus.connect_fb,
      description:
        "Connect your business Facebook Page so Kausap can receive Messenger inquiries and send automated replies.",
      actionLabel: "Connect your page",
      actionLink: "/dashboard/settings",
    },
    {
      id: "setup_agent",
      title: "2. Configure AI Agent Persona & Prompt",
      isDone: stepStatus.setup_agent,
      description:
        "Define your bot's system instructions, language preferences (Taglish or English), tone of voice, and answer length.",
      actionLabel: "Configure AI Agent",
      actionLink: "/dashboard/agent",
    },
    {
      id: "upload_knowledge",
      title: "3. Upload Knowledge Base Documents",
      isDone: stepStatus.upload_knowledge,
      description:
        "Upload .txt or .md files containing catalogs, FAQs, and product sheets for vector semantic retrieval.",
      actionLabel: "Manage Knowledge Files",
      actionLink: "/dashboard/agent",
    },
    {
      id: "test_playground",
      title: "4. Test in AI Sandbox Playground",
      isDone: stepStatus.test_playground,
      description:
        "Simulate live Facebook Messenger questions to verify system tone and RAG retrieval accuracy.",
      actionLabel: "Open AI Playground",
      actionLink: "/dashboard/playground",
    },
  ];

  const { completed: completedCount } = countDone(stepStatus);
  const progressPercent = Math.round((completedCount / steps.length) * 100);

  return (
    <div className={`dash-locked-container ${isStarter ? "is-locked" : ""}`}>
      {isStarter && (
        <LockedOverlay
          title="Launch Guide is locked"
          description="The setup and launch guide is exclusive to active Pro workspaces."
          onUpgrade={() => navigate({ to: "/dashboard/settings" })}
        />
      )}

      <div className={`dash-view ${isStarter ? "dash-blurred" : ""}`}>
        {/* Progress Header */}
        <Card style={{ marginBottom: "1.75rem" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "0.75rem",
            }}
          >
            <span
              style={{
                color: "var(--fg)",
                fontWeight: 600,
                fontSize: "0.95rem",
              }}
            >
              Setup Progress
            </span>
            <span style={{ color: "var(--muted)", fontSize: "0.85rem" }}>
              {completedCount} of {steps.length} Completed ({progressPercent}%)
            </span>
          </div>
          <ProgressBar percent={progressPercent} tone="success" />
        </Card>

        {/* Checklist Accordion */}
        {loading ? (
          <SkeletonGroup label="Loading setup steps">
            {steps.map((step) => (
              <Card key={step.id}>
                <div className="dash-skeleton-row">
                  <Skeleton width={22} height={22} circle />
                  <Skeleton width="55%" height={16} />
                </div>
              </Card>
            ))}
          </SkeletonGroup>
        ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {steps.map((step) => {
            const isExpanded = expandedStep === step.id;

            return (
              <Card
                key={step.id}
                style={{
                  borderColor: step.isDone
                    ? "rgba(34, 197, 94, 0.35)"
                    : "var(--line)",
                  transition: "border-color 0.2s ease",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    cursor: "pointer",
                  }}
                  onClick={() => setExpandedStep(isExpanded ? null : step.id)}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.85rem",
                    }}
                  >
                    <CheckCircle2
                      size={22}
                      style={{
                        color: step.isDone
                          ? "var(--success)"
                          : "var(--muted-2)",
                      }}
                    />
                    <h3
                      style={{
                        color: step.isDone ? "var(--muted)" : "var(--fg)",
                        fontSize: "1rem",
                        textDecoration: step.isDone ? "line-through" : "none",
                        margin: 0,
                      }}
                    >
                      {step.title}
                    </h3>
                  </div>

                  <div style={{ color: "var(--muted)" }}>
                    {isExpanded ? (
                      <ChevronDown size={18} />
                    ) : (
                      <ChevronRight size={18} />
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div
                    style={{
                      marginTop: "1.25rem",
                      paddingTop: "1rem",
                      borderTop: "1px solid var(--line)",
                    }}
                  >
                    <p
                      style={{
                        color: "var(--muted)",
                        fontSize: "0.88rem",
                        lineHeight: 1.5,
                        marginBottom: "1.25rem",
                      }}
                    >
                      {step.description}
                    </p>

                    <div
                      style={{ display: "flex", justifyContent: "flex-end" }}
                    >
                      <Link
                        to={step.actionLink}
                        className="btn btn-primary btn-sm"
                      >
                        {step.actionLabel} <ArrowRight size={14} />
                      </Link>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
        )}
      </div>
    </div>
  );
}
