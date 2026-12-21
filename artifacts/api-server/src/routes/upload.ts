import { Router } from "express";
import { promises as fs } from "fs";
import path from "path";
import { nanoid } from "nanoid";

const router: Router = Router();

const UPLOAD_DIR = path.join(process.cwd(), "uploads");

async function ensureDir() {
  try {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
  } catch {
    // ignore
  }
}

// Accepts JSON: { dataUrl, name?, kind? }
// dataUrl = "data:image/png;base64,...."
router.post("/", async (req, res) => {
  const { dataUrl, name, kind } = req.body as {
    dataUrl?: string;
    name?: string;
    kind?: string;
  };
  if (!dataUrl || !dataUrl.startsWith("data:")) {
    res.status(400).json({ error: "dataUrl required" });
    return;
  }
  try {
    await ensureDir();
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      res.status(400).json({ error: "invalid dataUrl" });
      return;
    }
    const mime = match[1] ?? "application/octet-stream";
    const ext = mime.split("/")[1]?.split("+")[0] || "bin";
    const filename = `${nanoid()}.${ext}`;
    const filepath = path.join(UPLOAD_DIR, filename);
    const buffer = Buffer.from(match[2] ?? "", "base64");
    await fs.writeFile(filepath, buffer);
    res.json({
      ok: true,
      url: `/api/upload/${filename}`,
      name: name || filename,
      kind: kind || (mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : "file"),
      mime,
    });
  } catch (err) {
    req.log.error({ err }, "upload err");
    res.status(500).json({ error: "server error" });
  }
});

router.get("/:filename", async (req, res) => {
  const filename = req.params["filename"];
  if (!filename || filename.includes("..") || filename.includes("/")) {
    res.status(400).json({ error: "invalid filename" });
    return;
  }
  const filepath = path.join(UPLOAD_DIR, filename);
  try {
    await fs.access(filepath);
    res.sendFile(filepath);
  } catch {
    res.status(404).json({ error: "not found" });
  }
});

export default router;
