pragma circom 2.1.6;

include "bitify.circom";        // Num2Bits
include "comparators.circom";   // LessThan
include "poseidon.circom";      // Poseidon

// - oldpeak is scaled by 10 (e.g., 2.3 -> 23) to keep integers
// Weights are small integers for a toy linear model.


template HeartRiskDemo(N, THRESHOLD, WEIGHTS, MAXBITS) {
// PRIVATE inputs
signal input features[N]; // non-negative integers


// PUBLIC outputs
signal output claim; // 1 if Σ(w[i]*x[i]) >= THRESHOLD else 0
signal output modelCommitment; // Poseidon hash of WEIGHTS (commitment)


// Range constraints: force each feature to fit into MAXBITS bits
component bits[N];
for (var i = 0; i < N; i++) {
bits[i] = Num2Bits(MAXBITS);
bits[i].in <== features[i]; // also enforces features[i] >= 0
}


// Compute Σ(w[i]*x[i]) via accumulators
signal prods[N];
for (var j = 0; j < N; j++) {
prods[j] <== features[j] * WEIGHTS[j];
}


signal acc[N+1];
acc[0] <== 0;
for (var k = 0; k < N; k++) {
acc[k+1] <== acc[k] + prods[k];
}
signal sum;
sum <== acc[N];


// Compare sum vs threshold
// LessThan(32): outputs 1 if in[0] < in[1]
component cmp = LessThan(32);
cmp.in[0] <== sum;
cmp.in[1] <== THRESHOLD;
// claim = NOT(sum < THRESHOLD) => sum >= THRESHOLD
claim <== 1 - cmp.out;


// Commitment to weights: Poseidon hash over constants converted to signals
signal wSignals[N];
for (var t = 0; t < N; t++) {
wSignals[t] <-- WEIGHTS[t];
}
component ph = Poseidon(N);
for (var u = 0; u < N; u++) {
ph.inputs[u] <== wSignals[u];
}
modelCommitment <== ph.out;
}


// Demo instantiation
// N = 6 features
// weights: simple integers (tune as you like)
// threshold chosen for demonstration scale
component main = HeartRiskDemo(
6,
1000, // THRESHOLD
[2, 1, 1, 1, 3, 2], // WEIGHTS for [age, trestbps, chol, thalach, oldpeak10, cp]
16 // MAXBITS (each feature < 2^16)
);
