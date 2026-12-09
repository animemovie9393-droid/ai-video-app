const express = require("express");
const app = express();
app.use(express.json());
app.use(express.static("public"));

const KEY = process.env.FAL_KEY;
const MODEL = process.env.FAL_MODEL || "fal-ai/pika/v2.2/text-to-video";
const LIMIT = Number(process.env.DAILY_LIMIT || 10);
const headers = { Authorization: "Key " + KEY, "Content-Type": "application/json" };

const jobs = new Map();
let day = new Date().toDateString();
let count = 0;

app.post("/api/generate", async (req, res) => {
  try {
    if (!KEY) return res.status(500).json({ error: "FAL_KEY not set" });
    const prompt = String(req.body.prompt || "").trim().slice(0, 500);
    if (!prompt) return res.status(400).json({ error: "Prompt is empty" });
    const today = new Date().toDateString();
    if (today !== day) { day = today; count = 0; }
    if (count >= LIMIT) return res.status(429).json({ error: "Daily limit reached" });

    const r = await fetch("https://queue.fal.run/" + MODEL, {
      method: "POST", headers, body: JSON.stringify({ prompt }),
    });
    const data = await r.json();
    if (!r.ok) return res.status(502).json({ error: JSON.stringify(data).slice(0, 300) });
    count++;
    jobs.set(data.request_id, { statusUrl: data.status_url, responseUrl: data.response_url });
    res.json({ id: data.request_id });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get("/api/status/:id", async (req, res) => {
  try {
    const job = jobs.get(req.params.id);
    if (!job) return res.status(404).json({ error: "Unknown job" });
    const s = await (await fetch(job.statusUrl, { headers })).json();
    if (s.status !== "COMPLETED") return res.json({ status: "pending" });
    const r = await fetch(job.responseUrl, { headers });
    const data = await r.json();
    const url = data.video && data.video.url;
    if (!r.ok || !url) return res.json({ status: "failed", error: JSON.stringify(data).slice(0, 300) });
    jobs.delete(req.params.id);
    res.json({ status: "done", video: url });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.listen(process.env.PORT || 3000, () => console.log("Running"));
