export const maxParts = 24;
export const chunkSize = 1024 * 1024;

export function designChunks(json: string) {
  const bytes = new TextEncoder().encode(json);
  if (bytes.length > chunkSize * maxParts)
    throw new Error(
      "Reduce the images to save this design. The limit is 24 MB.",
    );
  const data = JSON.parse(json);
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new Error("Invalid design.");
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  for (let start = 0; start < bytes.length; start += chunkSize) {
    chunks.push(
      decoder.decode(bytes.subarray(start, start + chunkSize), {
        stream: start + chunkSize < bytes.length,
      }),
    );
  }
  return chunks;
}
