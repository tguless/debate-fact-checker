import { prisma } from "./prisma";

// Both public entry points share one small ledger across all server processes.
export async function reserveAnalysis(videoId: string, agentMode: boolean) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(71842022)`;
    const now = Date.now();
    const minute = new Date(now - 60_000);
    await tx.analysisRequest.deleteMany({ where: { createdAt: { lte: new Date(now - 3_600_000) } } });
    const requests = await tx.analysisRequest.findMany({ orderBy: { createdAt: "asc" } });
    const recent = requests.filter((row) => row.createdAt > minute);
    if (requests.length >= 30 || recent.length >= 10 || recent.some((row) => row.videoId === videoId)) {
      const delay = requests.length >= 30
        ? Math.ceil((requests[0].createdAt.getTime() + 3_600_000 - now) / 1000)
        : 60;
      return { limited: true as const, retryAfter: Math.max(1, delay) };
    }
    await tx.analysisRequest.create({ data: { videoId } });
    const analysis = await tx.analysis.create({
      data: {
        videoId, videoUrl: `https://www.youtube.com/watch?v=${videoId}`, agentMode,
        status: agentMode ? "PENDING" : "FETCHING_TRANSCRIPT",
      },
    });
    return { limited: false as const, analysis };
  });
}

export function tooManyRequests(seconds: number) {
  return Response.json(
    { error: "This video was just requested or the analysis limit was reached. Please try again later." },
    { status: 429, headers: { "Retry-After": String(seconds) } },
  );
}
