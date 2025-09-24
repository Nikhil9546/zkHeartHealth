// bot/index.js
import { Telegraf, Markup } from "telegraf";
import * as fs from "fs";
import * as fsp from "fs/promises";
import path from "path";
import os from "os";
import { fileURLToPath } from "url";
import dns from "dns";
import https from "https";
import dotenv from "dotenv";
import { groth16 } from "snarkjs";
import { spawn } from "child_process";
import msgs from "./messages.js";

// ---------- Resolve repo root & load .env ----------
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
dotenv.config({ path: path.join(ROOT, ".env") });

// ---------- Prefer IPv4 (fix ETIMEDOUT in some networks/VPNs) ----------
dns.setDefaultResultOrder?.("ipv4first");
const ipv4Agent = new https.Agent({ keepAlive: true, family: 4 });

// ---------- Env & Telegraf ----------
const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) {
  console.error("Missing TELEGRAM_BOT_TOKEN in .env at repo root");
  process.exit(1);
}
const ALLOW_SERVER_PROVER = String(process.env.ALLOW_SERVER_PROVER ?? "true").toLowerCase() === "true";

const bot = new Telegraf(token, {
  telegram: { agent: ipv4Agent, apiRoot: process.env.TELEGRAM_API_ROOT || "https://api.telegram.org" },
});

// ---------- Artifacts ----------
const VK_PATH = path.join(ROOT, "artifacts", "verification_key.json");
const WASM   = path.join(ROOT, "artifacts", "heart_threshold_js", "heart_threshold.wasm");
const GENWIT = path.join(ROOT, "artifacts", "heart_threshold_js", "generate_witness.js");
const ZKEY   = path.join(ROOT, "artifacts", "heart_threshold_0001.zkey");
for (const p of [VK_PATH, WASM, GENWIT, ZKEY]) {
  if (!fs.existsSync(p)) {
    console.error(`Missing artifact: ${p}\nRun \`npm run all\` at repo root.`);
    process.exit(1);
  }
}
const verificationKey = JSON.parse(fs.readFileSync(VK_PATH, "utf8"));

// ---------- Menu ----------
function menu() {
  return Markup.keyboard([
    ["🧪 Measure & Verify (ZK)", "📥 Upload existing proof.json"],
    ["❌ Cancel"]
  ]).resize();
}

// ---------- HTML escape (prevents Telegram parse errors) ----------
function escapeHtml(s = "") {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// ---------- UI helpers ----------
function prettyCard({ name, claim, modelCommitment }) {
  const verdict = Number(claim) === 1
    ? "✅ <b>High Risk</b> (S ≥ 1000)"
    : "🟢 <b>Low Risk</b> (S &lt; 1000)";
  const who = name ? `<b>Name:</b> ${escapeHtml(name)}` : "";
  return (
    `━━━━━━━━━━━━━━━━\n` +
    `${verdict}\n` +
    (who ? `${who}\n` : "") +
    `<b>Model commitment</b>: <code>${modelCommitment}</code>\n` +
    `No raw medical values were disclosed in verification.\n` +
    `━━━━━━━━━━━━━━━━`
  );
}

// ---------- Prover helpers ----------
async function generateWitness(inputPath, wtnsPath) {
  return new Promise((resolve, reject) => {
    const proc = spawn("node", [GENWIT, WASM, inputPath, wtnsPath], { stdio: "inherit" });
    proc.on("exit", (code) => (code === 0 ? resolve() : reject(new Error("witness gen failed"))));
  });
}
async function proveFromFeatures(features) {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "zkheart-"));
  const inputPath = path.join(tmpDir, "input.json");
  const wtnsPath = path.join(tmpDir, "witness.wtns");
  await fsp.writeFile(inputPath, JSON.stringify({ features }));
  await generateWitness(inputPath, wtnsPath);
  const { proof, publicSignals } = await groth16.prove(ZKEY, wtnsPath);
  return { proof, publicSignals, tmpDir };
}

// ---------- Simple per-chat session FSM (asks Name, then inputs) ----------
const Steps = {
  IDLE: "idle",
  NAME: "name",
  AGE: "age",
  TREST: "trestbps",
  CHOL: "chol",
  THAL: "thalach",
  OLD: "oldpeak",
  CP: "cp",
};
const session = new Map(); // chatId -> { step, name, age, trestbps, chol, thalach, oldpeak, cp }

function startFlow(chatId) {
  session.set(chatId, { step: Steps.NAME });
}
function cancelFlow(chatId) {
  session.delete(chatId);
}
function getFlow(chatId) {
  return session.get(chatId);
}
async function promptNext(ctx) {
  const st = getFlow(ctx.chat.id);
  if (!st) return;
  switch (st.step) {
    case Steps.NAME:  return ctx.reply(msgs.prompts.name,    { parse_mode: "HTML" });
    case Steps.AGE:   return ctx.reply(msgs.prompts.age,     { parse_mode: "HTML" });
    case Steps.TREST: return ctx.reply(msgs.prompts.trestbps,{ parse_mode: "HTML" });
    case Steps.CHOL:  return ctx.reply(msgs.prompts.chol,    { parse_mode: "HTML" });
    case Steps.THAL:  return ctx.reply(msgs.prompts.thalach, { parse_mode: "HTML" });
    case Steps.OLD:   return ctx.reply(msgs.prompts.oldpeak, { parse_mode: "HTML" });
    case Steps.CP:    return ctx.reply(msgs.prompts.cp,      { parse_mode: "HTML" });
  }
}

function isIntInRange(v) { return Number.isInteger(v) && v >= 0 && v < 65536; }
function toInt(s) { const n = Number(s); return Number.isFinite(n) ? Math.trunc(n) : NaN; }
function toFloat(s) { const n = Number(s); return Number.isFinite(n) ? n : NaN; }

// ---------- Bot handlers ----------
bot.start((ctx) => ctx.reply(msgs.welcome, { parse_mode: "HTML", ...menu() }));
bot.command("help", (ctx) => ctx.reply(msgs.help, { parse_mode: "HTML", ...menu() }));

bot.hears("❌ Cancel", (ctx) => {
  cancelFlow(ctx.chat.id);
  return ctx.reply(msgs.cancel, { parse_mode: "HTML", ...menu() });
});

bot.hears("🧪 Measure & Verify (ZK)", async (ctx) => {
  if (!ALLOW_SERVER_PROVER) {
    return ctx.reply(msgs.disabled, { parse_mode: "HTML", ...menu() });
  }
  startFlow(ctx.chat.id);
  await promptNext(ctx);
});

bot.hears("📥 Upload existing proof.json", (ctx) => {
  return ctx.reply("Please upload your <code>proof.json</code> file.", { parse_mode: "HTML" });
});

// FSM input
bot.on("text", async (ctx) => {
  const st = getFlow(ctx.chat.id);
  const txt = (ctx.message?.text || "").trim();
  if (!st) return; // not in guided flow

  try {
    switch (st.step) {
      case Steps.NAME: {
        if (!txt) return ctx.reply("Please enter a non-empty name.", { parse_mode: "HTML" });
        st.name = txt;
        st.step = Steps.AGE;
        return promptNext(ctx);
      }
      case Steps.AGE: {
        const n = toInt(txt);
        if (!isIntInRange(n) || n > 120) return ctx.reply("Enter an integer 0–120.", { parse_mode: "HTML" });
        st.age = n;
        st.step = Steps.TREST;
        return promptNext(ctx);
      }
      case Steps.TREST: {
        const n = toInt(txt);
        if (!isIntInRange(n) || n < 60 || n > 300) return ctx.reply("Enter an integer 60–300 (mmHg).", { parse_mode: "HTML" });
        st.trestbps = n;
        st.step = Steps.CHOL;
        return promptNext(ctx);
      }
      case Steps.CHOL: {
        const n = toInt(txt);
        if (!isIntInRange(n) || n < 50 || n > 800) return ctx.reply("Enter an integer 50–800 (mg/dL).", { parse_mode: "HTML" });
        st.chol = n;
        st.step = Steps.THAL;
        return promptNext(ctx);
      }
      case Steps.THAL: {
        const n = toInt(txt);
        if (!isIntInRange(n) || n < 40 || n > 240) return ctx.reply("Enter an integer 40–240 (bpm).", { parse_mode: "HTML" });
        st.thalach = n;
        st.step = Steps.OLD;
        return promptNext(ctx);
      }
      case Steps.OLD: {
        const x = toFloat(txt);
        if (!Number.isFinite(x) || x < 0 || x > 20) return ctx.reply("Enter a decimal 0.0–20.0 (e.g., 2.3).", { parse_mode: "HTML" });
        st.oldpeak = x;
        st.step = Steps.CP;
        return promptNext(ctx);
      }
      case Steps.CP: {
        const n = toInt(txt);
        if (!isIntInRange(n) || n < 0 || n > 3) return ctx.reply("Enter an integer 0–3.", { parse_mode: "HTML" });
        st.cp = n;

        // We have everything — prove & verify
        await ctx.reply(msgs.proving, { parse_mode: "HTML" });

        const oldpeak10 = Math.round(st.oldpeak * 10);
        const features = [st.age, st.trestbps, st.chol, st.thalach, oldpeak10, st.cp];

        const { proof, publicSignals } = await proveFromFeatures(features);

        // Save & send proof.json (no raw inputs inside)
        const outPath = path.join(os.tmpdir(), `proof.${Date.now()}.json`);
        await fsp.writeFile(outPath, JSON.stringify({ proof, publicSignals }, null, 2));
        await ctx.replyWithDocument({ source: outPath, filename: "proof.json" });
        await ctx.reply(msgs.saved, { parse_mode: "HTML" });

        // Verify immediately (demo clarity)
        await ctx.reply(msgs.verifying, { parse_mode: "HTML" });
        const ok = await groth16.verify(verificationKey, publicSignals, proof);
        if (!ok) {
          cancelFlow(ctx.chat.id);
          return ctx.reply(msgs.failed, { parse_mode: "HTML", ...menu() });
        }

        const claim = publicSignals[0];
        const modelCommitment = publicSignals[1];
        await ctx.reply(
          prettyCard({ name: st.name, claim, modelCommitment }),
          { parse_mode: "HTML", ...menu() }
        );

        cancelFlow(ctx.chat.id);
        return;
      }
    }
  } catch (err) {
    console.error(err);
    cancelFlow(ctx.chat.id);
    return ctx.reply("⚠️ Something went wrong creating the proof. Please try again.", { ...menu() });
  }
});

// Verify uploaded proof.json
bot.on("document", async (ctx) => {
  try {
    const file = await ctx.telegram.getFile(ctx.message.document.file_id);
    const url = `https://api.telegram.org/file/bot${token}/${file.file_path}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download ${res.status} ${res.statusText}`);
    const buf = await res.arrayBuffer();

    let json;
    try { json = JSON.parse(Buffer.from(buf).toString("utf8")); }
    catch { return ctx.reply(msgs.badBundle, { parse_mode: "HTML" }); }

    const { proof, publicSignals } = json || {};
    if (!proof || !publicSignals) return ctx.reply(msgs.badBundle, { parse_mode: "HTML" });

    await ctx.reply(msgs.verifying, { parse_mode: "HTML" });
    const ok = await groth16.verify(verificationKey, publicSignals, proof);
    if (!ok) return ctx.reply(msgs.failed, { parse_mode: "HTML", ...menu() });

    const claim = publicSignals[0];
    const modelCommitment = publicSignals[1];
    // No name in uploaded proof bundle; card is shown without name here.
    return ctx.reply(prettyCard({ name: "", claim, modelCommitment }), { parse_mode: "HTML", ...menu() });
  } catch (e) {
    console.error(e);
    return ctx.reply("⚠️ Could not process file.", { ...menu() });
  }
});

// ---------- Launch ----------
bot.launch().then(() => console.log("🤖 Heart ZK Bot (Measure & Verify) running"));
process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));

