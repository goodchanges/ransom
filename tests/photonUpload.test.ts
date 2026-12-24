import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PhotonComponent } from "@photon-ai/convex";
import { pictureContent, uploadPicture } from "../convex/lib/photonUpload";

const bytes = new Uint8Array(readFileSync("public/samples/toy-2.jpg"));
const jpeg = new Blob([bytes], { type: "image/jpeg" });
const projectId = "pho_prj_" + "0".repeat(26);
const id = "pho_att_" + "1".repeat(26);
const attachment = { id, projectId, contentType: jpeg.type, sizeBytes: jpeg.size };
const request = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv("PHOTON_PROJECT_ID", projectId);
  vi.stubEnv("PHOTON_API_KEY", "test-only");
  vi.stubGlobal("fetch", request.mockReset());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it.each([200, 201])("uploads JSON followed by the exact approved JPEG and accepts status %i", async status => {
  request.mockResolvedValueOnce(Response.json(attachment, { status }));
  expect(await uploadPicture(jpeg)).toBe(id);
  expect(request).toHaveBeenCalledTimes(1);
  const [url, options] = request.mock.calls[0]!;
  expect(url).toBe(`https://api.photon.codes/v1/projects/${projectId}/attachments`);
  expect(options).toMatchObject({ method: "POST", redirect: "error" });
  const headers = new Headers(options!.headers);
  expect(headers.get("Authorization")).toBe("Bearer test-only");
  expect(headers.get("Photon-Version")).toBe("2026-07-01");
  const type = headers.get("Content-Type");
  expect(type).toMatch(/^multipart\/related; boundary=[\w-]+$/);
  const boundary = type!.split("boundary=")[1]!;
  const payload = Buffer.from(options!.body as ArrayBuffer);
  expect(headers.get("Content-Length")).toBe(String(payload.length));
  const metadata = JSON.stringify({ contentType: "image/jpeg", sizeBytes: bytes.length, filename: "toy.jpg" });
  const expected = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json\r\n\r\n${metadata}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Type: image/jpeg\r\n\r\n`),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  expect(payload.equals(expected)).toBe(true);
});

it("places the entire note and link in the Telegram attachment caption", () => {
  const text = "We have Mr. Buttons.\nhttps://example.org/case/read-only";
  const content: Parameters<PhotonComponent["sendMessage"]>[1]["content"] = pictureContent(id, text);
  expect(content).toEqual({ type: "attachment", attachmentId: id, metadata: { caption: { format: "plain", text } } });
});

it("skips the request with missing configuration, an empty file or a wrong image type or size", async () => {
  for (const file of [
    new Blob([], { type: "image/jpeg" }), new Blob([bytes], { type: "text/plain" }),
    new Blob([new Uint8Array(1024 * 1024 + 1)], { type: "image/jpeg" }),
  ]) expect(await uploadPicture(file)).toBeNull();
  vi.stubEnv("PHOTON_API_KEY", undefined);
  expect(await uploadPicture(jpeg)).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it("falls back to text on transport, HTTP, malformed data and mismatched attachment responses", async () => {
  request.mockRejectedValueOnce(new Error("transport failure"))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(new Response("invalid JSON"))
    .mockResolvedValueOnce(Response.json({ ...attachment, id: "" }))
    .mockResolvedValueOnce(Response.json({ ...attachment, projectId: "other-project" }))
    .mockResolvedValueOnce(Response.json({ ...attachment, sizeBytes: jpeg.size + 1 }))
    .mockResolvedValueOnce(Response.json({ ...attachment, contentType: "image/png" }));
  for (let n = 0; n < 7; n++) expect(await uploadPicture(jpeg)).toBeNull();
  expect(request).toHaveBeenCalledTimes(7);
});

it("aborts a stalled upload so a plain note can still go out", async () => {
  vi.useFakeTimers();
  let start!: () => void;
  const started = new Promise<void>(resolve => { start = resolve; });
  request.mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
    options!.signal!.addEventListener("abort", () => reject(new Error("aborted")));
    start();
  }));
  const answer = uploadPicture(jpeg);
  await started;
  await vi.advanceTimersByTimeAsync(10_000);
  expect(await answer).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});
