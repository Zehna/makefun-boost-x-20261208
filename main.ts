import fs from "node:fs";
import path from "node:path";

const BOT_DIR: string = process.env.MAKEFUN_BOT_DIR ?? "/bot";
const OUTPUT_DIR: string = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const EXPECTED_HANDLE: string = "yduahhhh";
const X_POST_URL_RE: RegExp = /^https:\/\/x\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d+)$/;

interface PostsPayload {
  posts: string[];
}

interface ParsedPost {
  handle: string;
  statusId: string;
  canonicalUrl: string;
}

function parsePostUrl(rawUrl: string, index: number): ParsedPost {
  const match = X_POST_URL_RE.exec(rawUrl);
  if (!match) {
    throw new Error(`posts[${index}] is not a valid https://x.com/<handle>/status/<id> URL`);
  }

  const handle = match[1].toLowerCase();
  const statusId = match[2];

  if (handle === "makefunai") {
    throw new Error(`posts[${index}] must not belong to @makefunai`);
  }

  if (handle !== EXPECTED_HANDLE) {
    throw new Error(`posts[${index}] must belong to @${EXPECTED_HANDLE}, got @${match[1]}`);
  }

  return {
    handle,
    statusId,
    canonicalUrl: `https://x.com/${handle}/status/${statusId}`,
  };
}

function validateAndCanonicalizePosts(entries: string[]): string[] {
  if (entries.length < 1 || entries.length > 4) {
    throw new Error(`POSTS.json 'posts' must contain 1 to 4 URLs, got ${entries.length}`);
  }

  let primaryHandle: string | null = null;
  const seenStatusIds = new Set<string>();
  const canonicalPosts: string[] = [];

  for (let i = 0; i < entries.length; i++) {
    const parsed = parsePostUrl(entries[i], i);

    if (primaryHandle === null) {
      primaryHandle = parsed.handle;
    } else if (parsed.handle !== primaryHandle) {
      throw new Error(`All posts must come from one handle (@${primaryHandle}), got @${parsed.handle}`);
    }

    if (seenStatusIds.has(parsed.statusId)) {
      continue;
    }
    seenStatusIds.add(parsed.statusId);
    canonicalPosts.push(parsed.canonicalUrl);
  }

  return canonicalPosts;
}

function readPostsFile(botDir: string): PostsPayload {
  const inputPath = path.join(botDir, "POSTS.json");
  const rawText = fs.readFileSync(inputPath, "utf8");
  const parsed: unknown = JSON.parse(rawText);

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("POSTS.json must be a JSON object");
  }

  const record = parsed as Record<string, unknown>;
  if (!Array.isArray(record.posts)) {
    throw new Error("POSTS.json must contain a 'posts' array");
  }

  const entries = record.posts.map((item: unknown): string => {
    if (typeof item !== "string") {
      throw new Error("Each entry in 'posts' must be a string");
    }
    return item.trim();
  });

  return { posts: validateAndCanonicalizePosts(entries) };
}

function writeCanonicalOutput(outputDir: string, payload: PostsPayload): void {
  fs.mkdirSync(outputDir, { recursive: true });
  const outputPath = path.join(outputDir, "POSTS.json");
  const serialized = `${JSON.stringify(payload, null, 2)}\n`;
  fs.writeFileSync(outputPath, serialized, { encoding: "utf8", mode: 0o644 });
  fs.chmodSync(outputPath, 0o644);
}

function main(): void {
  const payload = readPostsFile(BOT_DIR);
  writeCanonicalOutput(OUTPUT_DIR, payload);
}

try {
  main();
} catch (error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Error: ${message}\n`);
  process.exit(1);
}
