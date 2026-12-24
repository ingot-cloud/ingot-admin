<template>
  <el-drawer
    :model-value="true"
    title="文件详情"
    size="min(680px,100%)"
    header-class="mb-0!"
    body-class="flex min-h-0 flex-col overflow-hidden! p-0!"
    @close="emit('close')"
  >
    <div v-if="error || (busy && !row)" class="p-5">
      <QueryError :message="error" @retry="retry" />
      <el-skeleton v-if="busy && !row" animated />
    </div>
    <template v-if="row">
      <section class="file-summary">
        <div class="file-summary__heading">
          <h3 class="truncate" :title="row.filename">{{ row.filename ?? "受限文件" }}</h3>
          <el-tag :type="row.status === 'ACTIVE' ? 'success' : 'info'">{{
            states[row.status]
          }}</el-tag>
          <span class="file-summary__meta"
            >{{ purposes[row.purpose] }} · {{ bytes(row.size) }}</span
          >
        </div>
        <el-alert
          v-if="row.restrictionReasons.length"
          :title="row.restrictionReasons.map((k) => reasons[k]).join('，')"
          :closable="false"
          type="info"
        />
      </section>
      <in-biz-tabs v-model="tab" class="file-tabs" align-content>
        <in-biz-tab-panel name="info" title="基本信息">
          <dl>
            <dt>文件编号</dt>
            <dd>{{ id }}</dd>
            <dt>所属组织</dt>
            <dd>{{ row.tenantId ?? "平台" }}</dd>
            <dt>空间</dt>
            <dd>{{ row.storageId }}</dd>
            <dt>文件类型</dt>
            <dd>{{ row.contentType }}</dd>
            <dt>所有者</dt>
            <dd>{{ row.ownerLabel ?? "—" }}</dd>
            <dt>上传者</dt>
            <dd>{{ row.uploaderLabel ?? "—" }}</dd>
            <dt>上传时间</dt>
            <dd>{{ time(row.createdAt) }}</dd>
            <dt>保留至</dt>
            <dd>{{ time(row.retainUntil) }}</dd>
            <dt>当前策略</dt>
            <dd>{{ row.policyId }} · 版本 {{ row.policyVersion }}</dd>
            <dt>文件版本</dt>
            <dd>{{ row.version }}</dd>
            <dt>实际访问</dt>
            <dd>
              {{ modes[row.effectiveAccess] }} · {{ time(row.effectiveAccessibleFrom) }} 至
              {{ time(row.effectiveAccessibleUntil) }}
            </dd>
            <dt v-if="row.publicPath">公开地址</dt>
            <dd v-if="row.publicPath"><in-copy-tag :text="row.publicPath" /></dd>
          </dl>
          <in-button v-for="a in available" :key="a" @click="emit('action', a, row)">{{
            actions[a]
          }}</in-button>
        </in-biz-tab-panel>
        <in-biz-tab-panel
          v-if="allows(row, 'references')"
          name="refs"
          :title="'引用关系 · ' + (row.referenceCount ?? '—')"
        >
          <QueryError :message="refsError" @retry="retryRefs" />
          <el-empty v-if="refs && !refs.items.length" description="暂无可见引用" />
          <div v-for="link of refs?.items" :key="link.refId" class="link">
            <strong>{{ link.targetLabel ?? link.resource }}</strong>
            <p>
              {{ link.source }} · {{ link.field }} · {{ time(link.boundAt) }} ·
              {{ modes[link.effectiveAccess] }}
            </p>
            <el-text v-if="!link.operations.length" type="info">此引用未开放内容读取</el-text>
            <in-button
              v-if="allows(link, 'preview') && allows(row, 'preview')"
              :loading="loading === link.refId"
              @click="read(link, 'preview')"
              >预览原图</in-button
            >
            <in-button
              v-for="v of allows(link, 'preview') && allows(row, 'preview') ? row.variants : []"
              :key="v.size"
              link
              @click="read(link, 'preview', v.size)"
              >{{ labels[v.size] }}</in-button
            >
            <in-button
              v-if="allows(link, 'download') && allows(row, 'download')"
              @click="read(link, 'download')"
              >下载</in-button
            >
            <in-button v-if="canShare(link)" @click="shareRef = link.refId">创建分享</in-button>
            <img v-if="image && selected === link.refId" :src="image" alt="当前引用预览" />
          </div>
          <el-pagination
            v-if="refs && Number(refs.total) > 20"
            v-model:current-page="page"
            :total="Number(refs.total)"
            :page-size="20"
            layout="prev,pager,next"
          />
        </in-biz-tab-panel>
        <in-biz-tab-panel title="访问设置" name="settings" class="file-settings">
          <FileSettings
            v-if="tab === 'settings'"
            :key="row.version + '-' + row.policyVersion"
            :row="row"
            @done="emit('close')"
          />
        </in-biz-tab-panel>
        <in-biz-tab-panel
          v-if="hasAction(permission('read', 'audit'))"
          name="history"
          title="操作记录"
          fill
        >
          <BizAuditGate
            v-if="tab === 'history'"
            :domain="AuthorizationDomain.PLATFORM"
            source="FILE"
            :read-action="permission('read', 'audit')"
            ><AuditList :file-id="id"
          /></BizAuditGate>
        </in-biz-tab-panel>
      </in-biz-tabs>
    </template>
    <ShareDialog
      v-if="
        shareRef && row && refs?.items.some((link) => link.refId === shareRef && canShare(link))
      "
      :ref-id="shareRef"
      :policy-id="row.policyId"
      :until="row.effectiveAccessibleUntil"
      @close="shareRef = ''"
    />
  </el-drawer>
</template>
<script setup lang="ts">
import { computed, ref, watch, onScopeDispose } from "vue";
import { chooseFileTarget, useCapabilities, Message, type FileSize } from "@ingot/admin-core";
import type { ManagedReference, ManagedFile, FileAction } from "@/models/files";
import { ManagedFileAPI, FileReferencesAPI, ManagedContentAPI } from "@/api/settings/files";
import { useFileQuery, permission, allows } from "../useOps";
import { actions, bytes, reasons, time, states, modes, purposes } from "../table";
import QueryError from "./QueryError.vue";
import FileSettings from "./FileSettings.vue";
import ShareDialog from "../../file-shares/components/ShareDialog.vue";
import { AuthorizationDomain, BizAuditGate } from "@ingot/admin-common";
import AuditList from "../../file-audits/AuditList.vue";
const { id } = defineProps<{ id: string }>();
const emit = defineEmits<{ close: []; action: [op: FileAction, item: ManagedFile] }>();
const { hasAction } = useCapabilities();
const labels = { SMALL: "小图", MEDIUM: "中图", LARGE: "大图" };
const tab = ref("info"),
  page = ref(1);
const {
  data: row,
  busy,
  error,
  retry,
} = useFileQuery(
  "detail",
  () => ({ id }),
  () => hasAction(permission("detail")) && hasAction(permission("read")),
  (_, s) => ManagedFileAPI(id, s),
);
const {
  data: refs,
  error: refsError,
  retry: retryRefs,
} = useFileQuery(
  "references",
  () => ({ id, page: page.value, version: row.value?.version }),
  () => tab.value === "refs" && allows(row.value, "references"),
  (q, s) => FileReferencesAPI(id, Number(q.page), s),
);
const available = computed(() =>
  (Object.keys(actions) as FileAction[]).filter((a) => allows(row.value, a)),
);
const shareRef = ref("");
function canShare(link: ManagedReference) {
  return (
    row.value?.effectiveAccess === "SHARED" &&
    hasAction(permission("create", "share")) &&
    hasAction(permission("read", "share")) &&
    allows(row.value, "download") &&
    allows(link, "download") &&
    allows(link, "create", "share")
  );
}
watch([tab, page], () => {
  shareRef.value = "";
});
const selected = ref(""),
  image = ref(""),
  loading = ref("");
let controller: AbortController | undefined;
function clear() {
  controller?.abort();
  if (image.value) URL.revokeObjectURL(image.value);
  image.value = selected.value = loading.value = "";
}
document.addEventListener("visibilitychange", clear);
onScopeDispose(() => {
  document.removeEventListener("visibilitychange", clear);
  clear();
});
watch(error, (message) => {
  if (message && !message.includes("暂时")) emit("close");
});
watch([row, refs, tab, page], clear, { flush: "sync" });
async function read(link: ManagedReference, op: "preview" | "download", size?: FileSize) {
  clear();
  if (!allows(row.value, op) || !allows(link, op) || !refs.value?.items.includes(link)) return;
  const c = new AbortController();
  controller = c;
  loading.value = selected.value = link.refId;
  try {
    const target =
      op === "download" && row.value
        ? await chooseFileTarget(row.value.size, row.value.filename ?? "file", c.signal)
        : undefined;
    const response = await ManagedContentAPI(id, link.refId, op, c.signal, size, target);
    if (target || c.signal.aborted) return;
    const blob = response.data;
    if (op === "preview" && !["image/jpeg", "image/png", "image/webp"].includes(blob.type))
      throw new Error("未知预览类型");
    const url = URL.createObjectURL(blob);
    if (op === "preview") {
      image.value = url;
      return;
    }
    const a = document.createElement("a");
    a.href = url;
    a.download = row.value?.filename ?? "file";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return;
    if (!c.signal.aborted) {
      Message.warning("文件读取未完成，请核对权限、网络和浏览器支持");
      await retryRefs();
    }
  } finally {
    if (!c.signal.aborted) loading.value = "";
  }
}
</script>
<style scoped>
.file-summary {
  flex: none;
  padding: var(--in-space-4) var(--in-space-5) 0;
}
.file-summary__heading {
  display: flex;
  align-items: center;
  gap: var(--in-space-2);
}
.file-summary__heading h3 {
  margin: 0;
  font-size: var(--in-font-size-section-title);
}
.file-summary__meta {
  flex: none;
  color: var(--in-text-color-secondary);
}
.file-summary .el-alert {
  --el-alert-bg-color: var(--in-bg-color-muted);
  --el-color-info: var(--in-text-color-secondary);
  margin-top: var(--in-space-3);
}
.file-settings :deep(p:first-child) {
  margin-top: 0;
}
@media (max-width: 440px) {
  .file-tabs {
    --in-biz-tabs-font-size: var(--in-font-size-body);
  }
  .file-tabs :deep(.in-biz-tabs-header__bar) {
    gap: var(--in-space-2);
    justify-content: space-between;
  }
}
dd,
.link {
  overflow-wrap: anywhere;
}
dl {
  display: grid;
  grid-template-columns: 86px minmax(0, 1fr);
  gap: var(--in-space-4);
  margin: 0 0 var(--in-space-4);
}
dt,
p {
  color: var(--el-text-color-secondary);
}
dd {
  margin: 0;
}
.link {
  padding-bottom: var(--in-space-3);
  margin-bottom: var(--in-space-3);
  border-bottom: 1px solid var(--el-border-color-lighter);
}
img {
  display: block;
  max-width: 100%;
  max-height: 48vh;
  margin: 14px auto;
  object-fit: contain;
}
</style>
