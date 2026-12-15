import { request, type RequestOptions } from "@ingot/admin-core";
import type { R, Page, SocialConfigWrite, SysSocialDetails } from "@/models";
import { filterParams } from "@ingot/admin-core";

const PATH = "/api/iam/v1/platform/social-configs";

export function SocialPageAPI(
  page: Page,
  condition?: SysSocialDetails,
  options?: RequestOptions,
): Promise<R<Page<SysSocialDetails>>> {
  const search = { name: condition?.name };
  filterParams(search);
  return request.get<Page<SysSocialDetails>>(
    PATH,
    {
      ...page,
      ...search,
    },
    options,
  );
}

export function CreateSocialAPI(
  params: SocialConfigWrite,
  options?: RequestOptions,
): Promise<R<void>> {
  filterParams(params);
  return request.post<void>(`${PATH}`, params, options);
}

export function UpdateSocialAPI(
  params: SocialConfigWrite,
  options?: RequestOptions,
): Promise<R<void>> {
  const body = { ...params };
  if (!body.appSecret?.trim()) delete body.appSecret;
  filterParams(body);
  return request.put<void>(`${PATH}/${params.id}`, body, options);
}

export function RemoveSocialAPI(id: string, options?: RequestOptions): Promise<R<void>> {
  return request.delete<void>(`${PATH}/${id}`, null, options);
}
