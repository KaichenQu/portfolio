import type { StaticImageData } from "next/image";
import structureRunParallelismCapacity from "./2026-10-15-structure-run-parallelism-capacity.svg";
import plaidItemRemovalRetryAfterVerification from "./2026-10-24-plaid-item-removal-retry-after-verification.svg";
import yahooRequestBudgetAndDailyBarStore from "./2026-10-24-yahoo-request-budget-and-daily-bar-store.svg";
import selfHostedCiOnSharedMacMini from "./2026-10-26-self-hosted-ci-on-shared-mac-mini.svg";
import structureAssistantSubmitRecoveryAndAbandon from "./2026-11-04-structure-assistant-submit-recovery-and-abandon.svg";
import requestsHangThenFailIn500Batches from "./2026-11-05-requests-hang-then-fail-in-500-batches.svg";
import publishingAPrivateNotebookWithRedactionAtSync from "./2026-11-09-publishing-a-private-notebook-with-redaction-at-sync.svg";
import fourParallelCodexWorkersOnSiteSpeedAndAudits from "./2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.svg";
import oneJobOrbstackCloneCiAndTheDroppedRescue from "./2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue.svg";
import migrationRoundTripTestDeadlocksOnlyOnSlowCi from "./2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci.svg";
import agenticEngineering from "./agentic-engineering.svg";
import debuggingAndDesignMethod from "./debugging-and-design-method.svg";
import dotfilesAndInfra from "./dotfiles-and-infra.svg";
import frontend from "./frontend.svg";
import gitAndHistory from "./git-and-history.svg";

/** The drawn cover of each case and topic map, by slug; both editions share it. */
export const COVERS: Record<string, StaticImageData> = {
  "2026-10-15-structure-run-parallelism-capacity":
    structureRunParallelismCapacity,
  "2026-10-24-plaid-item-removal-retry-after-verification":
    plaidItemRemovalRetryAfterVerification,
  "2026-10-24-yahoo-request-budget-and-daily-bar-store":
    yahooRequestBudgetAndDailyBarStore,
  "2026-10-26-self-hosted-ci-on-shared-mac-mini": selfHostedCiOnSharedMacMini,
  "2026-11-04-structure-assistant-submit-recovery-and-abandon":
    structureAssistantSubmitRecoveryAndAbandon,
  "2026-11-05-requests-hang-then-fail-in-500-batches":
    requestsHangThenFailIn500Batches,
  "2026-11-09-publishing-a-private-notebook-with-redaction-at-sync":
    publishingAPrivateNotebookWithRedactionAtSync,
  "2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits":
    fourParallelCodexWorkersOnSiteSpeedAndAudits,
  "2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue":
    oneJobOrbstackCloneCiAndTheDroppedRescue,
  "2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci":
    migrationRoundTripTestDeadlocksOnlyOnSlowCi,
  "agentic-engineering": agenticEngineering,
  "debugging-and-design-method": debuggingAndDesignMethod,
  "dotfiles-and-infra": dotfilesAndInfra,
  frontend,
  "git-and-history": gitAndHistory,
};
