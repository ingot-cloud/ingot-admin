# JWT 密钥管理

## 概述

平台安全中心提供签名密钥版本查询、主动轮换、紧急吊销和工单进度。用户可在同一入口核对执行方式，以及变更对已签发令牌的影响。

## 相关源码

- [页面行为](./spec.md)和[平台使用说明](../../../../apps/admin-platform/src/help/articles/platform-jwt-keys.md)
- [安全插件页面](../../../../plugins/security/src/pages/jwt-keys/IndexPage.vue)及[操作与状态管理](../../../../plugins/security/src/pages/jwt-keys/useOps.ts)
- [请求](../../../../plugins/security/src/api/security/jwtKey.ts)及[查询](../../../../plugins/security/src/api/security/jwtKey.query.ts)

## 对接接口

- [20261215-security-jwt-key-lifecycle 接口副本](../../../changes/archive/2026/20261215-security-jwt-key-lifecycle/API.md)
- [后端签名与轮换规则](../../../../../ingot/specs/current/security/jwk-management/SPEC.md)

## 变更记录

| 日期 | 变更 ID | 说明 |
| --- | --- | --- |
| 2026-12-15 | [20261215-security-jwt-key-lifecycle](../../../changes/archive/2026/20261215-security-jwt-key-lifecycle/README.md) | 平台管理 JWT 密钥，支持直接执行和独立签批 |
