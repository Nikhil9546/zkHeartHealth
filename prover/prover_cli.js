#!/usr/bin/env node
import { groth16 } from "snarkjs";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { spawn } from "child_process";


const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);


const ROOT = path.resolve(__dirname, "..");
const ART = path.join(ROOT, "artifacts");
const WASM = path.join(ART, "heart_threshold_js", "heart_threshold.wasm");
const GENWIT = path.join(ART, "heart_threshold_js", "generate_witness.js");
const ZKEY = path.join(ART, "heart_threshold_0001.zkey");


function exists(p){ try { fs.accessSync(p); return true; } catch { return false; } }
function readJSON(p){ return JSON.parse(fs.readFileSync(p, "utf8")); }


async function generateWitness(inputPath, wtnsPath){
return new Promise((resolve, reject) => {
const proc = spawn("node", [GENWIT, WASM, inputPath, wtnsPath], { stdio: "inherit" });
proc.on("exit", (code) => code === 0 ? resolve() : reject(new Error("witness gen failed")));
});
}


async function main(){
const inPath = process.argv[2] || path.join(ROOT, "circuits", "input.example.json");
const outPath = process.argv[3] || path.join(__dirname, "proof.json");


if (!exists(WASM) || !exists(ZKEY)) {
console.error("Artifacts missing. Run `npm run all` at repo root.");
process.exit(1);
}


const wtnsPath = path.join(__dirname, "witness.wtns");
await generateWitness(inPath, wtnsPath);


const { proof, publicSignals } = await groth16.prove(ZKEY, wtnsPath);
const bundle = { proof, publicSignals };
fs.writeFileSync(outPath, JSON.stringify(bundle, null, 2));
console.log("✅ Wrote", outPath);
}


main().catch((e) => { console.error(e); process.exit(1); });
