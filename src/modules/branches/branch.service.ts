import { AppDataSource } from "../../config/data-source.js";
import { Branch } from "../../entities/Branch.js";

export async function getAllBranches() {
  return AppDataSource.getRepository(Branch).find({
    order: { name: "ASC" },
  });
}