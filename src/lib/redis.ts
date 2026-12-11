import { Redis } from "@upstash/redis";

const client = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
  retry: {
    retries: 5,
    backoff: (retryCount) =>
      Math.min(1000 * Math.pow(2, retryCount), 30000),
  },
});

/**
 * Fewer, bigger requests to Redis.
 *
 * Every Redis command is an HTTPS request, and a request costs real CPU on the server (the fetch, the TLS, reading and parsing
 * the answer). A page asks for a lot of things at once, so the library's "auto pipelining" folds the commands issued together
 * into one request. Two things made it fold far less than it could:
 *
 *  1. It leaves out `hgetall`, `smembers`, `zrange`, `lrange` and `hkeys`, which are the commands a member's page leans on most,
 *     so each of those went out as its own request. They are sent through the same batch here.
 *  2. It only waits two microtasks for more commands to arrive, so commands from loaders that awaited something first (the
 *     session, say) missed the batch. It now waits until the current turn of the event loop is over, which is well under a
 *     millisecond and puts every command a render asked for in the same request.
 *
 * Results are the same either way (a batch returns each command's own answer). If the library's internals ever differ from what
 * this expects, nothing here is applied and every call goes through as normal.
 */
const BATCHED_READS = new Set(["hgetall", "smembers", "zrange", "lrange", "hkeys"]);

type Executor = {
  withAutoPipeline: (mode: "read" | "write", run: (pipeline: Record<string, (...args: unknown[]) => unknown>) => void) => Promise<unknown>;
};

function batchable(redisClient: Redis): { executor: Executor; proto: { deferExecution?: unknown } } | null {
  try {
    const executor = (redisClient as unknown as { autoPipelineExecutor?: Executor }).autoPipelineExecutor;
    if (!executor || typeof executor.withAutoPipeline !== "function") return null;
    const proto = Object.getPrototypeOf(executor) as { deferExecution?: unknown };
    if (typeof proto.deferExecution !== "function") return null;
    return { executor, proto };
  } catch {
    return null;
  }
}

function withBatching(redisClient: Redis): Redis {
  const found = batchable(redisClient);
  if (!found) return redisClient;
  const { executor, proto } = found;

  // Wait for the end of this turn of the event loop (not just two microtasks) before sending the batch.
  proto.deferExecution = () =>
    new Promise<void>((resolve) => {
      if (typeof setImmediate === "function") setImmediate(resolve);
      else setTimeout(resolve, 0);
    });

  return new Proxy(redisClient, {
    get(target, prop) {
      if (typeof prop === "string" && BATCHED_READS.has(prop)) {
        return (...args: unknown[]) =>
          executor.withAutoPipeline("read", (pipeline) => {
            pipeline[prop](...args);
          });
      }
      return Reflect.get(target, prop);
    },
  });
}

export const redis: Redis = withBatching(client);
