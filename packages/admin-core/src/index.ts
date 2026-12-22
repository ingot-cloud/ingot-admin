import "uno.css";
import "virtual:svg-icons-register";
import "./styles";

/** 设备指纹图片下载等通用工具（来自 `@ingot/shared`） */
export { saveImg, saveSvg } from "@ingot/shared";

export * from "./bootstrap";
export * from "./config";
export * from "./corePlugin";
export * from "./plugin";
export { getAdminRuntimeConfig, getAdminRouter, resetAdminRuntime } from "./runtime";
export { mergeMenuTrees, defineStaticMenus } from "./router/helper/menus";
export {
  Http,
  request,
  defineRequestInterceptor,
  defineResponseInterceptor,
  AdminNetInterceptorOrder,
} from "./net";
export type { RequestOptions, HttpRequestConfig, PreFilter, PostFilter } from "./net";
export { ApiError, isApiError } from "@ingot/http-client";
export * from "./router";
export * from "./models";
export * from "./models/enums";
export * from "./utils";
export * from "./utils/message";
export * from "./utils/object";
export * from "./hooks/biz/useEnum";
export * from "./hooks/biz/useGlobalLoading";
export * from "./hooks/biz/useLogin";
export * from "./hooks/biz/useCapabilities";
export * from "./hooks/biz/actionAccess";
export * from "./query";
export * from "./hooks/web/useMessage";
export * from "./hooks/web/useRouter";
export * from "./hooks/web/useTitle";
export * from "./hooks/components/useDetailEditSession";
export * from "./hooks/components/createLoadGuard";
export type { InBizTabsBeforeChange, TabItem } from "./components/tabs/types";
export * from "./components/table";
export type {
  InDensity,
  InSurfaceVariant,
  InNavigationMode,
  InTableFeedback,
  InDialogTone,
  InDialogLayout,
  InDrawerLayout,
  InDrawerClosePosition,
  InLoadingOverlay,
  InAvatarSize,
  InPageScrollMode,
  InPageSurface,
  InTableActionKind,
  InTableActionOverflow,
  InTableAction,
  InTableActionConfirm,
  InAppBarUtilityAction,
} from "./components/types";
export type {
  InAdminHeaderApplicationGroup,
  InAdminHeaderActionUserMenuItem,
  InAdminHeaderActionUtility,
  InAdminHeaderBrandConfig,
  InAdminHeaderBrandProps,
  InAdminHeaderBuiltinUserMenuItem,
  InAdminHeaderBuiltinUtility,
  InAdminHeaderComponentUtility,
  InAdminHeaderConfig,
  InAdminHeaderDividerUserMenuItem,
  InAdminHeaderItemBase,
  InAdminHeaderNavActionItem,
  InAdminHeaderNavGroup,
  InAdminHeaderNavGroupItem,
  InAdminHeaderNavItem,
  InAdminHeaderNavMenuItem,
  InAdminHeaderNavSelectPayload,
  InAdminHeaderNavigationConfig,
  InAdminHeaderReactive,
  InAdminHeaderSearchConfig,
  InAdminHeaderSearchProps,
  InAdminHeaderSearchShortcut,
  InAdminHeaderUserConfig,
  InAdminHeaderUserInfo,
  InAdminHeaderUserMenuItem,
  InAdminHeaderUserTriggerProps,
  InAdminHeaderUtilityBadge,
  InAdminHeaderUtilityComponentProps,
  InAdminHeaderUtilityItem,
} from "./plugin/header";
export {
  InAdminHeaderNavItemType,
  InAdminHeaderUtilityItemType,
  InAdminHeaderUserMenuItemType,
  InAdminHeaderNavGroupTrigger,
  InAdminHeaderBuiltinUtilityName,
  InAdminHeaderBuiltinUserMenuName,
  defineHeaderBuiltinUtility,
  defineHeaderBuiltinUserMenuItem,
} from "./plugin/header";
export type { LoadDataParams } from "./components/select/InPageSelect.vue";
export { resolveHeaderConfig } from "./layouts/widgets/header/resolveHeaderConfig";
export type {
  ResolvedHeaderConfig,
  ResolvedHeaderApplicationGroup,
  ResolvedHeaderNavGroup,
  ResolvedHeaderNavItem,
  ResolvedHeaderNavMenuItem,
  ResolvedHeaderSearchShortcut,
  ResolvedHeaderUserMenuItem,
  ResolvedHeaderUtilityItem,
} from "./layouts/widgets/header/resolveHeaderConfig";
export { default as InPicker } from "./components/select/InPicker.vue";
export { default as InFilterPanel } from "./components/table/InFilterPanel.vue";
export { default as InCursorPager } from "./components/table/InCursorPager.vue";
export type { InPickerOption } from "./components/select/types";
export {
  ALL_PICKER_VALUE,
  resolveBooleanPickerFilter,
  resolveStringPickerFilter,
  toBooleanPickerValue,
  toStringPickerValue,
  withAllPickerOption,
} from "./components/select/pickerFilter";
export { default as InWizard } from "./components/wizard/InWizard.vue";
export type { InWizardStep, InWizardStepStatus } from "./components/wizard/types";
export { coreGlobalComponents } from "./components/coreComponents";
export { default as InImage } from "./components/avatar/InImage.vue";
export { default as InAvatar } from "./components/avatar/InAvatar.vue";
export { default as InCloseButton } from "./components/InCloseButton.vue";
export { default as InSelectionField } from "./components/selection/InSelectionField.vue";
export { default as InSelectionTag } from "./components/selection/InSelectionTag.vue";
export { selectionOverflowCount, visibleSelection } from "./components/selection/selectionOverflow";
export type { InSelectionFieldSize, InSelectionItem } from "./components/selection/types";
export { default as IconMoreOutlined } from "./components/icons/IconMoreOutlined.vue";
export { deptDrawerHeaderAvatar } from "./assets/deptDrawerHeaderAvatar";
export { noContentIllustration } from "./assets/noContentIllustration";
export { default as InCommonStatusTag } from "./components/status/InCommonStatusTag.vue";
export { default as InAccountStatusTag } from "./components/status/InAccountStatusTag.vue";
export { default as StatusTag } from "./components/status/StatusTag.vue";
export { resolveCommonStatus } from "./components/status/resolveCommonStatus";
export type {
  DisableAccountAPI,
  EnableAccountAPI,
  LockAccountAPI,
  UnlockAccountAPI,
} from "./components/user/types";
export {
  CorrectLevel,
  LineOptionsType,
  OptionsPosType,
  QrcodeType,
  RoundOptionsType,
  useCorrectLevelEnum,
  useLineOptionsTypeEnum,
  useOptionsPosTypeEnum,
  useQrcodeTypeEnum,
  useRoundOptionsTypeEnum,
} from "./components/qrcode/exported";
export * from "./constants/role";
export * from "./net/status-code";
export * from "./layouts";
export * from "./stores/modules/app";
export * from "./stores/modules/auth";
export * from "./stores/modules/headerSearch";
export * from "./stores/modules/router";
export * from "./theme";

export { createSameOriginAuthSession } from "./auth/session";

export { helpNavigationKey, useHelpNavigation } from "./help/navigation";
export type { HelpNavigation } from "./help/navigation";

export {
  ImagePurpose,
  ImageSaveConfirmed,
  ImageFormNotice,
  ImageSaveForm,
  saveImageField,
  withoutLocalImage,
} from "./api/common/businessImage";
export * from "./api/common/files";
export * from "./files/multipart";
export * from "./files/shares";
export { useImageSaveForm } from "./files/useImageSaveForm";
export * from "./files/reference";
export {
  binary as requestFileBinary,
  chooseFileTarget,
  fileReceiptScope,
  segment as fileSegment,
  type FileTarget,
} from "./files/transport";
export { refreshFileImages, useFileImage, useFileImageScope } from "./files/useFileImage";
