import { EntityManager } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { AuditLog } from "../../entities/AuditLog.js";
import { AuditInput } from "../../types.js";

export async function writeAuditLog(input: AuditInput, manager?: EntityManager) {
  const repo = manager ? manager.getRepository(AuditLog) : AppDataSource.getRepository(AuditLog);
  const log = repo.create({
    userId: input.userId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    oldValue: input.oldValue ?? null,
    newValue: input.newValue ?? null,
    ipAddress: input.ipAddress ?? null,
  });
  return repo.save(log);
}