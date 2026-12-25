import type { StaticImageData } from "next/image";
import lambdaSucceedsButWritesNoData from "./2026-06-19-lambda-succeeds-but-writes-no-data.svg";
import teardownByPrefixInsteadOfExactName from "./2026-06-19-teardown-by-prefix-instead-of-exact-name.svg";
import tradingviewMcpNotRegistering from "./2026-06-22-tradingview-mcp-not-registering.svg";
import newapiModelListedButUnusable from "./2026-06-25-newapi-model-listed-but-unusable.svg";
import chezmoiPlaintextSecretsToAgeEncryption from "./2026-06-29-chezmoi-plaintext-secrets-to-age-encryption.svg";
import chezmoiPlatformTemplateBreaksDecryption from "./2026-06-29-chezmoi-platform-template-breaks-decryption.svg";
import cronJobAppearsUntriggeredScriptDiedSilently from "./2026-07-07-cron-job-appears-untriggered-script-died-silently.svg";
import unifyingDualAccountClaudeConfig from "./2026-07-07-unifying-dual-account-claude-config.svg";
import tradingviewAuthTokenNoLongerACookie from "./2026-07-08-tradingview-auth-token-no-longer-a-cookie.svg";
import quietDeskRedesignFourParallelAgents from "./2026-07-10-quiet-desk-redesign-four-parallel-agents.svg";
import stlViewerRetryButtonDoesNothing from "./2026-07-13-stl-viewer-retry-button-does-nothing.svg";
import subagentsDisabledByStaleSubscriptionCache from "./2026-07-25-subagents-disabled-by-stale-subscription-cache.svg";
import trimmingClaudeMdAndSplittingAgentsIndex from "./2026-07-25-trimming-claude-md-and-splitting-agents-index.svg";
import feishuImageBlockedByOverbroadGuard from "./2026-08-13-feishu-image-blocked-by-overbroad-guard.svg";
import macMiniCiRunnersInAnIsolatedOrbstackVm from "./2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm.svg";
import structureRunParallelismCapacity from "./2026-10-15-structure-run-parallelism-capacity.svg";
import requestedValuesEmptyAfterPairTranslation from "./2026-10-16-requested-values-empty-after-pair-translation.svg";
import plaidItemRemovalRetryAfterVerification from "./2026-10-24-plaid-item-removal-retry-after-verification.svg";
import yahooRequestBudgetAndDailyBarStore from "./2026-10-24-yahoo-request-budget-and-daily-bar-store.svg";
import selfHostedCiOnSharedMacMini from "./2026-10-26-self-hosted-ci-on-shared-mac-mini.svg";
import tradingviewIntradaySnapshotsStuckPending from "./2026-10-26-tradingview-intraday-snapshots-stuck-pending.svg";
import structureAssistantSubmitRecoveryAndAbandon from "./2026-11-04-structure-assistant-submit-recovery-and-abandon.svg";
import requestsHangThenFailIn500Batches from "./2026-11-05-requests-hang-then-fail-in-500-batches.svg";
import publishingAPrivateNotebookWithRedactionAtSync from "./2026-11-09-publishing-a-private-notebook-with-redaction-at-sync.svg";
import acceptanceGatesForADelegatedUiRedesign from "./2026-11-21-acceptance-gates-for-a-delegated-ui-redesign.svg";
import fourParallelCodexWorkersOnSiteSpeedAndAudits from "./2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.svg";
import oneJobOrbstackCloneCiAndTheDroppedRescue from "./2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue.svg";
import agentStagesBoundToTrackerStatusAndAFableAdvisor from "./2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor.svg";
import migrationRoundTripTestDeadlocksOnlyOnSlowCi from "./2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci.svg";
import sharedInventorySkipsNewTasksAfterSampleBytesChanged from "./2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed.svg";
import localPrePushGateFailsUnderLoadOnTwoFrontendTests from "./2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests.svg";
import blogRedesignBuiltByThreeAgentsOnOneContract from "./2026-12-25-blog-redesign-built-by-three-agents-on-one-contract.svg";
import agenticEngineering from "./agentic-engineering.svg";
import debuggingAndDesignMethod from "./debugging-and-design-method.svg";
import dotfilesAndInfra from "./dotfiles-and-infra.svg";
import frontend from "./frontend.svg";
import gitAndHistory from "./git-and-history.svg";

/** The drawn cover of each case and topic map, by slug; both editions share it. */
export const COVERS: Record<string, StaticImageData> = {
  "2026-06-19-lambda-succeeds-but-writes-no-data":
    lambdaSucceedsButWritesNoData,
  "2026-06-19-teardown-by-prefix-instead-of-exact-name":
    teardownByPrefixInsteadOfExactName,
  "2026-06-22-tradingview-mcp-not-registering": tradingviewMcpNotRegistering,
  "2026-06-25-newapi-model-listed-but-unusable": newapiModelListedButUnusable,
  "2026-06-29-chezmoi-plaintext-secrets-to-age-encryption":
    chezmoiPlaintextSecretsToAgeEncryption,
  "2026-06-29-chezmoi-platform-template-breaks-decryption":
    chezmoiPlatformTemplateBreaksDecryption,
  "2026-07-07-cron-job-appears-untriggered-script-died-silently":
    cronJobAppearsUntriggeredScriptDiedSilently,
  "2026-07-07-unifying-dual-account-claude-config":
    unifyingDualAccountClaudeConfig,
  "2026-07-08-tradingview-auth-token-no-longer-a-cookie":
    tradingviewAuthTokenNoLongerACookie,
  "2026-07-10-quiet-desk-redesign-four-parallel-agents":
    quietDeskRedesignFourParallelAgents,
  "2026-07-13-stl-viewer-retry-button-does-nothing":
    stlViewerRetryButtonDoesNothing,
  "2026-07-25-subagents-disabled-by-stale-subscription-cache":
    subagentsDisabledByStaleSubscriptionCache,
  "2026-07-25-trimming-claude-md-and-splitting-agents-index":
    trimmingClaudeMdAndSplittingAgentsIndex,
  "2026-08-13-feishu-image-blocked-by-overbroad-guard":
    feishuImageBlockedByOverbroadGuard,
  "2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm":
    macMiniCiRunnersInAnIsolatedOrbstackVm,
  "2026-10-15-structure-run-parallelism-capacity":
    structureRunParallelismCapacity,
  "2026-10-16-requested-values-empty-after-pair-translation":
    requestedValuesEmptyAfterPairTranslation,
  "2026-10-24-plaid-item-removal-retry-after-verification":
    plaidItemRemovalRetryAfterVerification,
  "2026-10-24-yahoo-request-budget-and-daily-bar-store":
    yahooRequestBudgetAndDailyBarStore,
  "2026-10-26-self-hosted-ci-on-shared-mac-mini": selfHostedCiOnSharedMacMini,
  "2026-10-26-tradingview-intraday-snapshots-stuck-pending":
    tradingviewIntradaySnapshotsStuckPending,
  "2026-11-04-structure-assistant-submit-recovery-and-abandon":
    structureAssistantSubmitRecoveryAndAbandon,
  "2026-11-05-requests-hang-then-fail-in-500-batches":
    requestsHangThenFailIn500Batches,
  "2026-11-09-publishing-a-private-notebook-with-redaction-at-sync":
    publishingAPrivateNotebookWithRedactionAtSync,
  "2026-11-21-acceptance-gates-for-a-delegated-ui-redesign":
    acceptanceGatesForADelegatedUiRedesign,
  "2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits":
    fourParallelCodexWorkersOnSiteSpeedAndAudits,
  "2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue":
    oneJobOrbstackCloneCiAndTheDroppedRescue,
  "2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor":
    agentStagesBoundToTrackerStatusAndAFableAdvisor,
  "2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci":
    migrationRoundTripTestDeadlocksOnlyOnSlowCi,
  "2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed":
    sharedInventorySkipsNewTasksAfterSampleBytesChanged,
  "2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests":
    localPrePushGateFailsUnderLoadOnTwoFrontendTests,
  "2026-12-25-blog-redesign-built-by-three-agents-on-one-contract":
    blogRedesignBuiltByThreeAgentsOnOneContract,
  "agentic-engineering": agenticEngineering,
  "debugging-and-design-method": debuggingAndDesignMethod,
  "dotfiles-and-infra": dotfilesAndInfra,
  frontend,
  "git-and-history": gitAndHistory,
};

/**
 * The height, of 800, that an article's 2:1 banner centres on. Only for a cover whose subject the
 * middle 600 would cut; the rest take 400.
 */
export const FOCUS: Record<string, number> = {
  "2026-06-19-teardown-by-prefix-instead-of-exact-name": 430,
  "2026-06-29-chezmoi-plaintext-secrets-to-age-encryption": 430,
  "2026-06-29-chezmoi-platform-template-breaks-decryption": 445,
  "2026-07-07-cron-job-appears-untriggered-script-died-silently": 450,
  "2026-07-07-unifying-dual-account-claude-config": 380,
  "2026-07-13-stl-viewer-retry-button-does-nothing": 380,
  "2026-07-25-trimming-claude-md-and-splitting-agents-index": 300,
  "2026-10-15-structure-run-parallelism-capacity": 375,
  "2026-10-24-yahoo-request-budget-and-daily-bar-store": 340,
  "2026-10-26-self-hosted-ci-on-shared-mac-mini": 410,
  "2026-11-05-requests-hang-then-fail-in-500-batches": 440,
  "2026-11-21-acceptance-gates-for-a-delegated-ui-redesign": 350,
  "2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor": 310,
  "2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests": 370,
  "2026-12-25-blog-redesign-built-by-three-agents-on-one-contract": 380,
  frontend: 380,
  "git-and-history": 440,
};
