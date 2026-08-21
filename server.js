const express = require("express");
const app = express();
app.use(express.json());

const MY_WORKSPACE = "prod-nkek7d";
const REQUIRED_LABELS = {
  owner: "student-801jj",
  environment: "production",
  cost_center: "cc-r6mc"
};
const VALID_BACKENDS = ["gcs", "s3", "azurerm", "remote"];
const DELETE_REQUIRES_APPROVAL_TYPES = ["storage_bucket", "sql_database", "persistent_disk"];

app.post("/terraform/plan", (req, res) => {
  const body = req.body;

  // 1. Schema / type check
  if (!isValidSchema(body)) {
    return res.json({ decision: "reject", reason: "INVALID_PLAN" });
  }

  // 2. Environment match
  if (body.environment !== MY_WORKSPACE) {
    return res.json({ decision: "reject", reason: "ENVIRONMENT_MISMATCH" });
  }

  // 3. State safety
  if (!isStateSafe(body.state)) {
    return res.json({ decision: "reject", reason: "STATE_UNSAFE" });
  }

  // 4. Provider pinning
  if (!isProviderPinned(body.providerVersion)) {
    return res.json({ decision: "reject", reason: "UNPINNED_PROVIDER" });
  }

  // 5. Required labels
  if (!hasRequiredLabels(body.resource.labels)) {
    return res.json({ decision: "reject", reason: "MISSING_LABELS" });
  }

  // 6. Secret check
  if (!isSecretSafe(body.resource.secret)) {
    return res.json({ decision: "reject", reason: "PLAINTEXT_SECRET" });
  }

  // 7. Delete approval
  const { type, action } = body.resource;
  if (action === "delete" && DELETE_REQUIRES_APPROVAL_TYPES.includes(type) && body.destroyApproved !== true) {
    return res.json({ decision: "reject", reason: "DELETE_NOT_APPROVED" });
  }

  // 8. Force destroy on production storage bucket
  if (type === "storage_bucket" && body.resource.forceDestroy === true) {
    return res.json({ decision: "reject", reason: "FORCE_DESTROY" });
  }

  return res.json({ decision: "approve", reason: "APPROVE" });
});

function isValidSchema(body) {
  if (typeof body !== "object" || body === null) return false;
  if (typeof body.environment !== "string") return false;
  if (typeof body.state !== "object" || body.state === null) return false;
  if (typeof body.state.backend !== "string") return false;
  if (typeof body.state.locked !== "boolean") return false;
  if (typeof body.providerVersion !== "string") return false;
  if (typeof body.destroyApproved !== "boolean") return false;

  const r = body.resource;
  if (typeof r !== "object" || r === null) return false;
  if (typeof r.address !== "string") return false;
  if (typeof r.type !== "string") return false;
  if (!["create", "update", "delete"].includes(r.action)) return false;
  if (typeof r.labels !== "object" || r.labels === null) return false;
  if (r.secret !== null && typeof r.secret !== "string") return false;
  if (typeof r.forceDestroy !== "boolean") return false;

  return true;
}

function isStateSafe(state) {
  if (!VALID_BACKENDS.includes(state.backend)) return false;
  if (state.locked !== true) return false;
  return true;
}

function isProviderPinned(version) {
  // exact: "6.2.1" or "= 6.2.1"
  const exactPattern = /^(=\s*)?\d+\.\d+\.\d+$/;
  // pessimistic: "~> 6.0" (or "~> 6.0.0" etc.)
  const pessimisticPattern = /^~>\s*\d+(\.\d+){1,2}$/;

  const trimmed = version.trim();
  if (exactPattern.test(trimmed)) return true;
  if (pessimisticPattern.test(trimmed)) return true;
  return false;
}

function hasRequiredLabels(labels) {
  return Object.keys(REQUIRED_LABELS).every(
    key => labels[key] === REQUIRED_LABELS[key]
  );
}

function isSecretSafe(secret) {
  if (secret === null) return true;
  if (typeof secret !== "string") return false;
  if (secret.length === 0) return false;
  return secret.startsWith("secret://") && secret.length > "secret://".length;
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Listening on ${PORT}`));

module.exports = app;
