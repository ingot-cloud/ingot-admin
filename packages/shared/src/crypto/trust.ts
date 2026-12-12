/**
 * 构建内置的传输加密信任锚。
 * 这里只放三个环境已经公开的 P-256 根公钥。对应私钥在本机 `nacos/local-h2-secrets/`，不进仓库。
 * 只发给一个环境的构建应删掉另外两个环境的根，避免一把根签出的清单被另一个环境接受。
 */

/** 清空站点数据后仍然生效的最低清单世代。日常请求不能把它改低。 */
export const MIN_GENERATION = 1;

/** P-256 根公钥，X.509 SubjectPublicKeyInfo 的 DER，严格 base64url。每个环境两把。 */
export const BUILTIN_ROOT_SPKIS = [
  "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEANI6G9-bMuhgbz4wcM_D4Urcq6J1r1MqHZfsultdagp5H-bq7HmsNvlg--SP6LWDreyD8MrDBpP_31Xju1xxJA",
  "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEYeolZn_xqHKuav29qTIT5mr0wKEeLEs9YRAkpSIrUvRnTQBD9YNcQw070Q8Dyy0IIJSr3E0dT8x7BA3x9ys3oA",
  "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEBMkZYGIUYQgk_7uPrO3GklgjDRNExGmWPC2kpZKtAalIXFKd0vLb__9oDi9f2M32b2nu92yMbxfoYSFFgh97JQ",
  "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEc1Onvb3CiKLK-eOabH9rhk8Gm7844xZXwE2gFkYe8ZSjTh__sOa9qPPw_MwntcItOOlGw3RBIw2z6f25U5FQrg",
  "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE43sYiMq4AK-2wxGGwvxLs-wb7eKQz_b4cVovKr1jyXbAYuLxAN4EKa1Ebda_PKTBiNPdxVbcHPuDDSYn1jY-SQ",
  "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEafkd-EKezn3JVyXNnSkTJATSF4f1LGIUpCJyXR4_SVleeJ8yCYNtHSfrrABk_QYuZakwX8LenPJqtAQ9x5m-qw",
] as const;
