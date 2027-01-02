import { reserveAnalysis, tooManyRequests } from "@/lib/analysisLimit";
import { runAgentAnalysis } from "@/lib/agent/run-agent";
import { registerAgentRun, cancelAgentRun, unregisterAgentRun } from "@/lib/agent/run-registry";
import { prisma } from "@/lib/prisma";
import { extractVideoId, fetchVideoMetadata } from "@/lib/youtube";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const requestSchema = z.object({
  url: z.string().min(1),
});

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = requestSchema.safeParse(body);

  if (!parsed.success) {
    return new Response(JSON.stringify({ error: "YouTube URL is required" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const videoId = extractVideoId(parsed.data.url);
  if (!videoId) {
    return new Response(JSON.stringify({ error: "Invalid YouTube URL" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const resultOfReservation = await reserveAnalysis(videoId, true);
  if (resultOfReservation.limited) return tooManyRequests(resultOfReservation.retryAfter);
  const { analysis } = resultOfReservation;

  let metadata;
  try {
    metadata = await fetchVideoMetadata(videoId);
    await prisma.analysis.update({
      where: { id: analysis.id },
      data: {
        title: metadata.title,
        channelName: metadata.channelName,
        channelUrl: metadata.channelUrl,
        thumbnailUrl: metadata.thumbnailUrl,
      },
    });
  } catch {
    await prisma.analysis.update({ where: { id: analysis.id }, data: { status: "FAILED" } });
    return Response.json({ error: "Video metadata unavailable" }, { status: 502 });
  }

  const runController = registerAgentRun(analysis.id);

  const onClientDisconnect = () => {
    cancelAgentRun(analysis.id);
  };
  request.signal.addEventListener("abort", onClientDisconnect);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          clearInterval(heartbeat);
        }
      }, 10_000);

      try {
        send("started", { analysisId: analysis.id, videoId, title: metadata.title });

        for await (const event of runAgentAnalysis(
          analysis.id,
          videoId,
          analysis.videoUrl,
          runController.signal,
        )) {
          if (event.type === "turn") {
            send("turn", event.turn);
          } else if (event.type === "done") {
            send("done", { analysisId: event.analysisId });
          } else if (event.type === "cancelled") {
            send("cancelled", { analysisId: event.analysisId });
          } else if (event.type === "error") {
            send("error", { message: event.message });
          }
        }
      } catch (error) {
        send("error", {
          message: error instanceof Error ? error.message : "Stream failed",
        });
      } finally {
        clearInterval(heartbeat);
        request.signal.removeEventListener("abort", onClientDisconnect);
        unregisterAgentRun(analysis.id);
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
