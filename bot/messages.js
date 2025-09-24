// bot/messages.js
export default {
  welcome:
`🛡️ <b>Measure your heart health — without revealing data</b>

This bot verifies a <i>zero-knowledge (ZK)</i> proof that a private risk score crosses a threshold, without seeing the raw values.

<b>How it works:</b>
• The user enters a name (for display only) and medical parameters.
• The bot computes a risk score <code>S</code> inside a ZK circuit and creates a proof.
• The verifier only learns the result and a model hash — never the raw inputs.

<b>Risk rule used in this demo</b>
Let
<code>S = 2·age + trestbps + chol + thalach + 3·oldpeak10 + 2·cp</code>
(where <code>oldpeak10 = round(oldpeak × 10)</code>)

• <b>High Risk</b> if <code>S ≥ 1000</code>  
• <b>Low Risk</b>  if <code>S &lt; 1000</code>

  help:
`🛠 <b>What this bot does</b>
• <b>Measure & Verify (ZK)</b>: guides the user to enter inputs, creates a ZK proof, verifies it, and returns the result.
• <b>Upload proof.json</b>: verifies an existing proof.

<b>Outputs:</b> only a YES/NO verdict and a model commitment hash. No raw numbers are revealed during verification.

<b>Tip:</b> After generating a proof, <u>download and keep</u> <code>proof.json</code> for future verification.`,

  menu: "Choose an option:",
  disabled:
`🚫 Server-side proving is disabled (ALLOW_SERVER_PROVER=false).
Upload a <code>proof.json</code> or enable proving in .env for the demo.`,

  // Prompts with short explanations & typical ranges
  prompts: {
    name:
`📝 <b>Name</b> (display only; not part of the proof)
Enter, e.g.: <code>Alice Doe</code>`,
    age:
`📊 <b>Age</b> (years, integer)
Typical range: 0–120
Enter, e.g.: <code>55</code>`,
    trestbps:
`🩺 <b>Resting Blood Pressure</b> (<code>trestbps</code>, mmHg, integer)
Typical range: 90–200 mmHg
Enter, e.g.: <code>130</code>`,
    chol:
`🧪 <b>Serum Cholesterol</b> (<code>chol</code>, mg/dL, integer)
Typical range: 100–600 mg/dL
Enter, e.g.: <code>240</code>`,
    thalach:
`❤️ <b>Max Heart Rate Achieved</b> (<code>thalach</code>, bpm, integer)
Typical range: 60–220 bpm
Enter, e.g.: <code>150</code>`,
    oldpeak:
`📉 <b>ST Depression</b> (<code>oldpeak</code>, decimal, e.g. 2.3)
It will be scaled internally (×10) for the circuit.
Enter, e.g.: <code>2.3</code>`,
    cp:
`💬 <b>Chest Pain Type</b> (<code>cp</code>, integer category)
Conventional: 0–3 (typical encodings)
Enter, e.g.: <code>2</code>`,
  },

  verifying: "🔍 Verifying proof…",
  proving: "⏳ Creating proof from your inputs (ZK)…",
  saved:
"📦 The proof file <code>proof.json</code> is attached.\n<b>Please download and keep</b> it for future verification.",
  badBundle: "⚠️ Invalid proof bundle (expecting { proof, publicSignals }).",
  failed: "❌ Proof failed verification. Rebuild artifacts & re-prove.",
  cancel: "✅ Flow cancelled. Use the menu to start again.",
};

