import {
  AuditChangeType,
  AuditReferenceState,
  AuditReferenceType,
  AccountLookupPurpose,
  AssignmentSource,
  AssignmentEffectiveStatus,
  AudienceKind,
  AuthorizationDomain,
  ConfigurationStatus,
  EntitlementSource,
  ExportTaskStatus,
  FieldVisibility,
  MemberWorkbookKind,
  MemberWorkbookMode,
  GrantStatus,
  MenuAccessMode,
  MenuKind,
  MenuMatchMode,
  MemberStatus,
  RoleDeltaOperation,
  RoleKind,
  ScopeBindingKind,
  ScopeKind,
  SensitiveConfirmationKind,
  SubjectType,
  UpgradeResolutionChoice,
} from "./constants";

export interface AuthorizationContext {
  domain: AuthorizationDomain;
  tenantId?: string | null;
  accountId: string;
  memberId: string;
}

export interface CurrentProfile {
  memberId: string;
  displayName: string;
  avatar?: import("@ingot/admin-core").BusinessImage;
}

export interface ApplicationSummary {
  id: string;
  code: string;
  name: string;
  icon?: import("@ingot/admin-core").BusinessImage;
  sortOrder: number;
}

export interface MenuRouteParam {
  name: string;
  remark?: string;
}

export interface MenuAdvancedConfiguration {
  hidden?: boolean;
  isCache?: boolean;
  props?: boolean;
  routeParams?: MenuRouteParam[];
}

export interface IamMenuNode {
  id: string;
  applicationId: string;
  name: string;
  kind: MenuKind;
  path?: string;
  viewPath?: string;
  routeName?: string;
  icon?: string;
  sortOrder: number;
  hidden?: boolean;
  isCache?: boolean;
  props?: boolean;
  children: IamMenuNode[];
}

export interface IamBootstrap {
  context: AuthorizationContext;
  profile: CurrentProfile;
  applications: ApplicationSummary[];
  menus: IamMenuNode[];
  actionCodes: string[];
  version: string;
  expiresAt: string;
}

export interface CurrentCapabilities {
  actionCodes: string[];
  version: string;
  expiresAt: string;
}

export interface CreatedResource {
  id: string;
  version: string;
}

export interface VersionInput {
  expectedVersion: string;
}

export interface ConfigurationStatusInput extends VersionInput {
  status: ConfigurationStatus;
}

export interface FieldAccess {
  visibility: FieldVisibility;
  editable?: boolean;
}

export type FieldAccessMap = Record<string, FieldAccess>;

/** 平台成员列布局与新对象创建上下文；逐行权限仍来自 ResourceDetail。 */
export interface PlatformMemberContext {
  listFieldVisibility: Record<string, FieldVisibility>;
  createFieldAccess: FieldAccessMap;
  canSearchDisplayName: boolean;
  fieldOperations: Record<string, Record<string, FieldOperations>>;
  masks: Record<string, MaskSpec>;
}

export interface ObjectCapability {
  allowed?: boolean;
  reasonCode?: string;
  message?: string;
}

export type ObjectCapabilities = Record<string, ObjectCapability>;

export interface ResourceDetail<T> {
  record: T;
  fieldAccess: FieldAccessMap;
  capabilities: ObjectCapabilities;
  version: string;
}

export interface IamPageResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface IamListQuery {
  phone?: string;
  email?: string;
  name?: string;
  status?: string;
  subjectType?: SubjectType;
  effectiveStatus?: AssignmentEffectiveStatus;
  baseline?: boolean;
  keyword?: string;
  administratorName?: string;
  departmentId?: string;
  domain?: string;
  ids?: string;
  groupId?: string;
  view?: string;
}

export interface ResourceListQuery {
  name?: string;
  code?: string;
}

export interface ActionListQuery {
  resourceId?: string;
  name?: string;
  ids?: string;
}

export interface AccountListQuery {
  username?: string;
  phone?: string;
  email?: string;
  excludePlatformMembers?: boolean;
}

export interface AccountRecord {
  id: string;
  username: string;
  phone?: string;
  email?: string;
  enabled?: boolean;
  locked?: boolean;
  mustChangePassword?: boolean;
  lastLoginAt?: string;
}

export interface AccountCreateInput {
  username: string;
  phone?: string;
  email?: string;
}

export interface AccountUpdateInput extends VersionInput {
  phone?: string;
  email?: string;
}

export interface AccountLockInput extends VersionInput {
  reasonDetail?: string;
  lockedUntil?: string;
}

export interface AccountLookupInput {
  purpose: AccountLookupPurpose;
  username?: string;
  phone?: string;
  email?: string;
  domain?: AuthorizationDomain;
}

export interface AccountSecret {
  password: string;
}

export interface TenantRecord {
  id: string;
  name: string;
  avatar?: import("@ingot/admin-core").BusinessImage;
  ownerMemberId: string;
  ownerDisplayName?: string;
  ownerPhone?: string;
  ownerEmail?: string;
  status: ConfigurationStatus;
  createdAt?: string;
  planId?: string;
}

export interface TenantCreateInput {
  name: string;
  ownerAccountId: string;
  ownerDisplayName?: string;
  rootDepartmentName?: string;
  avatar?: import("@ingot/admin-core").BusinessImage;
  planId?: string;
  applications?: EntitlementDraft[];
}

export interface TenantPreviewResult {
  name: string;
  ownerAccountId: string;
  ownerDisplayName: string;
  rootDepartmentName: string;
  applications: ApplicationSummary[];
  entitlements: EntitlementPreviewItem[];
  planId?: string;
}

export interface TenantUpdateInput extends VersionInput {
  name: string;
  avatar?: import("@ingot/admin-core").BusinessImage;
  status: ConfigurationStatus;
}

export interface TenantSettingsInput extends VersionInput {
  name: string;
  avatar?: import("@ingot/admin-core").BusinessImage;
}

export interface OwnerTransferInput extends VersionInput {
  newOwnerMemberId: string;
  confirmation: SensitiveConfirmation;
}

export interface ApplicationRecord {
  id: string;
  code: string;
  domain: AuthorizationDomain;
  name: string;
  description?: string;
  icon?: import("@ingot/admin-core").BusinessImage;
  sortOrder: number;
  baseline: boolean;
  status: ConfigurationStatus;
}

export interface ApplicationDraft {
  code: string;
  domain: AuthorizationDomain;
  name: string;
  description?: string;
  icon?: import("@ingot/admin-core").BusinessImage;
  sortOrder: number;
  baseline: boolean;
}

export interface ApplicationBundleAction {
  tempId: string;
  code: string;
  name: string;
}

export interface ApplicationBundleResource {
  tempId: string;
  code: string;
  name: string;
  scopeCapabilities: ScopeKind[];
  fieldCapabilities: FieldCapability[];
  actions: ApplicationBundleAction[];
}

export interface ApplicationBundleMenu extends MenuAdvancedConfiguration {
  tempId: string;
  parentTempId?: string;
  name: string;
  kind: MenuKind;
  path?: string;
  viewPath?: string;
  routeName?: string;
  icon?: string;
  accessMode: MenuAccessMode;
  matchMode: MenuMatchMode;
  actionTempIds: string[];
  sortOrder: number;
}

export interface ApplicationBundleDraft {
  application: ApplicationDraft;
  resources: ApplicationBundleResource[];
  menus: ApplicationBundleMenu[];
}

export interface ApplicationUpdateInput extends VersionInput {
  name: string;
  description?: string;
  icon?: import("@ingot/admin-core").BusinessImage;
  sortOrder: number;
  baseline: boolean;
}

export interface SensitiveConfirmation {
  kind: SensitiveConfirmationKind;
  secret: string;
}

export interface ApplicationPurgeInput extends VersionInput {
  confirmation: SensitiveConfirmation;
}

export interface PlanSummary {
  id: string;
  name: string;
}

export interface PlanApplication {
  id: string;
  code: string;
  name: string;
  status: ConfigurationStatus;
}

export interface PlanRecord {
  id: string;
  name: string;
  description?: string;
  applicationIds: string[];
  applications: PlanApplication[];
  status: ConfigurationStatus;
}

export interface PlanDraft {
  name: string;
  description?: string;
  applicationIds: string[];
  status?: ConfigurationStatus;
}

export interface PlanUpdateInput extends VersionInput {
  plan: PlanDraft;
}

export interface FieldCapability {
  key: string;
  label: string;
  visibilities: FieldVisibility[];
  editable: boolean;
  filterable: boolean;
  mask?: MaskSpec;
}

export interface AppResourceRecord {
  id: string;
  applicationId: string;
  code: string;
  name: string;
  scopeCapabilities: ScopeKind[];
  fieldCapabilities: FieldCapability[];
  fieldPolicy: boolean;
  fieldPolicyEligible: boolean;
  status: ConfigurationStatus;
}

export interface AppResourceDraft {
  code: string;
  name: string;
  scopeCapabilities: ScopeKind[];
  fieldCapabilities: FieldCapability[];
}

export interface AppResourceUpdateInput extends VersionInput {
  name: string;
  scopeCapabilities: ScopeKind[];
  fieldCapabilities: FieldCapability[];
  fieldPolicy: boolean;
}

export interface AppActionRecord {
  id: string;
  applicationId: string;
  resourceId: string;
  code: string;
  name: string;
  status: ConfigurationStatus;
}

export interface AppActionDraft {
  resourceId: string;
  code: string;
  name: string;
}

export interface AppActionUpdateInput extends VersionInput {
  name: string;
}

export interface AppActionCatalogItem {
  id: string;
  resourceId: string;
  code: string;
  name: string;
  status: ConfigurationStatus;
}

export interface AppActionCatalogResource {
  id: string;
  code: string;
  name: string;
  actions: AppActionCatalogItem[];
}

export interface AppActionCatalogView {
  applicationId: string;
  applicationCode: string;
  applicationName: string;
  resources: AppActionCatalogResource[];
}

export interface GrantCatalogAction {
  id: string;
  code: string;
  name: string;
}

export interface FieldOperations {
  editable: boolean;
  filterable: boolean;
}
export interface MaskSpec {
  kind: import("./constants").MaskKind;
  prefix?: number;
  suffix?: number;
  start?: number;
  end?: number;
}
export interface FieldResourceKey {
  domain: AuthorizationDomain;
  applicationCode: string;
  resourceCode: string;
}
export interface ResourceFieldDefinition {
  visibility: Record<string, FieldVisibility>;
  operations: Record<string, FieldOperations>;
}
export type ResourceFieldPermissions = Record<string, ResourceFieldDefinition>;
export interface ResourceFieldContext {
  fieldVisibility: Record<string, FieldVisibility>;
  fieldOperations: Record<string, Record<string, FieldOperations>>;
  masks: Record<string, MaskSpec>;
}
export interface FieldBindingManifest {
  resource: FieldResourceKey;
  version: string;
  bindings: Array<{
    actionCode: string;
    use: "READ" | "WRITE" | "FILTER";
    valueType: string;
    property: string;
    fieldKey: string;
    textual: boolean;
  }>;
}

export interface GrantCatalogResource {
  id: string;
  code: string;
  name: string;
  scopeCapabilities: ScopeKind[];
  actions: GrantCatalogAction[];
  fieldCapabilities?: FieldCapability[];
  fieldDefaults?: Record<string, FieldAccess>;
}

export interface AppMenuActionRecord {
  id: string;
  code: string;
  name: string;
  resourceId: string;
  resourceCode: string;
  resourceName: string;
}

export interface ActionLookupInput {
  ids: string[];
}

export interface ActionLookupRecord {
  id: string;
  code: string;
  name: string;
  applicationId: string;
  applicationCode: string;
  applicationName: string;
  resourceId: string;
  resourceCode: string;
  resourceName: string;
  scopeCapabilities: ScopeKind[];
  status: ConfigurationStatus;
}

export interface AppMenuRecord extends MenuAdvancedConfiguration {
  readonly resolvedPath?: string;
  id: string;
  applicationId: string;
  parentId?: string;
  name: string;
  kind: MenuKind;
  path?: string;
  viewPath?: string;
  routeName?: string;
  icon?: string;
  accessMode: MenuAccessMode;
  matchMode: MenuMatchMode;
  actionIds: string[];
  sortOrder: number;
  status: ConfigurationStatus;
}

export interface MenuTreeRow extends ResourceDetail<AppMenuRecord> {
  children: MenuTreeRow[];
}

export interface AppMenuDraft extends MenuAdvancedConfiguration {
  parentId?: string;
  name: string;
  kind: MenuKind;
  path?: string;
  viewPath?: string;
  routeName?: string;
  icon?: string;
  accessMode: MenuAccessMode;
  matchMode: MenuMatchMode;
  actionIds: string[];
  sortOrder: number;
}

export interface AppMenuUpdateInput extends VersionInput {
  menu: AppMenuDraft;
}

export interface MemberDepartmentView {
  id: string;
  name: string;
  primary: boolean;
}

export interface MemberRecord {
  id: string;
  displayName?: string;
  avatar?: import("@ingot/admin-core").BusinessImage;
  /** 当前域联系资料，可能已脱敏；不回退到账号登录信息。 */
  phone?: string;
  email?: string;
  username?: string;
  /** 账号登录手机号，不是组织联系手机；无账号或未设置时省略。 */
  loginPhone?: string;
  status: MemberStatus;
  departments: MemberDepartmentView[];
  /** 平台成员首次加入时间，UTC ISO；仅平台详情填写。 */
  joinedAt?: string;
  /** 账号最近成功登录时间，包含平台及组织身份；无记录时省略。 */
  lastLoginAt?: string;
  /** 成员记录更新时间，UTC ISO；不代表最后活跃时间。 */
  updatedAt?: string;
}

export interface MemberCreateInput {
  accountId: string;
  displayName?: string;
  avatar?: import("@ingot/admin-core").BusinessImage;
  departments: MemberDepartmentBinding[];
  roleIds?: string[];
  groupIds?: string[];
  roleAssignments?: MemberRoleAssignmentDraft[];
}

export interface TenantMemberCreateInput {
  avatar?: import("@ingot/admin-core").BusinessImage;
  displayName: string;
  phone: string;
  email?: string;
  departments: MemberDepartmentBinding[];
}

export interface TenantMemberRejoinInput {
  avatar?: import("@ingot/admin-core").BusinessImage;
  expectedVersion: string;
  displayName: string;
  phone: string;
  email?: string;
  departments: MemberDepartmentBinding[];
}

export interface TenantMemberCreated {
  id: string;
  version: string;
  accountCreated: boolean;
  initialPassword?: string;
  rejoined?: boolean;
}

export interface MemberRoleAssignmentDraft {
  roleId: string;
  roleRevisionRef: RoleRevisionRef;
  scopeBindings: Record<string, ScopeBinding>;
  validFrom?: string;
  validUntil?: string;
}

export interface MemberRoleView {
  id: string;
  name: string;
}

export interface MemberRoleReplaceInput {
  roleIds: string[];
}

export interface MemberDepartmentBinding {
  id: string;
  primary: boolean;
}

export interface MemberProfileInput extends VersionInput {
  displayName?: string | null;
  avatar?: import("@ingot/admin-core").BusinessImage;
  /** 当前域联系资料；缺键不修改，显式 null 清空，不修改账号登录信息。 */
  phone?: string | null;
  email?: string | null;
}

/** 平台成员编辑使用差量，不替换未加载、继承或委派记录。 */
export interface MemberRoleScopeChange extends VersionInput {
  assignmentId: string;
  scopeBindings: Record<string, ScopeBinding>;
}
export interface MemberRoleRemoval extends VersionInput {
  assignmentId: string;
}
export interface MemberRoleChanges {
  additions: MemberRoleAssignmentDraft[];
  updates: MemberRoleScopeChange[];
  removals: MemberRoleRemoval[];
}
export interface PlatformMemberEditInput extends MemberProfileInput {
  roleChanges?: MemberRoleChanges;
}
export interface PlatformMemberEditPreview {
  profileFields: string[];
  additions: number;
  updates: number;
  removals: number;
}
export interface MemberBoundRole {
  versionName?: string;
  roleId: string;
  name: string;
  roleRevisionRef: RoleRevisionRef;
  revisionNumber: string;
  sourceTypes: SubjectType[];
}

export interface MemberStatusInput extends VersionInput {
  status: MemberStatus.ACTIVE | MemberStatus.SUSPENDED;
}

export interface MemberDepartmentInput extends VersionInput {
  departments: MemberDepartmentBinding[];
}

export interface DepartmentLeaderRecord {
  avatar?: import("@ingot/admin-core").BusinessImage;
  departments?: MemberDepartmentView[];
  memberId: string;
  displayName?: string;
  status: MemberStatus;
  primary: boolean;
  available: boolean;
}

export interface DepartmentLeaderSummary {
  primaryLeader?: DepartmentLeaderRecord;
  visibleCount: number;
  restricted: boolean;
}

export interface DepartmentLeaderPage {
  items: DepartmentLeaderRecord[];
  total: number;
  page: number;
  pageSize: number;
  departmentVersion: string;
  restricted: boolean;
  primaryLeader?: DepartmentLeaderRecord;
}

export interface DepartmentLeaderUpdateInput extends VersionInput {
  addMemberIds: string[];
  removeMemberIds: string[];
  primaryMemberId?: string;
}

export interface DepartmentRecord {
  id: string;
  parentId?: string;
  name: string;
  sortOrder: number;
  navigationOnly: boolean;
  /** 本部门直属 ACTIVE 成员数；仅租户管理部门列表填充。 */
  memberCount?: number;
  /** 仅管理列表/详情返回；受限关系不披露完整人数。 */
  leaderSummary?: DepartmentLeaderSummary;
  /** 仅详情返回当前读取范围内的上级部门名称。 */
  parentDepartment?: { id: string; name: string };
  /** 仅详情返回已授权的负责人首屏，后续沿关联接口分页。 */
  leaderPage?: DepartmentLeaderPage;
}

export interface DepartmentTreeRow extends ResourceDetail<DepartmentRecord> {
  children: DepartmentTreeRow[];
}

export interface DepartmentDraft {
  parentId?: string;
  name: string;
  sortOrder: number;
}

export interface DepartmentUpdateInput extends VersionInput {
  department: DepartmentDraft;
}

export interface ExportTask {
  id: string;
  status: ExportTaskStatus;
  version: string;
  expiresAt: string;
  failureCode?: string;
}

export interface MemberWorkbookExportInput extends VersionInput {
  memberIds?: string[];
}

export interface DepartmentWorkbookExportInput extends VersionInput {
  departmentIds?: string[];
}

export interface MemberWorkbookFile {
  filename: string;
  contentType: string;
  contentBase64: string;
}

export interface MemberWorkbookTask {
  id: string;
  kind: MemberWorkbookKind;
  mode: MemberWorkbookMode;
  status: ExportTaskStatus;
  version: string;
  createdAt: string;
  expiresAt: string;
  failureCode?: string;
  successCount?: number;
  failCount?: number;
  passwordAvailable?: boolean;
}

export interface MemberWorkbookHistoryItem {
  id: string;
  kind: MemberWorkbookKind;
  mode: MemberWorkbookMode;
  status: ExportTaskStatus;
  createdAt: string;
  expiresAt: string;
  successCount?: number;
  failCount?: number;
}

export interface DepartmentSelection {
  id: string;
  includeDescendants?: boolean;
}

export interface Selection {
  members: string[];
  departments: DepartmentSelection[];
}

export interface GroupSummary {
  id: string;
  name: string;
  description?: string;
}

export interface GroupRecord extends GroupSummary {
  selection: Selection;
  visibleMemberCount?: number;
  selectionEditable?: boolean;
}

export interface GroupMembershipDepartment {
  id: string;
  name?: string;
  includeDescendants: boolean;
}

export interface GroupMembership {
  direct: boolean;
  departments: GroupMembershipDepartment[];
}

export interface GroupEffectiveMemberRecord {
  member: MemberRecord;
  membership: GroupMembership;
}

export interface GroupDraft {
  name: string;
  description?: string;
  selection: Selection;
}

export interface GroupUpdateInput extends VersionInput {
  group: Omit<GroupDraft, "selection"> & { selection?: Selection };
}

export interface SubjectRef {
  type: SubjectType;
  id: string;
}

export interface ScopeExpression {
  kind: ScopeKind;
  parameterKey?: string;
  includeDescendants?: boolean;
}

export interface ScopeBinding {
  kind: ScopeBindingKind;
  ids: string[];
}

export interface ActionGrant {
  actionId: string;
  scopes: ScopeExpression[];
}

export interface RoleParameterDefinition {
  key: string;
  kind: ScopeBindingKind;
}

export interface RoleMetadataOverrides {
  name?: string;
  description?: string;
  groupName?: string;
}

export interface RoleDelta {
  actionId: string;
  operation: RoleDeltaOperation;
  scopes?: ScopeExpression[];
}

export interface RoleDisplayDelta extends RoleDelta {
  actionName?: string;
}

export interface RoleGrantList {
  items: RoleGrantRecord[];
  /** 与当前权限属于同一固定发布版本；无版本或固定版本入口时可省略。 */
  revision?: RoleRevisionSummary;
}

export interface RoleGrantRecord {
  actionId: string;
  actionCode?: string;
  actionName?: string;
  applicationId?: string;
  applicationCode?: string;
  applicationName?: string;
  resourceId?: string;
  resourceCode?: string;
  resourceName?: string;
  scopes: ScopeExpression[];
  scopeCapabilities: ScopeKind[];
  status?: ConfigurationStatus;
  fieldCapabilities?: FieldCapability[];
  fieldDefaults?: Record<string, FieldAccess>;
  fieldPermissions?: ResourceFieldDefinition;
}

export interface RoleDefinitionDraft {
  grants: ActionGrant[];
  deltas: RoleDelta[];
  parameterDefinitions: RoleParameterDefinition[];
  metadataOverrides?: RoleMetadataOverrides;
  resourceFieldPermissions?: ResourceFieldPermissions;
}

export type RoleCreateKind = RoleKind.SHARED | RoleKind.PLATFORM_CUSTOM | RoleKind.TENANT_CUSTOM;

export interface RoleCreateInput {
  versionName?: string;
  remark?: string;
  code: string;
  name: string;
  description?: string;
  groupName?: string;
  kind: RoleCreateKind;
  baseRevisionId?: string;
  definition: RoleDefinitionDraft;
}

export interface RoleUpdateInput extends VersionInput {
  name: string;
  description?: string;
  groupName?: string;
  status: ConfigurationStatus;
}

export interface RolePublishInput extends VersionInput {
  versionName?: string;
  remark?: string;
  sourceRevisionId?: string;
  definition: RoleDefinitionDraft;
}

export type RolePreviewInput = RoleDefinitionDraft;

export interface UpgradeConflict {
  key: string;
  actionId?: string;
  reasonCode: string;
  message: string;
}

export interface UpgradeResolution {
  key: string;
  choice: UpgradeResolutionChoice;
  scopes?: ScopeExpression[];
}

export interface UpgradeInput extends VersionInput {
  versionName?: string;
  remark?: string;
  newBaseRevisionId: string;
  resolutions: UpgradeResolution[];
  assignmentIds: string[];
}

export interface UpgradePreview {
  version: string;
  oldBaseRevisionId: string;
  newBaseRevisionId: string;
  conflicts: UpgradeConflict[];
  affectedAssignments: string[];
  changes: unknown[];
  impactSummary?: {
    restricted: boolean;
    affectedMembers?: number;
    affectedAssignments?: number;
  };
}

export interface RoleSummary {
  id: string;
  code: string;
  name: string;
  description?: string;
  groupName?: string;
  kind: RoleKind;
  status: ConfigurationStatus;
}

export interface RoleRevision {
  versionName?: string;
  remark?: string;
  metadataVersion?: string;
  publishedAt?: string;
  id: string;
  roleId: string;
  revision: string;
  kind: RoleKind;
  baseRevisionId?: string;
  grants: ActionGrant[];
  deltas: RoleDelta[];
  parameterDefinitions: RoleParameterDefinition[];
  metadataOverrides?: RoleMetadataOverrides;
  resourceFieldPermissions?: ResourceFieldPermissions;
  displayDeltas?: RoleDisplayDelta[];
  previousResourceFieldPermissions?: ResourceFieldPermissions;
}

/** 当前授权的版本摘要，不包含完整定义或历史差异。 */
export type RoleRevisionSummary = Pick<RoleRevision, "id" | "revision" | "versionName">;

export interface RoleRevisionRef {
  kind: RoleKind;
  id: string;
}

export interface UpgradePreviewInput {
  newBaseRevisionId: string;
  resolutions?: UpgradeResolution[];
}

export interface PreviewIssue {
  path?: string;
  code?: string;
  message: string;
}

export interface ImpactSummary {
  restricted: boolean;
  affectedMembers?: number;
  affectedAssignments?: number;
  affectedDelegations?: number;
}

export interface ReferenceImpactPreview {
  affectedAssignmentIds: string[];
  impactSummary: ImpactSummary;
}

export interface Preview<T = unknown> {
  version: string;
  valid: boolean;
  errors: PreviewIssue[];
  warnings: PreviewIssue[];
  impactSummary?: ImpactSummary;
  effectiveResult?: T;
}

export interface DiagnoseInput {
  memberId?: string;
  accountId?: string;
  applicationId: string;
  actionId: string;
  targetId?: string;
}

export interface DecisionSource {
  roleId?: string;
  resourceFieldPermissions?: ResourceFieldPermissions;
  assignmentId?: string;
  delegationId?: string;
  roleRevisionRef?: RoleRevisionRef;
  summary: string;
}

export interface Decision {
  allowed: boolean;
  reasonCode?: string;
  message: string;
  sources: DecisionSource[];
  scopeSummary?: string;
  fieldAccess?: FieldAccessMap;
  version: string;
  expiresAt: string;
}

/** 当前域审计的精确筛选；时间范围为 [from, until)。 */
export interface AuthorizationAuditQuery {
  actorMemberId?: string;
  targetType?: string;
  targetId?: string;
  changeType?: AuditChangeType;
  from?: string;
  until?: string;
}

export interface AuditEntry {
  id: string;
  actor: { accountId: string; memberId: string; displayName?: string };
  context: AuthorizationContext;
  target: { resource: string; id: string };
  changeType: AuditChangeType;
  before: Record<string, string | null>;
  after: Record<string, string | null>;
  revisions: Record<string, string>;
  delegationId?: string;
  assignmentId?: string;
  timestamp: string;
  traceId?: string;
}

/** 审计中出现的对象，按查看人权限解析后的名称。 */
export interface AuditReference {
  type: AuditReferenceType;
  id: string;
  state: AuditReferenceState;
  /** 仅可见或已删除且有快照时返回。 */
  name?: string;
}

/** 以 `{type}:{id}` 为键的引用字典。 */
export type AuditReferences = Record<string, AuditReference>;

/** 授权审计游标页：不含总数。 */
export interface AuditCursorPage {
  retention?: { enabled: boolean; onlineDays: number; archiveDays: number };
  items: Array<ResourceDetail<AuditEntry>>;
  nextCursor?: string;
  hasMore: boolean;
  references: AuditReferences;
}

export interface EntitlementRecord {
  id: string;
  applicationId: string;
  applicationName?: string;
  /** 应用目录图标：Iconify 名或已签发的 Logo 链接。 */
  icon?: import("@ingot/admin-core").BusinessImage;
  status: ConfigurationStatus;
  source: EntitlementSource | string;
  sourceId?: string;
  validFrom?: string;
  validUntil?: string;
}

export interface EntitlementDraft {
  applicationId: string;
  status: ConfigurationStatus;
  validFrom?: string;
  validUntil?: string;
}

export interface EntitlementPreviewItem {
  applicationId: string;
  applicationName?: string;
  status: ConfigurationStatus;
  source: EntitlementSource | string;
  sourceId?: string;
  validFrom?: string;
  validUntil?: string;
}

export interface EntitlementReplaceInput extends VersionInput {
  planId?: string;
  entitlements: EntitlementDraft[];
}

export interface AudienceDraft {
  kind: AudienceKind;
  selection?: Selection;
  groupIds: string[];
}

export interface AudienceUpdateInput extends VersionInput {
  audience: AudienceDraft;
}

export interface AudienceMemberView {
  id: string;
  name: string;
  avatar?: import("@ingot/admin-core").BusinessImage;
}

export interface AudienceDepartmentView {
  id: string;
  name: string;
  includeDescendants: boolean;
}

export interface AudienceGroupView {
  id: string;
  name: string;
}

export interface AudienceView {
  kind: AudienceKind;
  members: AudienceMemberView[];
  departments: AudienceDepartmentView[];
  groups: AudienceGroupView[];
}

export interface ActionRecord {
  id: string;
  applicationId: string;
  resourceId: string;
  code: string;
  name: string;
  status: ConfigurationStatus;
}

export interface FieldPolicyAction {
  code: string;
  name: string;
}

export interface FieldPolicyResource {
  resourceId: string;
  resource: FieldResourceKey;
  name: string;
  fields: FieldCapability[];
  actions: FieldPolicyAction[];
}

export interface FieldRule {
  fieldKey: string;
  viewerSelection: Selection;
  targetScope: ScopeExpression[];
  scopeBindings: Record<string, ScopeBinding>;
  visibility: FieldVisibility;
}

export interface FieldOperationRule {
  actionCode: string;
  fieldKey: string;
  viewerSelection: Selection;
  operations: FieldOperations;
}

export interface FieldPolicyDraft {
  defaultRevisionId: string;
  rules: FieldRule[];
  operationRules: FieldOperationRule[];
}

export interface FieldPolicyInput extends VersionInput {
  policy: FieldPolicyDraft;
}

export interface AccountSelfProfile {
  accountId: string;
  username: string;
  phone?: string;
  email?: string;
  mustChangePassword: boolean;
  member: CurrentProfile;
  version: string;
}

export interface AccountSelfProfileInput extends VersionInput {
  phone?: string;
  email?: string;
}

export interface CurrentPasswordInput {
  oldPassword?: string;
  newPassword: string;
  confirmPassword: string;
}

export interface EntitlementPreviewResult {
  entitlements: EntitlementPreviewItem[];
  impactSummary?: Preview["impactSummary"];
}

export interface AssignmentInput {
  subject: SubjectRef;
  roleRevisionRef: RoleRevisionRef;
  scopeBindings: Record<string, ScopeBinding>;
  validFrom?: string;
  validUntil?: string;
  delegationGrantId?: string;
}

export interface AssignmentBatchInput {
  items: AssignmentInput[];
}

export interface AssignmentUpdateInput extends VersionInput {
  assignment: AssignmentInput;
}

export interface AssignmentPreviewItem {
  subject: SubjectRef;
  allowed: boolean;
  errors: PreviewIssue[];
  grants: ActionGrant[];
}

export interface AssignmentPreviewResult {
  items: AssignmentPreviewItem[];
}

export interface AssignmentRecord {
  versionName?: string;
  id: string;
  assignment: AssignmentInput;
  status: GrantStatus;
  source: AssignmentSource;
  subjectName?: string;
  roleName?: string;
  revisionNumber?: string;
  delegationSummary?: string;
  createdAt?: string;
  grantedBy?: { memberId?: string; name: string };
  effectiveStatus?: `${AssignmentEffectiveStatus}`;
}

export interface ActionScopeCeiling {
  actionId: string;
  scopes: ScopeExpression[];
  scopeBindings: Record<string, ScopeBinding>;
}

export interface DelegationInput {
  administratorMemberId: string;
  allowedRoleRevisionRefs: RoleRevisionRef[];
  recipientSelection: Selection;
  actionScopeCeilings: ActionScopeCeiling[];
  validFrom?: string;
  validUntil?: string;
  assignmentDurationMode?: "LIMITED" | "UNLIMITED";
  maxAssignmentDuration?: string;
}

export interface DelegationUpdateInput extends VersionInput {
  delegation: DelegationInput;
}

export interface DelegationRecord {
  id: string;
  delegation: DelegationInput;
  status: GrantStatus;
  administratorName?: string;
  createdAt?: string;
}

export interface AssignmentContext {
  directRead: boolean;
  directCreate: boolean;
  directUpdate: boolean;
  directRevoke: boolean;
  effectiveDelegationCount: number;
}
export type AuthorizationCandidateKind =
  | "ROLE"
  | "DELEGATION"
  | "ROLE_REVISION"
  | "MEMBER"
  | "GROUP"
  | "OBJECT"
  | "APPLICATION"
  | "ACTION";
export interface AuthorizationActionOption {
  id: string;
  name: string;
  applicationId: string;
  applicationName: string;
  resourceId: string;
  resourceName: string;
  code: string;
  scopeCapabilities: ScopeKind[];
}
export interface AuthorizationOption {
  /** 选择器保留的角色树身份快照，仅前端使用。 */
  roleNode?: AuthorizationRoleNode;
  resourceFieldPermissions?: ResourceFieldPermissions;
  /** 已持久化 ID 的显示资料尚未通过当前候选上下文加载。 */
  labelPending?: boolean;
  id: string;
  name: string;
  summary?: string;
  roleRevisionRef?: RoleRevisionRef;
  parameterDefinitions?: RoleParameterDefinition[];
  grants?: ActionGrant[];
  actions?: AuthorizationActionOption[];
  delegation?: DelegationInput;
  parentId?: string;
  hasChildren?: boolean;
  ancestorPath?: string;
  selectable?: boolean;
}
export interface AuthorizationCandidateQuery {
  departmentId?: string;
  kind: AuthorizationCandidateKind;
  delegationGrantId?: string;
  revisionId?: string;
  parameterKey?: string;
  actionId?: string;
  applicationId?: string;
  keyword?: string;
  ids?: string[];
  page?: number;
  pageSize?: number;
  tree?: boolean;
  parentId?: string;
  excludeMemberId?: string;
}
export interface AuthorizationCandidatePage extends IamPageResponse<AuthorizationOption> {
  supported: boolean;
  unavailableMessage?: string;
  contextLabel?: string;
  hierarchical?: boolean;
}
export type AuthorizationCandidatesApi = (
  query: AuthorizationCandidateQuery,
) => Promise<import("@ingot/admin-core").R<AuthorizationCandidatePage>>;

export interface AuthorizationRoleNode {
  id: string;
  roleId: string;
  roleName: string;
  name: string;
  nodeType: "ROLE" | "REVISION";
  revisionNumber?: number;
  roleRevisionRef?: RoleRevisionRef;
}

export interface AuthorizationRoleCandidateQuery {
  delegationGrantId?: string;
  roleId?: string;
  keyword?: string;
  ids?: string[];
  page?: number;
  pageSize?: number;
}

export type AuthorizationRoleCandidatesApi = (
  query: AuthorizationRoleCandidateQuery,
) => Promise<import("@ingot/admin-core").R<IamPageResponse<AuthorizationRoleNode>>>;

/** 平台角色工作区的有效接收主体，来源仅包含当前可披露关系。 */
export interface RoleSubjectSummary {
  id: string;
  name: string;
  revisionNumbers: number[];
  versionNames?: Record<string, string>;
  sourceTypes: SubjectType[];
  sourceCount: number;
  /** 成员可见部门。用户组和不披露任职时省略。 */
  departments?: MemberDepartmentView[];
}
export interface RoleSubjectPage extends IamPageResponse<RoleSubjectSummary> {
  inheritedSourcesRestricted: boolean;
}
export type DelegationSelectedCandidatesApi = (
  id: string,
  query: AuthorizationCandidateQuery,
) => Promise<import("@ingot/admin-core").R<AuthorizationCandidatePage>>;

export interface RoleWorkspaceQuery extends IamListQuery {
  roleId?: string;
  memberId?: string;
  subjectKind?: "members" | "groups";
  revisionId?: string;
}
