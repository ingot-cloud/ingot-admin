import { ImagePurpose, saveImageField, type ImageSaveForm } from "@ingot/admin-core";
import { filterParams, request, type RequestOptions } from "@ingot/admin-core";
import type { Page, R } from "@ingot/admin-core";
import {
  CatalogListView,
  CatalogRecordView,
  IAM_API_PREFIX,
  IAM_DEFAULT_PAGE_SIZE,
  mapIamPage,
  toIamListParams,
  type ActionListQuery,
  type ActionLookupInput,
  type ActionLookupRecord,
  type AppActionCatalogView,
  type AppMenuActionRecord,
  type GrantCatalogResource,
  type ResourceListQuery,
  type AppActionDraft,
  type AppActionRecord,
  type AppActionUpdateInput,
  type AppMenuDraft,
  type AppMenuRecord,
  type AppMenuUpdateInput,
  type AppResourceDraft,
  type AppResourceRecord,
  type AppResourceUpdateInput,
  type ApplicationBundleDraft,
  type ApplicationDraft,
  type ApplicationPurgeInput,
  type ApplicationRecord,
  type ApplicationSummary,
  type ApplicationUpdateInput,
  type ConfigurationStatusInput,
  type CreatedResource,
  type IamListQuery,
  type IamPageResponse,
  type MenuTreeRow,
  type PlanDraft,
  type PlanRecord,
  type PlanSummary,
  type PlanUpdateInput,
  type ResourceDetail,
  type FieldBindingManifest,
} from "@ingot/admin-common";

const APP_PATH = `${IAM_API_PREFIX}/v1/platform/applications`;
const PLAN_PATH = `${IAM_API_PREFIX}/v1/platform/plans`;

const transportCrypto = {
  crypto: {},
};

const asPage = <T>(res: R<IamPageResponse<T>>): R<Page<T>> => ({
  ...res,
  data: mapIamPage(res.data),
});

export function PlatformApplicationPageAPI(
  page: Page,
  condition?: IamListQuery,
  options?: RequestOptions,
): Promise<R<Page<ResourceDetail<ApplicationRecord>>>> {
  if (condition) {
    filterParams(condition);
  }
  return request
    .get<IamPageResponse<ResourceDetail<ApplicationRecord>>>(
      APP_PATH,
      toIamListParams(page, condition),
      options,
    )
    .then(asPage);
}

export function PlatformApplicationDetailAPI(
  id: string,
  options?: RequestOptions,
): Promise<R<ResourceDetail<ApplicationRecord>>> {
  return request.get<ResourceDetail<ApplicationRecord>>(`${APP_PATH}/${id}`, undefined, options);
}

export async function PlatformApplicationCreateAPI(
  params: ApplicationDraft,
  options?: RequestOptions,
  form?: ImageSaveForm,
): Promise<R<CreatedResource>> {
  filterParams(params, "icon");
  return saveImageField(
    params,
    "icon",
    ImagePurpose.APPLICATION_CREATE,
    undefined,
    (body, requestId) =>
      request.post<CreatedResource>(APP_PATH, body, {
        ...options,
        headers: { "Idempotency-Key": requestId },
      }),
    form,
  );
}

export async function PlatformApplicationBundleCreateAPI(
  params: ApplicationBundleDraft,
  options?: RequestOptions,
  form?: ImageSaveForm,
): Promise<R<CreatedResource>> {
  return saveImageField(
    params.application,
    "icon",
    ImagePurpose.APPLICATION_CREATE,
    undefined,
    (body, requestId) =>
      request.post<CreatedResource>(
        `${APP_PATH}/bundles`,
        { ...params, application: body },
        { ...options, headers: { "Idempotency-Key": requestId } },
      ),
    form,
    params,
  );
}

export async function PlatformApplicationUpdateAPI(
  id: string,
  params: ApplicationUpdateInput,
  options?: RequestOptions,
  form?: ImageSaveForm,
): Promise<R<ResourceDetail<ApplicationRecord>>> {
  filterParams(params, "icon");
  return saveImageField(
    params,
    "icon",
    ImagePurpose.APPLICATION_UPDATE,
    id,
    (body, requestId) =>
      request.put<ResourceDetail<ApplicationRecord>>(`${APP_PATH}/${id}`, body, {
        ...options,
        headers: { "Idempotency-Key": requestId },
      }),
    form,
  );
}

export function PlatformApplicationStatusAPI(
  id: string,
  params: ConfigurationStatusInput,
  options?: RequestOptions,
): Promise<R<ResourceDetail<ApplicationRecord>>> {
  filterParams(params);
  return request.patch<ResourceDetail<ApplicationRecord>>(`${APP_PATH}/${id}`, params, options);
}

export function PlatformApplicationDeleteAPI(
  id: string,
  options?: RequestOptions,
): Promise<R<void>> {
  return request.delete<void>(`${APP_PATH}/${id}`, null, options);
}

export function PlatformApplicationPurgeAPI(
  id: string,
  params: ApplicationPurgeInput,
  options?: RequestOptions,
): Promise<R<CreatedResource>> {
  return request.post<CreatedResource>(`${APP_PATH}/${id}/purge`, params, {
    ...options,
    ...transportCrypto,
  });
}

export function PlatformApplicationSummaryPageAPI(
  page: Page,
  condition?: IamListQuery,
  options?: RequestOptions,
): Promise<R<Page<ResourceDetail<ApplicationSummary>>>> {
  const query = { ...condition, view: CatalogRecordView.SUMMARY };
  filterParams(query);
  return request
    .get<IamPageResponse<ResourceDetail<ApplicationSummary>>>(
      APP_PATH,
      toIamListParams(page, query),
      options,
    )
    .then(asPage);
}

export function PlatformPlanPageAPI(
  page: Page,
  condition?: IamListQuery,
  options?: RequestOptions,
): Promise<R<Page<ResourceDetail<PlanRecord>>>> {
  if (condition) {
    filterParams(condition);
  }
  return request
    .get<IamPageResponse<ResourceDetail<PlanRecord>>>(
      PLAN_PATH,
      toIamListParams(page, condition),
      options,
    )
    .then(asPage);
}

export function PlatformPlanSummaryPageAPI(
  page: Page,
  condition?: IamListQuery,
  options?: RequestOptions,
): Promise<R<Page<ResourceDetail<PlanSummary>>>> {
  const query = { ...condition, view: CatalogRecordView.SUMMARY };
  filterParams(query);
  return request
    .get<IamPageResponse<ResourceDetail<PlanSummary>>>(
      PLAN_PATH,
      toIamListParams(page, query),
      options,
    )
    .then(asPage);
}

export function PlatformPlanDetailAPI(
  id: string,
  options?: RequestOptions,
): Promise<R<ResourceDetail<PlanRecord>>> {
  return request.get<ResourceDetail<PlanRecord>>(`${PLAN_PATH}/${id}`, undefined, options);
}

export function PlatformPlanCreateAPI(
  params: PlanDraft,
  options?: RequestOptions,
): Promise<R<CreatedResource>> {
  filterParams(params);
  return request.post<CreatedResource>(PLAN_PATH, params, options);
}

export function PlatformPlanUpdateAPI(
  id: string,
  params: PlanUpdateInput,
  options?: RequestOptions,
): Promise<R<ResourceDetail<PlanRecord>>> {
  filterParams(params);
  return request.put<ResourceDetail<PlanRecord>>(`${PLAN_PATH}/${id}`, params, options);
}

const defaultCatalogPage = (): Page => ({ current: 1, size: IAM_DEFAULT_PAGE_SIZE });

export function PlatformResourcePageAPI(
  applicationId: string,
  page: Page = defaultCatalogPage(),
  condition?: ResourceListQuery,
  options?: RequestOptions,
): Promise<R<Page<ResourceDetail<AppResourceRecord>>>> {
  if (condition) {
    filterParams(condition);
  }
  return request
    .get<IamPageResponse<ResourceDetail<AppResourceRecord>>>(
      `${APP_PATH}/${applicationId}/resources`,
      toIamListParams(page, condition),
      options,
    )
    .then(asPage);
}

export function PlatformResourceCreateAPI(
  applicationId: string,
  params: AppResourceDraft,
  options?: RequestOptions,
): Promise<R<CreatedResource>> {
  filterParams(params);
  return request.post<CreatedResource>(`${APP_PATH}/${applicationId}/resources`, params, options);
}

export function PlatformResourceUpdateAPI(
  applicationId: string,
  resourceId: string,
  params: AppResourceUpdateInput,
  options?: RequestOptions,
): Promise<R<ResourceDetail<AppResourceRecord>>> {
  filterParams(params);
  return request.put<ResourceDetail<AppResourceRecord>>(
    `${APP_PATH}/${applicationId}/resources/${resourceId}`,
    params,
    options,
  );
}

export function PlatformResourceDeleteAPI(
  applicationId: string,
  resourceId: string,
  options?: RequestOptions,
): Promise<R<void>> {
  return request.delete<void>(
    `${APP_PATH}/${applicationId}/resources/${resourceId}`,
    null,
    options,
  );
}

export function PlatformActionPageAPI(
  applicationId: string,
  page: Page = defaultCatalogPage(),
  condition?: ActionListQuery,
  options?: RequestOptions,
): Promise<R<Page<ResourceDetail<AppActionRecord>>>> {
  if (condition) {
    filterParams(condition);
  }
  return request
    .get<IamPageResponse<ResourceDetail<AppActionRecord>>>(
      `${APP_PATH}/${applicationId}/actions`,
      toIamListParams(page, condition),
      options,
    )
    .then(asPage);
}

export function PlatformActionCreateAPI(
  applicationId: string,
  params: AppActionDraft,
  options?: RequestOptions,
): Promise<R<CreatedResource>> {
  filterParams(params);
  return request.post<CreatedResource>(`${APP_PATH}/${applicationId}/actions`, params, options);
}

export function PlatformActionUpdateAPI(
  applicationId: string,
  actionId: string,
  params: AppActionUpdateInput,
  options?: RequestOptions,
): Promise<R<ResourceDetail<AppActionRecord>>> {
  filterParams(params);
  return request.put<ResourceDetail<AppActionRecord>>(
    `${APP_PATH}/${applicationId}/actions/${actionId}`,
    params,
    options,
  );
}

export function PlatformActionStatusAPI(
  applicationId: string,
  actionId: string,
  params: ConfigurationStatusInput,
  options?: RequestOptions,
): Promise<R<ResourceDetail<AppActionRecord>>> {
  filterParams(params);
  return request.patch<ResourceDetail<AppActionRecord>>(
    `${APP_PATH}/${applicationId}/actions/${actionId}`,
    params,
    options,
  );
}

export function PlatformActionDeleteAPI(
  applicationId: string,
  actionId: string,
  options?: RequestOptions,
): Promise<R<void>> {
  return request.delete<void>(`${APP_PATH}/${applicationId}/actions/${actionId}`, null, options);
}

export function PlatformActionCatalogAPI(
  applicationId: string,
  options?: RequestOptions,
): Promise<R<AppActionCatalogView>> {
  return request.get<AppActionCatalogView>(
    `${APP_PATH}/${applicationId}/action-catalog`,
    undefined,
    options,
  );
}

export function PlatformGrantCatalogAPI(
  applicationId: string,
  options?: RequestOptions,
): Promise<R<GrantCatalogResource[]>> {
  return request.get<GrantCatalogResource[]>(
    `${APP_PATH}/${applicationId}/grant-catalog`,
    undefined,
    options,
  );
}

export function PlatformResourceActionsAPI(
  applicationId: string,
  resourceId: string,
  options?: RequestOptions,
): Promise<R<AppActionRecord[]>> {
  return request.get<AppActionRecord[]>(
    `${APP_PATH}/${applicationId}/resources/${resourceId}/actions`,
    undefined,
    options,
  );
}

export function PlatformMenuActionsAPI(
  applicationId: string,
  menuId: string,
  options?: RequestOptions,
): Promise<R<AppMenuActionRecord[]>> {
  return request.get<AppMenuActionRecord[]>(
    `${APP_PATH}/${applicationId}/menus/${menuId}/actions`,
    undefined,
    options,
  );
}

export function PlatformActionLookupAPI(
  params: ActionLookupInput,
  options?: RequestOptions,
): Promise<R<ActionLookupRecord[]>> {
  return request.post<ActionLookupRecord[]>(
    `${IAM_API_PREFIX}/v1/platform/actions/lookup`,
    params,
    options,
  );
}

export function PlatformMenuPageAPI(
  applicationId: string,
  page: Page = defaultCatalogPage(),
  options?: RequestOptions,
): Promise<R<Page<ResourceDetail<AppMenuRecord>>>> {
  return request
    .get<IamPageResponse<ResourceDetail<AppMenuRecord>>>(
      `${APP_PATH}/${applicationId}/menus`,
      toIamListParams(page, { view: CatalogListView.PAGE }),
      options,
    )
    .then(asPage);
}

export function PlatformMenuTreeAPI(
  applicationId: string,
  options?: RequestOptions,
): Promise<R<MenuTreeRow[]>> {
  return request.get<MenuTreeRow[]>(
    `${APP_PATH}/${applicationId}/menus`,
    { view: CatalogListView.TREE },
    options,
  );
}

export function PlatformMenuCreateAPI(
  applicationId: string,
  params: AppMenuDraft,
  options?: RequestOptions,
): Promise<R<CreatedResource>> {
  filterParams(params);
  return request.post<CreatedResource>(`${APP_PATH}/${applicationId}/menus`, params, options);
}

export function PlatformMenuUpdateAPI(
  applicationId: string,
  menuId: string,
  params: AppMenuUpdateInput,
  options?: RequestOptions,
): Promise<R<ResourceDetail<AppMenuRecord>>> {
  filterParams(params);
  return request.put<ResourceDetail<AppMenuRecord>>(
    `${APP_PATH}/${applicationId}/menus/${menuId}`,
    params,
    options,
  );
}

export function PlatformMenuDeleteAPI(
  applicationId: string,
  menuId: string,
  options?: RequestOptions,
): Promise<R<void>> {
  return request.delete<void>(`${APP_PATH}/${applicationId}/menus/${menuId}`, null, options);
}

/** 资源实际绑定清单，仅包含能力和属性声明。 */
export function PlatformResourceBindingsAPI(
  appId: string,
  resourceId: string,
  options?: RequestOptions,
): Promise<R<FieldBindingManifest>> {
  return request.get<FieldBindingManifest>(
    `${APP_PATH}/${appId}/resources/${resourceId}/field-bindings`,
    undefined,
    options,
  );
}
