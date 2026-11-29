import { app } from "@azure/functions";
import { handlePqrsf } from "./handler";

// Managed function in Azure Static Web Apps: reachable as POST /api/pqrsf (same pattern as /api/quote).
app.http("pqrsf", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "pqrsf",
  handler: (req, ctx) => handlePqrsf(req, ctx),
});
