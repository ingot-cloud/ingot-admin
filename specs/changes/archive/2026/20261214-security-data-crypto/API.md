# 管理端接入

平台社交配置 /api/iam/v1/platform/social-configs 保持原操作权限。GET 分页记录移除 appSecret，返回布尔值 secretConfigured。禁止通过 GET 条件传密钥。POST 创建必须填写，PUT /{id} 修改仅提交新输入，缺省保留，拒绝空白与显式 null。内部配置 RPC 保持原状。由前后端成套切换，清除旧页面缓存。浏览器不持有数据库密钥。

App 用户 GET /api/member/v1/platform/member/user/page 保留 phone 参数，只接受完整手机号或四位尾号，其他片段拒绝。平台授权对象中的账号按完整登录名搜索。现有身份、错误封装与字段权限不变。
