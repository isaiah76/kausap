import { prisma } from "./prisma.js";
import { getEmbedding } from "./ai.js";

/**
 * Searches pgvector for chunks matching the user's question
 */
export async function retrieveRelevantContext(
  workspaceId: string,
  userQuery: string,
  limit = 3,
  similarityThreshold = 0.5,
): Promise<string> {
  const queryVector = await getEmbedding(userQuery);
  const vectorStr = `[${queryVector.join(",")}]`;

  // Cosine similarity search against workspace chunks
  const matchedChunks = await prisma.$queryRaw<Array<{ content: string; similarity: number }>>`
    SELECT "content", 1 - ("embedding" <=> ${vectorStr}::vector) AS similarity
    FROM "DocumentChunk"
    WHERE "workspaceId" = ${workspaceId}
    ORDER BY "embedding" <=> ${vectorStr}::vector
    LIMIT ${limit};
  `;

  return matchedChunks
    .filter((chunk) => chunk.similarity >= similarityThreshold)
    .map((chunk) => chunk.content)
    .join("\n\n---\n\n");
}
