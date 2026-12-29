import { issueDateInKorea } from "./edition";

const api = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "") + "/api/admin/";

export type EditorialState = "AUTO_APPROVED" | "REVIEW" | "APPROVED" | "HELD" | "PUBLISHED";
export const stateName: Record<EditorialState, string> = {
  AUTO_APPROVED: "자동 승인", REVIEW: "검토 중", APPROVED: "승인", HELD: "보류", PUBLISHED: "발행 완료",
};

export type QueueStory = {
  id: number; order: number; category: string; title: string; oneLineSummary?: string;
  summary: string; whyItMatters: string; whatToWatch?: string; uncertainty?: string;
  verificationStatus: string; qualityScore: number; editorialState: EditorialState;
  claims: number; sources: number; publiclyReadable?: boolean; requiresCorrection?: boolean;
  draftEvidence?: { statement: string; sources: { publisher: string; url: string }[] }[] | null;
};
type Queue = { editionId: number; briefingDate: string; state: EditorialState; stories: QueueStory[]; revision?: string };
type Metrics = {
  activeSubscriptions: number; uniqueReaders30d: number; returningReaders30d: number;
  loyalReaders7d: number; loyalReaders14d: number; loyalReaders30d: number; averageActiveDays30d: number;
  opens30d: number; completed30d: number; sourceOpens30d: number; shares30d: number;
  premiumIntent30d?: number; premiumFeatureVotes30d?: Record<string, number>;
};
type Audit = { id: number; action: string; actor: string; createdAt: string };
type Attempt = {
  id: number; editionId: number; state: string; attempts: number;
  lastAttemptAt?: string; deliveredAt?: string; error?: string;
};
type Job = { state: "RUNNING" | "IDLE" | "FAILED" | "COMPLETED"; briefingDate?: string };
type BuildStatus = {
  date?: string; coverageReady: boolean; productionReady: boolean; stories: number; categories: number;
  minimumStories: number; minimumCategories: number; blockReasons: string[]; coverageWarnings?: string[];
  activeSubscriptions: number; generationJob: Job;
};
type Schedule = {
  date: string; newsReady: boolean; targetDevices: number; providerAccepted: number;
  pending: number; failed: number; retryableFailed?: number;
};
export type Snapshot = {
  queue: Queue | null; metrics: Metrics; audits: Audit[]; attempts: Attempt[];
  build: BuildStatus; schedule: Schedule;
};
export type Operation = "dispatch" | "retry" | "generate" | "approve" | "hold" | "incident";
export type Change = { path: string; data: object; method?: "PATCH" } & (
  | { result: "delivery" | "job" }
  | { result: "edition" | "story"; target: number; state: EditorialState }
  | { result: "correction"; target: number; data: { actor: string; afterText: string; expectedBefore: string; expectedRevision?: string; reason: string } }
);

export class AdminError extends Error {
  constructor(readonly status: number) {
    super(status === 403 || status === 401 ? "관리자 토큰을 확인하고 다시 연결해 주세요."
      : status === 409 ? "조회한 뒤 내용이 바뀌었어요. 최신 상태를 다시 확인해 주세요."
      : status === 400 ? "입력값과 검수 조건을 다시 확인해 주세요."
      : "운영 상태를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.");
  }

  get denied() { return this.status === 401 || this.status === 403; }
}

async function request<T>(token: string, path: string, change?: Change): Promise<T> {
  const control = new AbortController();
  const timer = window.setTimeout(() => control.abort(), change ? 60_000 : 15_000);
  try {
    const response = await fetch(api + path, {
      method: change ? change.method ?? "POST" : "GET",
      headers: { "X-Briefing-Admin-Token": token, ...(change && { "Content-Type": "application/json" }) },
      body: change && JSON.stringify(change.data),
      cache: "no-store", redirect: "error", signal: control.signal,
    });
    if (!response.ok) throw new AdminError(response.status);
    return await response.json();
  } finally { window.clearTimeout(timer); }
}

const count = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;

export async function readConsole(token: string): Promise<Snapshot> {
  // A missing first edition is a valid state. Authentication failures must
  // close the console even if another endpoint failed earlier.
  const result = await Promise.allSettled([
    request<Queue>(token, "editorial/queue").catch(error => {
      if (error instanceof AdminError && error.status === 404) return null;
      throw error;
    }),
    request<Metrics>(token, "editorial/metrics"), request<Audit[]>(token, "editorial/audits"),
    request<Attempt[]>(token, "editorial/deliveries"), request<BuildStatus>(token, "briefings/status"),
    request<Schedule>(token, "briefings/delivery-status"),
  ] as const);
  for (const item of result) {
    if (item.status === "rejected" && item.reason instanceof AdminError && item.reason.denied) throw item.reason;
  }
  function value<T>(item: PromiseSettledResult<T>) {
    if (item.status === "rejected") throw item.reason;
    return item.value;
  }
  const queue = value(result[0]), metrics = value(result[1]), audits = value(result[2]);
  const attempts = value(result[3]), build = value(result[4]), schedule = value(result[5]);
  if (!count(metrics?.activeSubscriptions) || !Array.isArray(audits) || !Array.isArray(attempts)
    || !count(build?.activeSubscriptions) || !build?.generationJob?.state || !count(build.stories)
    || !schedule?.date || ![schedule.providerAccepted, schedule.failed, schedule.pending].every(count)
    || (queue && (!Array.isArray(queue.stories) || !queue.editionId || !queue.briefingDate))
    || (!queue && build.date)) throw new AdminError(0);
  return { queue, metrics, audits, attempts, build, schedule };
}

export function canDeliver({ queue, build, schedule }: Snapshot) {
  return Boolean(queue?.revision && queue.briefingDate === issueDateInKorea() && build.date === queue.briefingDate
    && schedule.date === queue.briefingDate && schedule.newsReady && build.productionReady && build.stories > 0
    && !["HELD", "REVIEW"].includes(queue.state));
}

export function regularDispatchOpen(now = new Date()) {
  const date = issueDateInKorea(now);
  const start = new Date(date + "T07:30:00+09:00");
  const weekday = new Date(date + "T00:00:00Z").getUTCDay();
  return weekday >= 1 && weekday <= 5 && now >= start && now.getTime() < start.getTime() + 30 * 60_000;
}

export function makeOperation(action: Operation, data: Snapshot, actor: string, reason: string): Change {
  const { queue, build } = data;
  if (action === "generate") return { path: "briefings/generate", data: {}, result: "job" };
  if (!queue) throw new AdminError(409);
  if (action === "dispatch" || action === "retry") {
    if (!canDeliver(data)) throw new AdminError(409);
    if (action === "retry") {
      if (!data.schedule.retryableFailed) throw new AdminError(409);
      return { path: "briefings/retry-failed/" + queue.editionId, data: { expectedRevision: queue.revision }, result: "delivery" };
    }
    if (!regularDispatchOpen() || !build.activeSubscriptions) throw new AdminError(409);
    return { path: "briefings/dispatch-confirmed", result: "delivery", data: {
      expectedBriefingDate: queue.briefingDate, expectedEditionId: queue.editionId,
      expectedActiveSubscriptions: build.activeSubscriptions,
      expectedStoryIds: queue.stories.filter(story => story.publiclyReadable !== false).map(story => story.id),
      expectedRevision: queue.revision,
    } };
  }
  if (action === "approve" && !queue.revision) throw new AdminError(409);
  return { path: "editorial/editions/" + queue.editionId + "/" + action, result: "edition",
    target: queue.editionId, state: action === "approve" ? "APPROVED" : "HELD",
    data: { actor, reason: action === "approve" ? "최종 승인" : reason.trim(), expectedState: queue.state,
      ...(action === "approve" && { expectedRevision: queue.revision }) } };
}

export async function changeConsole(token: string, change: Change): Promise<string> {
  const reply = await request<Record<string, unknown>>(token, change.path, change);
  if (change.result === "delivery" && typeof reply.status === "string" && count(reply.delivered) && count(reply.failed)) {
    const status: Record<string, string> = {
      PUSH_DISABLED: "웹 푸시가 꺼져 있어요.", WEEKEND_SKIPPED: "주말에는 발송하지 않아요.",
      BRIEFING_UNAVAILABLE: "발행본이 없어요.", BRIEFING_NOT_READY: "발송할 기사가 준비되지 않았어요.",
      BRIEFING_FINALIZING: "발행 전 최종 검토 중이에요.",
    };
    const note = status[reply.status] ?? (reply.dueSubscriptions === 0 ? "현재 발송할 기기가 없어요." : "");
    return (note + " 제공자 접수 " + reply.delivered + "건 · 실패 " + reply.failed + "건").trim();
  }
  if (change.result === "job") {
    if (reply.briefingDate && reply.briefingDate !== issueDateInKorea()) return "다른 날짜의 생성 상태입니다. 새로고침해 확인해 주세요.";
    if (reply.state === "RUNNING") return "뉴스를 생성 중입니다. 잠시 후 새로고침해 결과를 확인해 주세요.";
    if (reply.state === "FAILED") return "최근 생성 작업에 실패했어요. 발행 상태를 확인해 주세요.";
    if (["IDLE", "COMPLETED"].includes(String(reply.state))) return "진행 중인 작업이 없어요. 현재 발행 상태를 확인해 주세요.";
  }
  if (change.result === "story" && change.target === reply.id
    && reply.editorialState === change.state) return "기사 상태를 저장했어요.";
  if (change.result === "correction" && change.target === reply.storyId
    && reply.afterText === change.data.afterText) return "정정 내용을 저장했어요.";
  if (change.result === "edition" && change.target === reply.editionId
    && reply.state === change.state) return "발행 상태를 저장했어요.";
  throw new AdminError(0);
}
