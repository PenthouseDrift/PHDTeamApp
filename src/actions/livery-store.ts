"use server";

import { randomUUID } from "node:crypto";
import { auth } from "@/lib/auth";
import { redis } from "@/lib/redis";
import { chunkSize, maxParts } from "@/lib/livery-transfer";

type Summary = { kind?: string; id: string; name: string; updatedAt: number };
async function owner() {
  const user = (await auth())?.user;
  if (user?.role !== "admin" || !user.id)
    throw new Error("Admin access required.");
  return "liveries:" + encodeURIComponent(user.id);
}
function checkId(id: string) {
  if (
    typeof id !== "string" ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)
  )
    throw new Error("Invalid design ID.");
}
function checkPart(index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= maxParts)
    throw new Error("Invalid design part.");
}
export async function listDesigns(): Promise<Summary[]> {
  const key = await owner();
  const rows = await redis.hgetall<Record<string, Summary>>(key);
  return Object.values(rows ?? {}).sort((a, b) => b.updatedAt - a.updatedAt);
}
export async function writeDesignPart(
  revision: string,
  index: number,
  data: string,
) {
  const key = await owner();
  checkId(revision);
  checkPart(index);
  // A multibyte character can straddle two chunks. Prefix each part so the
  // Redis client never auto-decodes a partial document as JSON.
  if (
    typeof data !== "string" ||
    !data.length ||
    Buffer.byteLength(data) > chunkSize + 3
  )
    throw new Error("Invalid design part.");
  const upload = key + ":upload:" + revision;
  await redis
    .multi()
    .hset(upload, { [index]: "!" + data })
    .expire(upload, 900)
    .exec();
}

// The existing design stays readable through a failed or interrupted upload.
// Publish the new payload and metadata together only when every part exists.
const commit = `
if ARGV[1] == "update" and redis.call("HEXISTS",KEYS[1],ARGV[2]) == 0 then return 0 end
if redis.call("HLEN",KEYS[2]) ~= tonumber(ARGV[3]) then return 0 end
for i=0,tonumber(ARGV[3])-1 do
 if redis.call("HEXISTS",KEYS[2],tostring(i)) == 0 then return 0 end
end
redis.call("RENAME",KEYS[2],KEYS[3])
redis.call("PERSIST",KEYS[3])
redis.call("HSET",KEYS[3],"revision",ARGV[4],"count",ARGV[3])
redis.call("HSET",KEYS[1],ARGV[2],ARGV[5])
return 1`;

export async function publishDesign(
  id: string | null,
  name: string,
  revision: string,
  count: number,
  kind = "body",
): Promise<string> {
  const key = await owner();
  const target = id ?? randomUUID();
  checkId(target);
  checkId(revision);
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > maxParts ||
    typeof name !== "string" ||
    !name.trim() ||
    name.trim().length > 80
  )
    throw new Error("Invalid design or name.");
  const summary: Summary = {
    kind: kind === "controller" || kind === "chassis" ? kind : "body",
    id: target,
    name: name.trim(),
    updatedAt: Date.now(),
  };
  const ok = await redis.eval(
    commit,
    [key, key + ":upload:" + revision, key + ":data:" + target],
    [
      id === null ? "new" : "update",
      target,
      String(count),
      revision,
      JSON.stringify(summary),
    ],
  );
  if (ok !== 1)
    throw new Error("Could not save this design. Retry the upload.");
  return target;
}
export async function readDesignPart(
  id: string,
  index: number,
  revision: string | null,
) {
  const key = await owner();
  checkId(id);
  checkPart(index);
  const row = await redis.hmget<Record<string, string | number>>(
    key + ":data:" + id,
    "revision",
    "count",
    String(index),
  );
  const data = row?.[index];
  if (
    !row ||
    typeof row.revision !== "string" ||
    (index > 0 && revision !== row.revision) ||
    typeof data !== "string" ||
    !data.startsWith("!")
  )
    throw new Error("Design unavailable or changed. Reopen the design.");
  return {
    revision: row.revision,
    count: Number(row.count),
    data: data.slice(1),
  };
}
