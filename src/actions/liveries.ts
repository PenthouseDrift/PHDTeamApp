// Split large embedded photos before the request crosses the server-action boundary.
import {
  listDesigns,
  readDesignPart,
  writeDesignPart,
  publishDesign,
} from "./livery-store";
import { designChunks } from "@/lib/livery-transfer";

export async function listLiveries(): Promise<
  { id: string; name: string; kind?: string; updatedAt: number }[]
> {
  return listDesigns();
}

export async function loadLivery(id: string): Promise<string> {
  const first = await readDesignPart(id, 0, null);
  const chunks = [first.data];
  for (let i = 1; i < first.count; i++) {
    chunks.push((await readDesignPart(id, i, first.revision)).data);
  }
  return chunks.join("");
}

export async function saveLivery(
  id: string | null,
  name: string,
  json: string,
  kind = "body",
): Promise<string> {
  const chunks = designChunks(json);
  const revision = crypto.randomUUID();
  for (let i = 0; i < chunks.length; i++)
    await writeDesignPart(revision, i, chunks[i]);
  return publishDesign(id, name, revision, chunks.length, kind);
}
