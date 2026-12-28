import { asyncHandler, ok } from "../../utils/http.js";
import { getAllBranches } from "./branch.service.js";

export const listBranches = asyncHandler(async (_req, res) => {
  return ok(res, await getAllBranches());
});