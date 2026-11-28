// Local file uploads (MediaAsset).
// Flow: POST /uploads -> { uploadId, key, uploadUrl } ; the client PUTs the
// raw bytes to uploadUrl (HMAC token, no session cookie needed); then
// POST /:id/complete verifies size + SHA-256 checksum on disk and flips the
// asset QUARANTINED -> READY (or REJECTED). Downloads are the same HMAC
// mechanism: GET /:id/download returns a 15-minute signed content URL.
// Files are never served without a valid token; the upload dir is not mounted
// as static content.
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import express, { Router, type Request, type Response } from "express";
import { z } from "zod";
import { env } from "../../config/env";
import { prisma } from "../../lib/prisma";
import { asyncHandler, badRequest, forbidden, notFound } from "../../lib/http";
import { authenticate, requireAuth } from "../../middleware/auth";

export const filesRouter: Router = Router();
filesRouter.use(authenticate);

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_CONTENT_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
};
const DOWNLOAD_TOKEN_TTL_MS = 15 * 60 * 1000;
const UPLOAD_TOKEN_TTL_MS = 60 * 60 * 1000;

const uploadSchema = z.object({
  purpose: z.string().trim().max(64).optional(),
  contentType: z.string().trim().min(1, "contentType is required"),
  size: z.number().int().positive("size must be a positive byte count"),
  checksum: z.string().trim().length(64, "checksum must be a SHA-256 hex digest").optional(),
});

const completeSchema = z.object({
  checksum: z.string().trim().length(64, "checksum must be a SHA-256 hex digest").optional(),
});

function uploadDir(): string {
  return resolve(process.cwd(), env.UPLOAD_DIR);
}

function filePathFor(storageKey: string): string {
  return join(uploadDir(), storageKey);
}

type TokenPurpose = "upload" | "download";

function signToken(assetId: string, purpose: TokenPurpose, expiresAtMs: number): string {
  const payload = `${assetId}.${purpose}.${expiresAtMs}`;
  const hmac = createHmac("sha256", env.SESSION_SECRET).update(payload).digest("hex");
  return `${payload}.${hmac}`;
}

function verifyToken(token: string, purpose: TokenPurpose): { assetId: string } | null {
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [assetId, tokenPurpose, expiresRaw, hmac] = parts as [string, string, string, string];
  if (tokenPurpose !== purpose) return null;
  const expiresAtMs = Number(expiresRaw);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs < Date.now()) return null;
  const expected = createHmac("sha256", env.SESSION_SECRET).update(`${assetId}.${purpose}.${expiresAtMs}`).digest("hex");
  const a = Buffer.from(hmac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return { assetId };
}

async function loadOwnedAsset(req: Request, id: string) {
  const asset = await prisma.mediaAsset.findUnique({ where: { id } });
  if (!asset) throw notFound("File not found");
  const isOwner = asset.ownerId !== null && asset.ownerId === req.userId;
  const isStaffReader = req.permissions?.includes("files.read") ?? false;
  if (!isOwner && !isStaffReader) throw forbidden("You do not own this file");
  return asset;
}

filesRouter.post(
  "/uploads",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = uploadSchema.parse(req.body);
    const ext = ALLOWED_CONTENT_TYPES[input.contentType];
    if (!ext) {
      throw badRequest("Unsupported content type. Only images (jpeg/png/webp/gif) and PDF are allowed.", {
        contentType: ["Unsupported content type"],
      });
    }
    if (input.size > MAX_FILE_BYTES) {
      throw badRequest("File is too large. Maximum size is 10 MB.", { size: ["File exceeds 10 MB"] });
    }
    const storageKey = `${randomUUID()}.${ext}`;
    await mkdir(uploadDir(), { recursive: true });
    const asset = await prisma.mediaAsset.create({
      data: {
        storageKey,
        visibility: "PRIVATE",
        contentType: input.contentType,
        size: input.size,
        checksum: input.checksum ?? null,
        status: "QUARANTINED",
        purpose: input.purpose ?? null,
        ownerId: req.userId ?? null,
      },
    });
    const expiresAt = new Date(Date.now() + UPLOAD_TOKEN_TTL_MS);
    const token = signToken(asset.id, "upload", expiresAt.getTime());
    res.status(201).json({
      data: {
        uploadId: asset.id,
        key: storageKey,
        uploadUrl: `/api/v1/files/${asset.id}/content?token=${encodeURIComponent(token)}`,
        expiresAt: expiresAt.toISOString(),
      },
    });
  }),
);

// Raw-bytes upload. Auth is the HMAC token in the query string (the upload
// client may not hold a session cookie); the token is bound to this asset.
filesRouter.put(
  "/:id/content",
  express.raw({ type: "*/*", limit: "10mb" }),
  asyncHandler(async (req, res) => {
    const id = req.params.id as string;
    const token = typeof req.query.token === "string" ? req.query.token : "";
    const verified = verifyToken(token, "upload");
    if (!verified || verified.assetId !== id) throw forbidden("Invalid or expired upload token");
    const asset = await prisma.mediaAsset.findUnique({ where: { id } });
    if (!asset) throw notFound("File not found");
    if (asset.status === "READY") throw badRequest("This file has already been uploaded");
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || body.length === 0) throw badRequest("Request body must contain the file bytes");
    if (body.length > MAX_FILE_BYTES) throw badRequest("File is too large. Maximum size is 10 MB.");
    await mkdir(uploadDir(), { recursive: true });
    await writeFile(filePathFor(asset.storageKey), body);
    res.status(200).json({ data: { uploaded: true, bytes: body.length } });
  }),
);

filesRouter.post(
  "/:id/complete",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = req.params.id as string;
    const input = completeSchema.parse(req.body ?? {});
    const asset = await loadOwnedAsset(req, id);
    const path = filePathFor(asset.storageKey);
    if (!existsSync(path)) {
      await prisma.mediaAsset.update({ where: { id }, data: { status: "REJECTED" } });
      throw badRequest("No uploaded file was found for this upload. Upload the bytes first.");
    }
    const bytes = await readFile(path);
    const actualChecksum = createHash("sha256").update(bytes).digest("hex");
    const expectedChecksum = input.checksum ?? asset.checksum;
    const sizeOk = bytes.length === asset.size;
    const checksumOk = expectedChecksum === null || expectedChecksum === actualChecksum;
    if (!sizeOk || !checksumOk) {
      await unlink(path).catch(() => undefined);
      await prisma.mediaAsset.update({ where: { id }, data: { status: "REJECTED" } });
      throw badRequest(
        !sizeOk
          ? `Uploaded size ${bytes.length} does not match declared size ${asset.size}`
          : "Uploaded checksum does not match the declared checksum",
      );
    }
    const updated = await prisma.mediaAsset.update({ where: { id }, data: { status: "READY" } });
    res.status(200).json({
      data: { id: updated.id, storageKey: updated.storageKey, status: updated.status, size: updated.size, contentType: updated.contentType },
    });
  }),
);

filesRouter.get(
  "/:id/download",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = req.params.id as string;
    const asset = await loadOwnedAsset(req, id);
    if (asset.status !== "READY") throw badRequest("File is not ready for download");
    const expiresAt = new Date(Date.now() + DOWNLOAD_TOKEN_TTL_MS);
    const token = signToken(asset.id, "download", expiresAt.getTime());
    res.status(200).json({
      data: {
        url: `/api/v1/files/${asset.id}/content?token=${encodeURIComponent(token)}`,
        expiresAt: expiresAt.toISOString(),
        contentType: asset.contentType,
        size: asset.size,
      },
    });
  }),
);

filesRouter.get(
  "/:id/content",
  asyncHandler(async (req: Request, res: Response) => {
    const id = req.params.id as string;
    const token = typeof req.query.token === "string" ? req.query.token : "";
    const verified = verifyToken(token, "download");
    if (!verified || verified.assetId !== id) throw forbidden("Invalid or expired download token");
    const asset = await prisma.mediaAsset.findUnique({ where: { id } });
    if (!asset || asset.status !== "READY") throw notFound("File not found");
    const path = filePathFor(asset.storageKey);
    if (!existsSync(path)) throw notFound("File not found");
    const info = await stat(path);
    res.setHeader("Content-Type", asset.contentType);
    res.setHeader("Content-Length", String(info.size));
    res.setHeader("Content-Disposition", `attachment; filename="${asset.storageKey}"`);
    res.setHeader("Cache-Control", "private, max-age=900");
    createReadStream(path).pipe(res);
  }),
);
