import type { Capabilities } from "@/models/files";
import { allows, permission } from "../files/useOps";

export const trashRetentionHelp =
  "从文件移入回收站时开始计算，期满后才可永久删除。正常使用中的文件不会因此过期。";

export function canEditPolicy(
  policy: Capabilities | undefined,
  hasAction: (code: string) => boolean,
) {
  return allows(policy, "update", "policy") && hasAction(permission("update", "policy"));
}
